// One scene, from what it is given to the picture of its screen.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, parse } from 'node:path';
import type { Browser } from 'playwright-core';
import { partsOf, refuseSameIds, sceneIdOf, scenePathOf } from './builtIn/scenes/index.js';
import { messageOf } from './builtIn/scenes/ready.js';
import { describeFile, type SceneDescription } from './describeScene.js';
import {
  drawWebScene,
  type UnmockedRequest,
  type WebTarget,
  type WebTheme,
} from './drawWebScene.js';
import { givenParts, onSignal } from './givenParts.js';
import { loadScenes, scenesFiles } from './listScenes.js';
import { splitServers } from './packedParts.js';
import { type FoundScene, stageScenes } from './packScenes.js';
import type { LongPicture } from './longPage.js';
import type { Movement, TextTreeAsk } from './pageScreen.js';
import type { InspectorData } from './readTree.js';
import type { Scene } from './scenes.js';
import { closeBrowser, deviceOf, launchBrowser, type WebDevice } from './webScreen.js';
import { within } from './within.js';

const CLOSE_MS = 5_000;

export type WebCapture = {
  kind: 'scene' | 'no-such-scene' | 'given-failed' | 'play-failed' | 'never-reached' | 'no-browser';
  message?: string;
  device?: WebDevice;
  words?: string[];
  /** The page as a text tree, typed texts hidden; only when asked. */
  textTree?: string;
  /** Why the text tree asked for is missing. */
  textTreeProblem?: string;
  pageErrors?: string[];
  /** What to mend in a scene that was drawn all the same, one sentence each. */
  warnings?: string[];
  /** How the scene is set up, its private values hidden; with each picture. */
  description?: SceneDescription;
  /** The whole file of the scene, its private values hidden. */
  fileText?: string;
  /** The requests no mock answered. */
  unmocked?: UnmockedRequest[];
} & Movement &
  LongPicture;

type Outcome = { capture: WebCapture; picture?: Buffer; inspectorData?: InspectorData };

/** How a scene is asked to be drawn. */
type Asked = { target: WebTarget; theme?: WebTheme; locale?: string; textTree?: TextTreeAsk };

/** With every scene of its file. */
type FoundInFile = FoundScene & { scenes: Record<string, Scene> };

/** Loads only the files whose ids can be the one asked for, and adds what they load to `sources`. */
export async function findScene(
  cwd: string,
  sceneId: string,
  sources?: Set<string>
): Promise<FoundInFile | { message: string }> {
  let message = `No scene has the id "${sceneId}"`;
  const found: FoundInFile[] = [];
  for (const file of await scenesFiles(cwd)) {
    if (!sceneId.startsWith(sceneIdOf(file, ''))) continue;
    try {
      const scenes = await loadScenes(cwd, file, sources);
      for (const [name, scene] of Object.entries(scenes)) {
        const id = sceneIdOf(file, name);
        if (id !== sceneId) continue;
        found.push({ id, file, screen: scenePathOf(file).join('/'), name, scene, scenes });
      }
    } catch (thrown) {
      message = messageOf(thrown);
    }
  }
  try {
    refuseSameIds(found);
  } catch (thrown) {
    return { message: messageOf(thrown) };
  }
  return found[0] ?? { message };
}

/** The scene drawn the way a cloud run draws it, at the address its servers gave when it has any. */
async function draw(
  browser: Browser,
  cwd: string,
  found: FoundScene,
  asked: Asked,
  address?: string
): Promise<Outcome> {
  const siteDir = await mkdtemp(join(tmpdir(), 'sherlo-site-'));
  try {
    const { scenes, problems } = await stageScenes({ cwd, found: [found], folder: siteDir });
    if (problems.length > 0) {
      return { capture: { kind: 'given-failed', message: problems.join('. ') } };
    }
    const drawn = await drawWebScene(browser, {
      scene: scenes[0],
      ...asked,
      passthroughAllowed: true,
      ...(address === undefined ? { siteDir } : { address }),
    });
    const { png, error, inspectorData, ...read } = drawn;
    const capture: WebCapture = {
      kind: !error ? 'scene' : error.kind === 'play-failed' ? 'play-failed' : 'never-reached',
      ...(error && { message: error.message }),
      ...read,
    };
    return { capture, picture: png, inspectorData };
  } finally {
    await rm(siteDir, { recursive: true, force: true });
  }
}

async function runScene(
  browser: Browser,
  cwd: string,
  found: FoundScene,
  asked: Asked
): Promise<Outcome> {
  const { servers } = splitServers(partsOf(found.scene.given));
  if (servers.length === 0) return draw(browser, cwd, found, asked);

  const parts = givenParts(servers);
  const signal = onSignal(async () => {
    await parts.interrupt();
    await within(CLOSE_MS, closeBrowser(), 'the browser does not close').catch(() => {});
  });
  let outcome: Outcome;
  try {
    await parts.start();
    const { address } = parts.context;
    if (typeof address !== 'string') {
      throw new Error('No address: one of the given parts must return { address }');
    }
    outcome = await draw(browser, cwd, found, asked, address);
  } catch (thrown) {
    outcome = { capture: { kind: 'given-failed', message: messageOf(thrown) } };
  }
  // What the scene came to stands; a failed stop is only said.
  const failedStops = await parts.stop();
  const { capture } = outcome;
  if (failedStops.length > 0) {
    capture.message = [capture.message, ...failedStops].filter(Boolean).join('. ');
  }
  // A signal ends the process: nothing is kept and no other scene starts.
  if (signal.interrupted()) await new Promise(() => {});
  signal.release();
  return outcome;
}

/** What the website's Inspector shows of a picture, kept beside it. */
const inspectorPathOf = (pngPath: string): string =>
  join(dirname(pngPath), `${parse(pngPath).name}.inspector.json`);

export async function captureScene({
  cwd,
  sceneId,
  pngPath,
  target = 'desktop',
  theme,
  locale,
  textTree,
}: {
  cwd: string;
  sceneId: string;
  pngPath: string;
  target?: WebTarget;
  theme?: WebTheme;
  locale?: string;
  textTree?: TextTreeAsk;
}): Promise<WebCapture> {
  const found = await findScene(cwd, sceneId);
  if ('message' in found) return { kind: 'no-such-scene', message: found.message };

  let browser: Browser;
  try {
    browser = await launchBrowser();
  } catch (thrown) {
    return { kind: 'no-browser', message: messageOf(thrown) };
  }

  const asked = { target, theme, locale, textTree };
  const { capture, picture, inspectorData } = await runScene(browser, cwd, found, asked);
  let described: Pick<WebCapture, 'description' | 'fileText'> | undefined;
  if (picture) {
    const { descriptions, fileText } = await describeFile(cwd, found.file, found.scenes);
    described = { description: descriptions[sceneId], ...(fileText !== undefined && { fileText }) };
    await mkdir(dirname(pngPath), { recursive: true });
    await writeFile(pngPath, picture);
    const inspectorPath = inspectorPathOf(pngPath);
    if (inspectorData) await writeFile(inspectorPath, JSON.stringify(inspectorData));
    // One left by an earlier run is of another picture.
    else await rm(inspectorPath, { force: true });
  }
  return { ...capture, ...described, device: deviceOf(browser, target, { theme, locale }) };
}
