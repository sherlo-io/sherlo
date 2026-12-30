/**
 * A SCENE'S PLAY STEPS: what a member does to reach the screen, played before it is photographed.
 *
 * A scene renders the app's whole root, and some screens have no address: a conversation is reached
 * by tapping a tab, then a row, or by opening a link the app routes. The sealed core calls
 * `playSteps(sceneId)` before the stillness check and writes the record from what it answers.
 *
 * A tap is a real touch: the native module puts one at the middle of the view's frame (ios and
 * android TouchHelper), so every recognizer a finger reaches sees it - React Native's own and
 * gesture-handler's alike. Where there is no such touch (the old renderer, whose views carry no
 * native tag, so no frame is read; a native build from before the touch) the
 * tap goes through the handlers React Native's responder system calls for a finger: the views on
 * the way to the root are asked to become the responder (capture from the root down, then bubbling
 * up from the view), and the one that accepts is granted the touch and released a moment later. A
 * Pressable, a Touchable or a TextInput answers that as it answers a finger - press in, its delay,
 * press out, `onPress`. A view no responder answers for (a gesture-handler button) is tapped
 * through the nearest component above it that takes an `onPress`. A swipe is a real touch too,
 * dragged across its view (./nativeTouch), and has no such stand-in.
 *
 * A tap waits for its view to be on screen and drawn - read from the native view tree - and taps
 * the topmost match. A step that cannot be played throws a SherloStepError naming the step, so the
 * capture reports it and never a silent picture of the wrong screen.
 *
 * Time here is counted in polls, never read off the clock: a scene may freeze `Date.now()`.
 */
import { logTheLine } from '../connection';
import { reachedRoute } from '../reachedScreen';
import { swipeView, tapInPopup } from '../nativeTouch';
import type { PlayStep, TapTarget } from '../scenes';
import { UNDER_BARS_REASON } from '../tapReach';
import { typeInto } from '../typeInto';
import { isTarget, nameOf, visibleViews } from '../visibleViews';
import type { Found } from '../visibleViews';
import { asRule, awaitReady, mocksInstalled, sceneOf, stepsBeganFor } from '../storyReady';
import { LONG_PRESS_HOLD_MS, openLink, PRESS_HOLD_MS, tapView } from './touch';

/** How long a tap looks for its view: the 5 s the signed terminal text promises. */
const TAP_WAIT_MS = 5_000;
const POLL_MS = 100;

/**
 * A step that could not be played. `step` names it, `played` lists the steps played before it, in
 * order, so the record can say how far the scene got.
 */
export class SherloStepError extends Error {
  constructor(
    sceneId: string,
    readonly step: string,
    reason: string,
    readonly played: string[],
    /** True when the step was a tap whose view never showed within its limit. */
    readonly viewNeverShowed = false,
    /** The route the app was on when the step failed, outermost first; empty when it cannot say. */
    readonly route: string[] = []
  ) {
    super(`Scene ${sceneId} could not play ${step}: ${reason}`);
    this.name = 'SherloStepError';
  }
}

/** A tap's view that never showed on screen: the one failure the sealed core records as missing. */
class NoVisibleView extends Error {}

/** How long a tap looks for its view, in ms: the limit the record names for a missing step. */
export const TAP_LOOKS_FOR_MS = TAP_WAIT_MS;

/**
 * Play the steps of scene `sceneId` in order, once its mocks are installed. Answers the steps
 * played, each as the words that name it (`tap testID "Connections"`). Throws a SherloStepError for
 * the first step that cannot be played, carrying the steps that did play.
 */
export async function playSteps(
  sceneId: string,
  /** Called before each step after the first, with the count of steps played and of all steps. */
  beforeStep?: (played: number, of: number) => Promise<void>
): Promise<string[]> {
  stepsBeganFor(sceneId);
  await mocksInstalled();
  const scene = sceneOf(sceneId);
  const steps = scene?.play ?? [];
  const played: string[] = [];
  const fail = (index: number, reason: string, viewNeverShowed = false) =>
    new SherloStepError(
      sceneId,
      `step ${index + 1} of ${steps.length} (${describe(steps[index])})`,
      reason,
      played,
      viewNeverShowed,
      reachedRoute()
    );

  // A link the app routes nowhere changes nothing and gives no signal: only a ready view after it
  // reveals that, so an open step with no ready after it is refused before anything is played.
  const unguarded = steps.findIndex(
    (step, index) => 'open' in step && !('ready' in (steps[index + 1] ?? {})) && !scene?.ready
  );
  if (unguarded >= 0) {
    throw fail(unguarded, "needs a ready after it (a ready step, or the scene's ready)");
  }

  for (const [index, step] of steps.entries()) {
    if (index > 0) await beforeStep?.(index, steps.length);
    logTheLine(`scene ${sceneId} step ${index + 1} of ${steps.length} started`);
    try {
      if ('tap' in step) {
        await tapTarget(
          targetOf(step.tap),
          `scene ${sceneId} step ${index + 1} of ${steps.length}`
        );
      } else if ('longPress' in step) {
        await tapTarget(
          targetOf(step.longPress),
          `scene ${sceneId} step ${index + 1} of ${steps.length}`,
          LONG_PRESS_HOLD_MS,
          'long-press'
        );
      } else if ('type' in step) {
        typeInto((await waitForTarget({ testID: step.type.testID })).fiber, step.type.text);
      } else if ('swipe' in step) {
        const { testID, index: at, direction } = step.swipe;
        await swipeView(await waitForTarget({ testID, index: at }), direction);
      } else if ('open' in step) {
        await openLink(step);
        if (!('ready' in (steps[index + 1] ?? {}))) await readyOrThrow(scene?.ready);
      } else {
        await readyOrThrow(step.ready);
      }
    } catch (error) {
      throw fail(
        index,
        error instanceof Error ? error.message : String(error),
        error instanceof NoVisibleView
      );
    }
    played.push(describe(step));
    logTheLine(`scene ${sceneId} step ${index + 1} of ${steps.length} done`);
  }
  return played;
}

