/**
 * WHEN A SCENE IS READY TO PHOTOGRAPH: the `ready` of a scene (./scenes).
 *
 * Native code decides a screen has settled when its pixels hold still across a few screenshots.
 * An app that boots to a scene can hold still half-booted - a splash, a loader, an empty list
 * waiting on its first query - for longer than that check looks. A scene names a view that is only
 * on screen once the app has arrived, and the SDK holds the stillness check back until that view is
 * there, every view the scene says must be gone has left (not in the view tree, or invisible), and
 * no request the screen made is still on its way. Then the check runs as ever.
 *
 * A scene loads no Storybook. A view named by testID is judged by the native view tree
 * (SherloModule.getViewVisibility). A view named by its text or label is found as a tap step finds
 * its target (./visibleViews) and counts once it is drawn on screen.
 *
 * The hold sits in the native calls the sealed core is handed (../coreLoading/loadSealedCore), so a
 * capture and a test run both wait the same way, with no change to the core. A scene never ready
 * fails the stillness check with one line naming what it waited for: a capture reports it as the
 * scene's crash. An error the app threw while waiting is reported instead of that line.
 *
 * Before every stillness check, of a scene or a story, native code holds each animation that loops
 * forever on its first frame (SherloModule.holdAnimationsStill), so a looping spinner or Lottie
 * shows the same frame every run instead of wherever its loop happened to be.
 *
 * The wait itself is the one every platform shares (../builtIn/scenes); this file says when the
 * phone runs it, and ../phoneScreen what the phone's screen shows.
 */
import { RunnerBridge } from '../helpers';
import SherloModule from '../SherloModule';
import bundledScenes from '../bundledScenes';
import { ruleOf, waitReady } from '../builtIn/scenes';
import type { Ready, ReadyResult, ReadyRule } from '../builtIn/scenes';
import { markStorySettled } from '../mocking';
import { asStoryLine, phoneScreen } from '../phoneScreen';
import type { ReadVisibility } from '../phoneScreen';
import { readStoryError } from '../storyErrors';
import type { NativeCalls } from '../sealedCore';
import { watchForFatalError } from '../fatalErrorWatch';
import {
  forgetNeverSettled,
  keepNeverSettled,
  cappedAtTheSceneLimit,
  waitForFocusedField,
} from '../neverSettled';
import { reachedRoute } from '../reachedScreen';
import type { Scene, SceneFile } from '../scenes';

/**
 * How a wait ended. `shown`: the views the rule names are on screen (and any it names as gone have
 * left). `gone`: the rule only named views that had to leave, and they have. `timed-out`: the
 * limit passed; `line` says what was missing and `route` is the screen the app stayed on, as far as
 * the app's navigation state can say (empty when it cannot).
 */
export type ReadyOutcome =
  | { outcome: 'shown' }
  | { outcome: 'gone' }
  | { outcome: 'timed-out'; route: string[]; line: string };

/**
 * The scene about to be photographed, whether it has already been proven ready, and the promise
 * that settles once its mocks are installed (null when they already are).
 */
let sceneToReady:
  | { sceneId: string; proven: boolean; installed: Promise<void> | null; stepsBegan: boolean }
  | undefined;

/**
 * A scene is about to be photographed: its readiness is proven afresh, once, before its first
 * stillness check. Called for every scene the SDK installs mocks for
 * (../storyMocks), with the promise that installing them returned.
 */
export function storyAboutToRender(sceneId: string, installed: Promise<void> | null = null): void {
  sceneToReady = { sceneId, proven: false, installed, stepsBegan: false };
  forgetNeverSettled(sceneId);
}

/**
 * The steps of `sceneId` are being played, by whoever plays them (./playSteps): the stillness check
 * then does not play them again. Keyed on the scene, so a capture, where the core plays them
 * first, and a test run, where the stillness check does, both play them once.
 */
export function stepsBeganFor(sceneId: string): void {
  if (sceneToReady?.sceneId === sceneId) sceneToReady.stepsBegan = true;
}

/**
 * Settles once the mocks of the scene about to be photographed are installed. Whatever acts on the
 * scene's screen - its steps, its stillness check - waits here first: a step pressed while a mock
 * is still going on reads the real module, or presses a screen that is not yet the scene's. An
 * install that failed is the scene's error (../storyErrors), not this wait's.
 */
export async function mocksInstalled(): Promise<void> {
  await sceneToReady?.installed?.catch(() => undefined);
}

/**
 * A capture of the scene on screen is over (the core clears its mocks, ../coreLoading/loadSealedCore):
 * the next capture proves it ready again. A capture of the scene already on screen activates
 * nothing, and each capture is a photograph of its own - the screen and its requests may have
 * moved since. Only the parts of one tall scene share one proof.
 */
export function proveReadyAgain(): void {
  if (sceneToReady) sceneToReady.proven = false;
}

/**
 * Wait until `ready` holds, for a scene file that wants to know. Resolves how the wait ended, and
 * throws what the app threw while it waited, which beats a ready failure.
 */
