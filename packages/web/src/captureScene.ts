// One scene, from its given parts to the picture of its screen.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { Browser } from 'playwright-core';
import { givenParts, messageOf, onSignal } from './givenParts.js';
import { loadScenes, sceneId as idOf, scenesFiles } from './listScenes.js';
import type { Scene, Step } from './scenes.js';
import { perform, refuseHeld, stepTitle, waitReady } from './steps.js';
import {
  closeBrowser,
  deviceOf,
  launchBrowser,
  openScreen,
  type Screen,
  type WebDevice,
} from './webScreen.js';
import { within } from './within.js';

const CLOSE_MS = 5_000;

export type WebCapture = {
  kind: 'scene' | 'no-such-scene' | 'given-failed' | 'play-failed' | 'never-reached' | 'no-browser';
  message?: string;
  device?: WebDevice;
  words?: string[];
  pageErrors?: string[];
};

/** A message with every text the scene types left out: a browser's own error may quote it. */
const withoutTyped = (message: string, play: Step[]): string =>
  play.reduce(
    (text, step) =>
      'type' in step && step.type.text !== '' ? text.replaceAll(step.type.text, '<typed>') : text,
    message
  );

/** Loads only the files whose ids can be the one asked for. */
async function findScene(cwd: string, sceneId: string): Promise<Scene | { message: string }> {
  let message = `No scene has the id "${sceneId}"`;
  for (const scenesFile of await scenesFiles(cwd)) {
    if (!sceneId.startsWith(`${scenesFile.idStart}--`)) continue;
    try {
      const found = Object.entries(await loadScenes(cwd, scenesFile.file)).find(
        ([name]) => idOf(scenesFile, name) === sceneId
      );
      if (found) return found[1];
    } catch (thrown) {
      message = messageOf(thrown);
    }
  }
  return { message };
}

async function runScene(
  browser: Browser,
  scene: Scene
): Promise<{ capture: WebCapture; picture?: Buffer }> {
  const play = scene.play ?? [];
  const parts = givenParts([scene.given].flat());
  const signal = onSignal(async () => {
    await parts.interrupt();
    await within(CLOSE_MS, closeBrowser(), 'the browser does not close').catch(() => {});
  });
  let screen: Screen | undefined;
  let failure: WebCapture['kind'] = 'given-failed';
  let during = '';
  let capture: WebCapture;
  let picture: Buffer | undefined;
  try {
    await parts.start();
    const { address } = parts.context;
    if (typeof address !== 'string') {
      throw new Error('No address: one of the given parts must return { address }');
    }

    failure = 'never-reached';
    screen = await openScreen(browser, address);
    await screen.load();

    failure = 'play-failed';
    // A step that only waits changes nothing, so the guard belongs to the last one that acts.
    const lastAct = play.findLastIndex((step) => !('ready' in step));
    for (const [index, step] of play.entries()) {
      during = `Step ${index + 1} of ${play.length} (${stepTitle(step)}): `;
      const current = screen;
      await perform(current, step, async () => {
        if (index === lastAct) await refuseHeld(current, scene.ready);
      });
    }

    failure = 'never-reached';
    // A page fault can show only after the last step's own check, so a later failure names that step.
    if (during) during = `After ${during.charAt(0).toLowerCase()}${during.slice(1)}`;
    await waitReady(screen, scene.ready);
    const seen = await screen.capture();
    screen.check();
    picture = seen.picture;
    capture = { kind: 'scene', words: seen.words };
  } catch (thrown) {
    capture = { kind: failure, message: withoutTyped(`${during}${messageOf(thrown)}`, play) };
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
  return { capture, picture };
}

export async function captureScene({
  cwd,
  sceneId,
  pngPath,
}: {
  cwd: string;
  sceneId: string;
  pngPath: string;
}): Promise<WebCapture> {
  const scene = await findScene(cwd, sceneId);
  if ('message' in scene) return { kind: 'no-such-scene', message: scene.message };

  let browser: Browser;
  try {
    browser = await launchBrowser();
  } catch (thrown) {
    return { kind: 'no-browser', message: messageOf(thrown) };
  }

  const { capture, picture } = await runScene(browser, scene);
  if (picture) {
    await mkdir(dirname(pngPath), { recursive: true });
    await writeFile(pngPath, picture);
  }
  return capture;
}
