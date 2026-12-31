// One scene, from its given parts or its mocks to the picture of its screen.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, parse } from 'node:path';
import type { Browser } from 'playwright-core';
import { drawWebScene, type WebTarget } from './drawWebScene.js';
import { givenParts, messageOf, onSignal } from './givenParts.js';
import { loadScenes, sceneId as idOf, scenesFiles } from './listScenes.js';
import { type FoundScene, stageScenes } from './packScenes.js';
import type { LongPicture } from './longPage.js';
import type { Movement, Screen } from './pageScreen.js';
import type { InspectorData } from './readTree.js';
import type { GivenPart, Scene } from './scenes.js';
import { playToPicture, withoutTyped } from './steps.js';
import { closeBrowser, deviceOf, launchBrowser, openScreen, type WebDevice } from './webScreen.js';
import { within } from './within.js';

const CLOSE_MS = 5_000;

export type WebCapture = {
  kind: 'scene' | 'no-such-scene' | 'given-failed' | 'play-failed' | 'never-reached' | 'no-browser';
  message?: string;
  device?: WebDevice;
  words?: string[];
  pageErrors?: string[];
} & Movement &
  LongPicture;

type Outcome = { capture: WebCapture; picture?: Buffer; inspectorData?: InspectorData };

/** Loads only the files whose ids can be the one asked for, and adds what they load to `sources`. */
export async function findScene(
  cwd: string,
  sceneId: string,
  sources?: Set<string>
): Promise<(FoundScene & { file: string }) | { message: string }> {
  let message = `No scene has the id "${sceneId}"`;
  for (const scenesFile of await scenesFiles(cwd)) {
    if (!sceneId.startsWith(`${scenesFile.idStart}--`)) continue;
    try {
      const found = Object.entries(await loadScenes(cwd, scenesFile.file, sources)).find(
        ([name]) => idOf(scenesFile, name) === sceneId
      );
      if (found) {
        const { file, screen } = scenesFile;
        return { id: sceneId, file, screen, name: found[0], scene: found[1] };
      }
    } catch (thrown) {
      message = messageOf(thrown);
    }
  }
  return { message };
}

async function runGivenScene(
  browser: Browser,
  scene: Extract<Scene, { given: GivenPart | GivenPart[] }>
): Promise<Outcome> {
  const play = scene.play ?? [];
  const parts = givenParts([scene.given].flat());
  const signal = onSignal(async () => {
    await parts.interrupt();
    await within(CLOSE_MS, closeBrowser(), 'the browser does not close').catch(() => {});
  });
  let screen: Screen | undefined;
  let failure: WebCapture['kind'] = 'given-failed';
  let capture: WebCapture;
  let picture: Buffer | undefined;
  let inspectorData: InspectorData | undefined;
  try {
    await parts.start();
    const { address } = parts.context;
    if (typeof address !== 'string') {
      throw new Error('No address: one of the given parts must return { address }');
    }

    failure = 'never-reached';
    screen = await openScreen(browser, address);
    await screen.load();

    const seen = await playToPicture(screen, scene, (phase) => {
      failure = phase === 'play' ? 'play-failed' : 'never-reached';
    });
    const { picture: taken, inspectorData: tree, ...read } = seen;
    [picture, inspectorData] = [taken, tree];
    capture = { kind: 'scene', ...read };
  } catch (thrown) {
    capture = { kind: failure, message: withoutTyped(messageOf(thrown), play) };
    // The frame it ended on. A page that is gone gives none.
    picture = await screen?.picture().catch(() => undefined);
    const words = await screen?.words().catch(() => undefined);
    if (words) capture.words = words;
  }
  capture.device = deviceOf(browser);
  if (screen) {
    capture.pageErrors = screen.pageErrors.map((error) => withoutTyped(error, play));
    await within(CLOSE_MS, screen.close(), 'the page does not close').catch(() => {});
  }
  // What the scene came to stands; a failed stop is only said.
  const failedStops = await parts.stop();
  if (failedStops.length > 0) {
    capture.message = [capture.message, ...failedStops].filter(Boolean).join('. ');
  }
  // A signal ends the process: nothing is kept and no other scene starts.
  if (signal.interrupted()) await new Promise(() => {});
  signal.release();
  return { capture, picture, inspectorData };
}

/** An `open` scene, drawn the way a cloud run draws it. */
async function runOpenScene(
  browser: Browser,
  cwd: string,
  found: FoundScene,
  target: WebTarget
): Promise<Outcome> {
  const device = deviceOf(browser, target);
  const siteDir = await mkdtemp(join(tmpdir(), 'sherlo-site-'));
  try {
    const { scenes, problems } = await stageScenes({ cwd, found: [found], folder: siteDir });
    if (problems.length > 0) {
      return { capture: { kind: 'given-failed', message: problems.join('. '), device } };
    }
    const drawn = await drawWebScene(browser, { siteDir, scene: scenes[0], target });
    const { png, error, inspectorData, ...read } = drawn;
    const capture: WebCapture = {
      kind: !error ? 'scene' : error.kind === 'play-failed' ? 'play-failed' : 'never-reached',
      ...(error && { message: error.message }),
      device,
      ...read,
    };
    return { capture, picture: png, inspectorData };
  } finally {
    await rm(siteDir, { recursive: true, force: true });
  }
}

/** What the website's Inspector shows of a picture, kept beside it. */
const inspectorPathOf = (pngPath: string): string =>
  join(dirname(pngPath), `${parse(pngPath).name}.inspector.json`);

export async function captureScene({
  cwd,
  sceneId,
  pngPath,
  target = 'desktop',
}: {
  cwd: string;
  sceneId: string;
  pngPath: string;
  /** Of an `open` scene; a scene with given parts is drawn on the desktop size. */
  target?: WebTarget;
}): Promise<WebCapture> {
  const found = await findScene(cwd, sceneId);
  if ('message' in found) return { kind: 'no-such-scene', message: found.message };

  let browser: Browser;
  try {
    browser = await launchBrowser();
  } catch (thrown) {
    return { kind: 'no-browser', message: messageOf(thrown) };
  }

  const { scene } = found;
  const { capture, picture, inspectorData } =
    scene.open === undefined
      ? await runGivenScene(browser, scene)
      : await runOpenScene(browser, cwd, found, target);
  if (picture) {
    await mkdir(dirname(pngPath), { recursive: true });
    await writeFile(pngPath, picture);
    const inspectorPath = inspectorPathOf(pngPath);
    if (inspectorData) await writeFile(inspectorPath, JSON.stringify(inspectorData));
    // One left by an earlier run is of another picture.
    else await rm(inspectorPath, { force: true });
  }
  return capture;
}