export async function awaitReady(ready: Ready): Promise<ReadyOutcome> {
  const ended = await waitUntilReady(sceneToReady?.sceneId, ready, SherloModule.getViewVisibility);
  if (ended.outcome === 'fault') {
    const thrown = new Error(ended.fault.message);
    thrown.name = ended.fault.name;
    throw thrown;
  }
  if (ended.outcome === 'timeout') {
    return { outcome: 'timed-out', route: reachedRoute(), line: ended.line };
  }
  const { testID = [], text = [], label = [], gone = [] } = ruleOf(ready);
  const namesNoViewToShow = [testID, text, label].flat().length === 0;
  return { outcome: namesNoViewToShow && [gone].flat().length > 0 ? 'gone' : 'shown' };
}

/** `native`, with its stillness check held back until the scene on screen is ready. */
export function stabilizeOnceReady<
  Native extends Pick<NativeCalls, 'stabilize'> & { getViewVisibility?: ReadVisibility },
>(native: Native, playTheSteps: (sceneId: string) => Promise<unknown>): Native {
  return {
    ...native,
    stabilize: (...settings: Parameters<NativeCalls['stabilize']>) => {
      const sceneId = sceneToReady?.sceneId;
      const settling = settleOnceReady(native, settings, playTheSteps);
      return sceneId && sceneOf(sceneId) ? cappedAtTheSceneLimit(sceneId, settling) : settling;
    },
  };
}

async function settleOnceReady<
  Native extends Pick<NativeCalls, 'stabilize'> & { getViewVisibility?: ReadVisibility },
>(
  native: Native,
  settings: Parameters<NativeCalls['stabilize']>,
  playTheSteps: (sceneId: string) => Promise<unknown>
): Promise<boolean> {
  // The scene's mocks are in before anything judges its screen (a scene whose mocks were still
  // installing was photographed with its steps skipped).
  await mocksInstalled();
  const scene = sceneToReady;
  // A test run's core knows no steps: play them here, once, before the screen is judged. A
  // missed step throws its own line (a capture's core has played them already).
  if (scene && !scene.stepsBegan && (sceneOf(scene.sceneId)?.play?.length ?? 0) > 0) {
    await playTheSteps(scene.sceneId);
  }
  const rule = scene && !scene.proven ? readyRuleOf(scene.sceneId) : undefined;
  if (scene && rule) {
    const ended = await waitUntilReady(scene.sceneId, rule, native.getViewVisibility);
    // An error ends the wait and the stillness check runs, so the scene reports its own error.
    if (ended.outcome === 'timeout') throw new Error(ended.line);
    scene.proven = true;
  }
  // A field meant to be focused is focused inside the same limit as the settle: the settle
  // gets what the focus wait left of it.
  const { unfocused, waitedMs } = scene
    ? await waitForFocusedField(settings[3])
    : { unfocused: [], waitedMs: 0 };
  const restOfLimit = [...settings] as typeof settings;
  restOfLimit[3] = Math.max(settings[3] - waitedMs, 0);
  await SherloModule.holdAnimationsStill();
  try {
    const settled = (await native.stabilize(...restOfLimit)) && unfocused.length === 0;
    if (scene && !settled && !readStoryError(scene.sceneId)) {
      await keepNeverSettled(scene.sceneId, unfocused);
    }
    return settled;
  } finally {
    // The screen is judged: every read the scene's render makes is in (../mocking/engine).
    markStorySettled();
  }
}

/* ========================================================================== */

/** What a scene file declared for the scene `sceneId`; undefined for a scene the bundle lacks. */
export function sceneOf(sceneId: string): Scene | undefined {
  const scene = bundledScenes[sceneId];
  if (!scene) return undefined;
  const file = (scene.loadFile() as { default?: SceneFile } | undefined)?.default;
  return file?.scenes[scene.sceneName];
}

/** The scene's `ready`, as a rule; undefined when the scene names none. */
export function readyRuleOf(sceneId: string): ReadyRule | undefined {
  const ready = sceneOf(sceneId)?.ready;
  return ready ? ruleOf(ready) : undefined;
}

/** The wait every platform shares, on the phone's screen and with the phone's log lines. */
async function waitUntilReady(
  sceneId: string | undefined,
  ready: Ready,
  readVisibility: ReadVisibility | undefined
): Promise<ReadyResult> {
  // A fatal error while the scene waits (React Native's red screen) is the scene's error.
  if (sceneId) watchForFatalError(sceneId);
  const screen = phoneScreen({ sceneId, readVisibility });
  const ended = await waitReady(screen, sceneId ?? 'on screen', ready);
  if (ended.outcome === 'timeout') return { ...ended, line: asStoryLine(ended.line) };
  const waitedMs = screen.elapsedMs();
  if (ended.outcome === 'ready') {
    RunnerBridge.log('story ready', { storyId: sceneId, waitedMs });
  } else {
    RunnerBridge.log('story ready wait ended: the story errored', {
      storyId: sceneId,
      waitedMs,
      error: ended.fault.name,
      message: ended.fault.message,
    });
  }
  return ended;
}