/** The ready wait of a step: throws the line that says what was missing, if the limit passes. */
async function readyOrThrow(ready: Parameters<typeof asRule>[0]): Promise<void> {
  const ended = await awaitReady(asRule(ready) ?? {});
  if (ended.outcome === 'timed-out') throw new Error(ended.line);
}

/* ========================================================================== */

export function targetOf(tap: string | TapTarget): TapTarget {
  return typeof tap === 'string' ? { testID: tap } : tap;
}

function describe(step: PlayStep): string {
  if ('open' in step) return `open ${step.open}`;
  if ('ready' in step) return 'ready';
  // The typed text is no part of the name: it reaches no record and no log line.
  if ('type' in step) return `type ${nameOf({ testID: step.type.testID })}`;
  if ('swipe' in step) {
    const { testID, index, direction } = step.swipe;
    return `swipe ${direction} ${nameOf({ testID })}${index ? ` #${index}` : ''}`;
  }
  const [verb, named] = 'longPress' in step ? ['long-press', step.longPress] : ['tap', step.tap];
  const target = targetOf(named);
  return `${verb} ${nameOf(target)}${target.index ? ` #${target.index}` : ''}`;
}

/** Poll until the target is on screen and drawn, and answer it. Throws when it never shows. */
async function waitForTarget(target: TapTarget): Promise<Found> {
  if (target.testID === undefined && target.text === undefined && target.label === undefined) {
    throw new Error('a tap names no testID, text or label');
  }
  let waitedMs = 0;
  for (;;) {
    const drawn = await visibleViews((fiber) => isTarget(fiber, target));
    const visible = drawn.filter((view) => view.reach !== 'offScreen');
    const found = visible[target.index ?? 0];
    if (found?.reach === 'underBars') throw new Error(UNDER_BARS_REASON);
    if (found) return found;
    if (waitedMs >= TAP_WAIT_MS) {
      // Views are there and every middle is off screen: a view animating in had its 5 s.
      if (drawn.length > 0 && visible.length === 0) throw new Error(UNDER_BARS_REASON);
      const wanted = target.index ? ` (wanted #${target.index}, ${visible.length} visible)` : '';
      throw new NoVisibleView(
        `no visible view with ${nameOf(target)} after ${TAP_WAIT_MS / 1000} s${wanted}`
      );
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    waitedMs += POLL_MS;
  }
}

/**
 * Tap the target: a view React draws as `tapView` does; when none shows within the limit, a label
 * or text a pop-up's window shows (an alert's button), tapped there. Throws what was missing,
 * naming the windows looked in, when no window shows it either.
 */
async function tapTarget(
  target: TapTarget,
  stage: string,
  holdMs = PRESS_HOLD_MS,
  verb: 'tap' | 'long-press' = 'tap'
): Promise<void> {
  let found: Found;
  try {
    found = await waitForTarget(target);
  } catch (error) {
    // A pop-up's view is found by its label alone: a testID or an index names a React view.
    const namesReactView = target.testID !== undefined || target.index !== undefined;
    if (!(error instanceof NoVisibleView) || namesReactView) throw error;
    const missing = await tapInPopup(target, holdMs, verb);
    if (missing === undefined) {
      return logTheLine(`${stage} ${verb} by native touch in a pop-up window`);
    }
    throw missing ? new NoVisibleView(`${error.message}. ${missing}`) : error;
  }
  await tapView(found, stage, holdMs, verb);
}

/** The testIDs of the views on screen now: unique, in screen order, the first `limit` and the count of the rest. */
export async function testIDsOnScreen(limit: number): Promise<{ testIDs: string[]; more: number }> {
  const views = await visibleViews((fiber) => typeof fiber.memoizedProps?.testID === 'string');
  const onScreen = views.filter((view) => view.reach !== 'offScreen');
  const unique = [...new Set(onScreen.map((view) => String(view.fiber.memoizedProps?.testID)))];
  return { testIDs: unique.slice(0, limit), more: Math.max(0, unique.length - limit) };
}
