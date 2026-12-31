/**
 * THE PHONE AS A SCENE'S PLAYER SEES IT: finding a view, touching it, reading whether it shows, the
 * app's requests and its errors. What a step or a `ready` means is the shared package's
 * (../builtIn/scenes, the same on web); how the phone does it is here.
 */
import { LONG_PRESS_MS } from '../builtIn/scenes';
import type { FoundView, Screen, ScreenFault } from '../builtIn/scenes';
import { logTheLine } from '../connection';
import { markStorySettled, mockFailureOf, requestsInFlight } from '../mocking';
import { swipeView, tapInPopup } from '../nativeTouch';
import { openLink, PRESS_HOLD_MS, tapView } from '../playSteps/touch';
import { readStoryError, recordStoryError } from '../storyErrors';
import { UNDER_BARS_REASON } from '../tapReach';
import { typeInto } from '../typeInto';
import type { ViewVisibility } from '../types';
import { isTarget, visibleViews } from '../visibleViews';
import type { Found } from '../visibleViews';

type PhoneView = Found & FoundView;

export type ReadVisibility = (testIDs: string[]) => Promise<ViewVisibility>;

export function phoneScreen({
  sceneId,
  readVisibility,
  stage = () => '',
  mockFailuresStop = () => true,
}: {
  /** The scene on screen, whose errors end what is waited for; undefined when none is known. */
  sceneId: string | undefined;
  /** Reads the native view tree; undefined on a native build that cannot. */
  readVisibility: ReadVisibility | undefined;
  /** What the log calls the step being played. */
  stage?: () => string;
  /** Whether a mock that did not apply counts now: it ends a wait, and stops no touch. */
  mockFailuresStop?: () => boolean;
}): Screen<PhoneView> {
  // Counted in polls, never read off the clock: a scene may freeze Date.now().
  let elapsedMs = 0;
  return {
    async look(target) {
      const drawn = await visibleViews((fiber) => isTarget(fiber, target));
      return {
        views: drawn.map((view) => ({
          ...view,
          onScreen: isOnScreen(view),
          blockedBy: view.reach === 'underBars' ? UNDER_BARS_REASON : undefined,
        })),
        blocked: UNDER_BARS_REASON,
      };
    },
    tap: (view) => tapView(view, stage(), PRESS_HOLD_MS, 'tap'),
    longPress: (view) => tapView(view, stage(), LONG_PRESS_MS.mobile, 'long-press'),
    type: async (view, text) => typeInto(view.fiber, text),
    swipe: swipeView,
    open: openLink,
    linkProblem: (address) =>
      typeof address === 'string' && address.includes('://')
        ? null
        : `"${address}" is not a link (expected scheme://path)`,
    async readForReady(names) {
      const testIDs = names.filter(({ by }) => by === 'testID').map(({ name }) => name);
      const states = await visibilityOf(testIDs, readVisibility);
      return Promise.all(
        names.map(async ({ by, name }) => {
          if (by !== 'testID') {
            const drawn = await visibleViews((fiber) => isTarget(fiber, { [by]: name }));
            return drawn.some(isOnScreen) ? 'drawn' : 'absent';
          }
          if (!states) return 'unreadable';
          if (states[name] === 'visible') return 'drawn';
          if (states[name] === 'invisible') return 'hidden';
          return states[name] === 'unreached' ? 'too-deep' : 'absent';
        })
      );
    },
    requests: () => ({ inFlight: requestsInFlight().map(({ method, url }) => `${method} ${url}`) }),
    async fault(): Promise<ScreenFault | null> {
      const error = sceneId === undefined ? undefined : readStoryError(sceneId);
      if (sceneId === undefined || !error) return null;
      if (!mockFailuresStop() && error.message === mockFailureOf(sceneId)?.message) return null;
      // Kept in the scene's record, so the capture reports what ended the scene as what it threw,
      // even a mock failure worked out only at this read.
      recordStoryError(sceneId, error);
      return { ending: 'page-failed', name: error.name, message: error.message };
    },
    async lastResort(target, act) {
      const [verb, holdMs] =
        act === 'tap'
          ? (['tap', PRESS_HOLD_MS] as const)
          : (['long-press', LONG_PRESS_MS.mobile] as const);
      const missing = await tapInPopup(target, holdMs, verb);
      if (missing !== undefined) return { done: false, reason: missing };
      logTheLine(`${stage()} ${verb} by native touch in a pop-up window`);
      return { done: true };
    },
    // The wait ran out, so the screen is judged as it is: a mock the app never read counts now.
    onTimeUp: markStorySettled,
    elapsedMs: () => elapsedMs,
    async sleep(ms) {
      await new Promise((resolve) => setTimeout(resolve, ms));
      elapsedMs += ms;
    },
  };
}

/** The shared not-ready line in the phone's words, which call a scene a story. */
export const asStoryLine = (line: string): string =>
  line.replace(/^Scene (.+? was not ready after )/, 'Story $1');

const isOnScreen = (view: Found): boolean => view.reach !== 'offScreen';

/** What the native view tree says of each view; undefined when it cannot be read. */
async function visibilityOf(
  testIDs: string[],
  readVisibility: ReadVisibility | undefined
): Promise<ViewVisibility | undefined> {
  if (testIDs.length === 0) return {};
  try {
    return await readVisibility?.(testIDs);
  } catch {
    return undefined;
  }
}
