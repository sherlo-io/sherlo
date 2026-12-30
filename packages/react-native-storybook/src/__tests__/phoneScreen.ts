/**
 * The phone as the shared player (packages/scenes) sees it, and the phone's `playSteps` on top of
 * it. Used by tests alone, to prove that player passes the phone's own tests
 * (./sharedPlayer.test.ts): the app still ships ../playSteps. The touch, the link and a view's
 * text below are copies of what the app does not export; they go when the app takes the player.
 */
import { Linking } from 'react-native';
import { isMatch } from '../../../scenes/src/names';
import { playSteps as playOnScreen } from '../../../scenes/src/player';
import type { FoundView, Screen, ScreenFault } from '../../../scenes/src/screen';
import type { TapTarget } from '../../../scenes/src/types';
import { describeStep, stepOf } from '../../../scenes/src/words';
import { logTheLine } from '../connection';
import { watchForFatalError } from '../fatalErrorWatch';
import { markStorySettled, mockFailureOf, requestsInFlight } from '../mocking';
import { swipeView, tapInPopup, unreachedReason } from '../nativeTouch';
import { reachedRoute } from '../reachedScreen';
import SherloModule from '../SherloModule';
import type { WalkedFiber } from '../sealedCore';
import { readStoryError, recordStoryError } from '../storyErrors';
import { mocksInstalled, sceneOf, stepsBeganFor } from '../storyReady';
import { nativeTagOf, publicInstanceOf, touchEvent, UNDER_BARS_REASON } from '../tapReach';
import type { Frame } from '../tapReach';
import { typeInto } from '../typeInto';
import { visibleViews } from '../visibleViews';
import type { Found } from '../visibleViews';

type Verb = 'tap' | 'long-press';
type PhoneView = Found & FoundView;
type StepErrorClass = typeof import('../playSteps').SherloStepError;

const HOLD_MS: Record<Verb, number> = { tap: 150, 'long-press': 800 };
const LINK_TIMEOUT_MS = 10_000;
const LINK_SETTLE_MS = 300;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** The phone's `playSteps`, played by the shared player. */
export async function playSteps(
  SherloStepError: StepErrorClass,
  sceneId: string,
  beforeStep?: (played: number, of: number) => Promise<void>
): Promise<string[]> {
  stepsBeganFor(sceneId);
  await mocksInstalled();
  const { play = [], ready } = sceneOf(sceneId) ?? {};
  let stage = '';
  const { played, stopped } = await playOnScreen(
    phoneScreen(sceneId, () => stage),
    { id: sceneId, play, ready },
    {
      onStep(step, of, state) {
        stage = `scene ${sceneId} step ${step} of ${of}`;
        logTheLine(`${stage} ${state}`);
      },
      beforeAct: async (step) => {
        if (step > 1) await beforeStep?.(step - 1, play.length);
      },
    }
  );
  const names = play.slice(0, played).map(describeStep);
  if (!stopped) return names;
  throw new SherloStepError(
    sceneId,
    stepOf(stopped.step, play.length, stopped.description),
    // The shared line says "Scene" where the phone's says "Story".
    stopped.reason.replace(/^Scene (\S+ was not ready after)/, 'Story $1'),
    names,
    stopped.viewNeverShowed,
    reachedRoute()
  );
}

function phoneScreen(sceneId: string, stage: () => string): Screen<PhoneView> {
  // Counted in polls, never read off the clock: a scene may freeze Date.now().
  let elapsedMs = 0;
  let timeIsUp = false;
  return {
    async look(target) {
      const drawn = await visibleViews((fiber) => isNamedBy(fiber, target));
      return {
        views: drawn.map((view) => ({
          ...view,
          onScreen: view.reach !== 'offScreen',
          blockedBy: view.reach === 'underBars' ? UNDER_BARS_REASON : undefined,
        })),
        blocked: UNDER_BARS_REASON,
      };
    },
    tap: (view) => touch(view, 'tap', stage()),
    longPress: (view) => touch(view, 'long-press', stage()),
    type: async (view, text) => typeInto(view.fiber, text),
    swipe: swipeView,
    open: openLink,
    linkProblem: (address) =>
      typeof address === 'string' && address.includes('://')
        ? null
        : `"${address}" is not a link (expected scheme://path)`,
    async readForReady(names) {
      const testIDs = names.filter(({ by }) => by === 'testID').map(({ name }) => name);
      const views =
        testIDs.length === 0
          ? {}
          : await SherloModule.getViewVisibility(testIDs).catch(() => undefined);
      return Promise.all(
        names.map(async ({ by, name }) => {
          if (by !== 'testID') {
            const drawn = await visibleViews((fiber) => isNamedBy(fiber, { [by]: name }));
            return drawn.some(({ reach }) => reach !== 'offScreen') ? 'drawn' : 'absent';
          }
          if (!views) return 'unreadable';
          if (views[name] === 'visible') return 'drawn';
          if (views[name] === 'invisible') return 'hidden';
          return views[name] === 'unreached' ? 'too-deep' : 'absent';
        })
      );
    },
    requests: () => ({ inFlight: requestsInFlight().map(({ method, url }) => `${method} ${url}`) }),
    async fault(): Promise<ScreenFault | null> {
      watchForFatalError(sceneId);
      const error = readStoryError(sceneId);
      if (!error) return null;
      // A mock that did not apply stops no step, only a wait it made run out.
      if (!timeIsUp && error.message === mockFailureOf(sceneId)?.message) return null;
      recordStoryError(sceneId, error);
      return { ending: 'page-failed', name: error.name, message: error.message };
    },
    async lastResort(target: TapTarget, act) {
      const verb = act === 'tap' ? 'tap' : 'long-press';
      const missing = await tapInPopup(target, HOLD_MS[verb], verb);
      if (missing !== undefined) return { done: false, reason: missing };
      logTheLine(`${stage()} ${verb} by native touch in a pop-up window`);
      return { done: true };
    },
    onTimeUp() {
      timeIsUp = true;
      markStorySettled();
    },
    elapsedMs: () => elapsedMs,
    async sleep(ms) {
      await sleep(ms);
      elapsedMs += ms;
    },
  };
}

