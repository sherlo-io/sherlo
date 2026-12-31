/**
 * A SCENE'S PLAY STEPS: what a member does to reach the screen, played before it is photographed.
 *
 * A scene renders the app's whole root, and some screens have no address: a conversation is reached
 * by tapping a tab, then a row, or by opening a link the app routes. The sealed core calls
 * `playSteps(sceneId)` before the stillness check and writes the record from what it answers.
 *
 * What a step means, how long it looks for its view and what is said when it fails is the shared
 * player's (../builtIn/scenes, the same on web). It plays on the phone's screen (../phoneScreen).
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
 */
import { describeStep, playSteps as playOnScreen, stepOf } from '../builtIn/scenes';
import type { PlayResult } from '../builtIn/scenes';
import { logTheLine } from '../connection';
import { watchForFatalError } from '../fatalErrorWatch';
import { asStoryLine, phoneScreen } from '../phoneScreen';
import { reachedRoute } from '../reachedScreen';
import SherloModule from '../SherloModule';
import { mocksInstalled, readyRuleOf, sceneOf, stepsBeganFor } from '../storyReady';
import { visibleViews } from '../visibleViews';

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
    /** The route the app was on when the step failed, outermost first; empty when it cannot say. */
    readonly route: string[] = []
  ) {
    super(`Scene ${sceneId} could not play ${step}: ${reason}`);
    this.name = 'SherloStepError';
  }
}

/** How a play ended: `failed` is what stopped it, when a step could not be played. */
export type PhonePlay = PlayResult & { failed?: SherloStepError };

/** Play the steps of scene `sceneId` in order, once its mocks are installed. */
export async function playOnThePhone(sceneId: string): Promise<PhonePlay> {
  stepsBeganFor(sceneId);
  await mocksInstalled();
  watchForFatalError(sceneId);
  const play = sceneOf(sceneId)?.play ?? [];
  let stage = '';
  let waitsForReady = false;
  const screen = phoneScreen({
    sceneId,
    readVisibility: SherloModule.getViewVisibility,
    stage: () => stage,
    // A mock that did not apply stops no touch: only a step that waits for a ready ends with it.
    mockFailuresStop: () => waitsForReady,
  });
  const result = await playOnScreen(
    screen,
    { id: sceneId, play, ready: readyRuleOf(sceneId) },
    {
      onStep(step, of, state) {
        stage = `scene ${sceneId} step ${step} of ${of}`;
        waitsForReady = 'ready' in play[step - 1] || 'open' in play[step - 1];
        logTheLine(`${stage} ${state}`);
      },
    }
  );
  for (const warning of result.warnings) logTheLine(warning);
  const { stopped } = result;
  if (!stopped) return result;
  const failed = new SherloStepError(
    sceneId,
    stepOf(stopped.step, result.of, stopped.description),
    asStoryLine(stopped.reason),
    play.slice(0, result.played).map(describeStep),
    reachedRoute()
  );
  return { ...result, failed };
}

/**
 * Play the steps of scene `sceneId`. Answers the steps played, each as the words that name it
 * (`tap testID "Connections"`). Throws a SherloStepError for the first step that cannot be played.
 */
export async function playSteps(sceneId: string): Promise<string[]> {
  const { failed } = await playOnThePhone(sceneId);
  if (failed) throw failed;
  return (sceneOf(sceneId)?.play ?? []).map(describeStep);
}

/** The testIDs of the views on screen now: unique, in screen order, the first `limit` and the count of the rest. */
export async function testIDsOnScreen(limit: number): Promise<{ testIDs: string[]; more: number }> {
  const views = await visibleViews((fiber) => typeof fiber.memoizedProps?.testID === 'string');
  const onScreen = views.filter((view) => view.reach !== 'offScreen');
  const unique = [...new Set(onScreen.map((view) => String(view.fiber.memoizedProps?.testID)))];
  return { testIDs: unique.slice(0, limit), more: Math.max(0, unique.length - limit) };
}
