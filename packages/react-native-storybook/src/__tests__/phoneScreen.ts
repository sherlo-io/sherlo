/**
 * The phone as the shared player (packages/scenes) sees it, and the phone's `playSteps` on top of
 * it. Used by tests alone, to prove that player passes the phone's own tests
 * (./sharedPlayer.test.ts): the app still ships ../playSteps, whose touch and link are used here.
 */
import { isMatch } from '../../../scenes/src/names';
import { playSteps as playOnScreen } from '../../../scenes/src/player';
import type { FoundView, Screen, ScreenFault } from '../../../scenes/src/screen';
import type { TapTarget } from '../../../scenes/src/types';
import { describeStep, stepOf } from '../../../scenes/src/words';
import { logTheLine } from '../connection';
import { watchForFatalError } from '../fatalErrorWatch';
import { markStorySettled, mockFailureOf, requestsInFlight } from '../mocking';
import { swipeView, tapInPopup } from '../nativeTouch';
import { LONG_PRESS_HOLD_MS, openLink, PRESS_HOLD_MS, tapView } from '../playSteps/touch';
import { reachedRoute } from '../reachedScreen';
import SherloModule from '../SherloModule';
import type { WalkedFiber } from '../sealedCore';
import { readStoryError, recordStoryError } from '../storyErrors';
import { mocksInstalled, sceneOf, stepsBeganFor } from '../storyReady';
import { UNDER_BARS_REASON } from '../tapReach';
import { typeInto } from '../typeInto';
import { textOf, visibleViews } from '../visibleViews';
import type { Found } from '../visibleViews';

type PhoneView = Found & FoundView;
type PhonePlayer = typeof import('../playSteps');

/** The phone's `playSteps`, played by the shared player. */
export async function playSteps(
  SherloStepError: PhonePlayer['SherloStepError'],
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
    tap: (view) => tapView(view, stage(), PRESS_HOLD_MS, 'tap'),
    longPress: (view) => tapView(view, stage(), LONG_PRESS_HOLD_MS, 'long-press'),
    type: async (view, text) => typeInto(view.fiber, text),
    swipe: swipeView,
    open: (address) => openLink({ open: address }),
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
      const holdMs = act === 'tap' ? PRESS_HOLD_MS : LONG_PRESS_HOLD_MS;
      const missing = await tapInPopup(target, holdMs, verb);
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
      await new Promise((resolve) => setTimeout(resolve, ms));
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