const isNamedBy = (fiber: WalkedFiber, target: TapTarget): boolean =>
  isMatch(target, (by) => {
    if (by === 'testID') return fiber.memoizedProps?.testID;
    if (by === 'label') return fiber.memoizedProps?.accessibilityLabel;
    return fiber.type === 'RCTText' ? textOf(fiber) : undefined;
  });

/** The text a host Text view shows: every string rendered under it, in order. */
function textOf(fiber: WalkedFiber): string {
  let text = '';
  const pending: WalkedFiber[] = fiber.child ? [fiber.child] : [];
  for (let node = pending.pop(); node; node = pending.pop()) {
    if (node.sibling) pending.push(node.sibling);
    if (typeof node.memoizedProps === 'string' || typeof node.memoizedProps === 'number') {
      text += String(node.memoizedProps);
    } else if (node.child) {
      pending.push(node.child);
    }
  }
  return text;
}

async function openLink(address: string): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLate = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`the system did not take the link after ${LINK_TIMEOUT_MS / 1000} s`)),
      LINK_TIMEOUT_MS
    );
  });
  try {
    await Promise.race([Linking.openURL(address), tooLate]);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`no app takes ${address}: ${reason}`);
  } finally {
    clearTimeout(timer);
  }
  await sleep(LINK_SETTLE_MS);
}

/** A native touch at the view's middle, else the press React Native's responders answer. */
async function touch({ fiber, frame }: Found, verb: Verb, stage: string): Promise<void> {
  const x = frame ? frame.x + frame.width / 2 : 0;
  const y = frame ? frame.y + frame.height / 2 : 0;
  const touched = frame ? await SherloModule.tap(x, y, HOLD_MS[verb]) : null;
  const log = (path: string) =>
    logTheLine(
      `${stage} ${verb} by ${path} at ${x},${y} target ${nativeTagOf(fiber)}` +
        (touched
          ? ` hitClass ${touched.hitClass} hitTag ${touched.hitTag} reachedReact ${touched.reachedReact}`
          : '')
    );
  if (!touched) return log(await press(fiber, frame, verb));
  const unreached = unreachedReason(fiber, touched, verb);
  if (unreached) {
    log('native touch');
    throw new Error(unreached);
  }
  log(touched.reachedReact ? 'native touch' : await press(fiber, frame, verb));
}

async function press(fiber: WalkedFiber, frame: Frame | undefined, verb: Verb): Promise<string> {
  const handler = verb === 'tap' ? 'onPress' : 'onLongPress';
  const path: WalkedFiber[] = [];
  for (let node: WalkedFiber | null | undefined = fiber; node; node = node.return) {
    if (typeof node.type === 'string' && node.memoizedProps) path.push(node);
  }
  const at = frame
    ? { pageX: frame.x + frame.width / 2, pageY: frame.y + frame.height / 2 }
    : { pageX: 0, pageY: 0 };
  let timestamp = 0;
  const eventFor = (responder: WalkedFiber, phase: string) =>
    touchEvent(publicInstanceOf(fiber), publicInstanceOf(responder), at, timestamp, phase);
  const asks = (name: string) => (view: WalkedFiber) => {
    const ask = view.memoizedProps?.[name];
    return typeof ask === 'function' && ask(eventFor(view, name)) === true;
  };

  const responder =
    [...path].reverse().find(asks('onStartShouldSetResponderCapture')) ??
    path.find(asks('onStartShouldSetResponder'));
  if (responder) {
    responder.memoizedProps.onResponderGrant?.(eventFor(responder, 'onResponderGrant'));
    await sleep(HOLD_MS[verb]);
    timestamp += HOLD_MS[verb];
    responder.memoizedProps.onResponderRelease?.(eventFor(responder, 'onResponderRelease'));
    return 'synthetic press';
  }
  for (let above: WalkedFiber | null | undefined = fiber; above; above = above.return) {
    const onHandler = above.memoizedProps?.[handler];
    if (typeof onHandler === 'function') {
      onHandler(eventFor(fiber, handler));
      return `the nearest ${handler}`;
    }
  }
  throw new Error(
    `nothing at the view answers a ${verb} (no responder and no ${handler} above it)`
  );
}
