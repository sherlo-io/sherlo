// Plays a scene: its steps in order, each on a view found on the screen, then its ready.
//
// Several views may match a target: the topmost is taken, with a warning, unless the step gives an
// index. A scene whose ready already held before a step is drawn too, with a warning.
import { matchedBy } from './names.js';
import { cappedWait, messageOf, namesAView, POLL_MS, readyShowsNow, waitReady } from './ready.js';
import type { WaitLimits } from './ready.js';
import type { FoundView, Look, Screen, ScreenFault } from './screen.js';
import { hidesTyped } from './typedText.js';
import { ruleOf, targetOf } from './types.js';
import type { PlayStep, Ready, SceneEnding, TapTarget } from './types.js';
import {
  allOffScreen,
  couldNotPlay,
  describeStep,
  endedAfterMiss,
  nameOf,
  NAMES_NO_VIEW,
  noVisibleView,
  OPEN_NEEDS_READY,
  readyBeforeStep,
  SCENE_TIME_RAN_OUT,
  severalMatches,
  stepOf,
} from './words.js';

/** How long a step looks for its view. */
export const FIND_TIMEOUT_MS = 5_000;

export interface PlayedScene {
  id: string;
  play?: readonly PlayStep[];
  ready?: Ready;
}

export interface PlayOptions extends WaitLimits {
  /**
   * Called with a step's number (from 1) just ahead of its act: once its view is found, or once
   * only the platform's last resort is left to try.
   */
  beforeAct?(step: number): Promise<void>;
  onStep?(step: number, of: number, state: 'started' | 'done'): void;
}

/** The step a scene stopped at. */
export interface StoppedStep {
  /** Its number, from 1. */
  step: number;
  description: string;
  reason: string;
  /** Whether it stopped because no view on screen matched its target. */
  viewNeverShowed: boolean;
}

export interface PlayResult {
  ending: SceneEnding;
  /** How many steps played, and how many there are. */
  played: number;
  of: number;
  stopped?: StoppedStep;
  /** The first step ahead of which the scene's ready already held: `atStep` steps had played. */
  readyTooEarly?: { atStep: number; of: number };
  warnings: string[];
  /** What went wrong, for every ending but `drawn`. */
  line?: string;
}

/** Why a step could not be played. */
class StepFailure extends Error {
  constructor(
    reason: string,
    readonly viewNeverShowed = false,
    readonly ending: SceneEnding = 'play-failed'
  ) {
    super(reason);
  }
}

type Hide = (text: string) => string;

const failureOf = ({ message, ending }: ScreenFault, hide: Hide): StepFailure =>
  new StepFailure(hide(message), false, ending);

/** Plays the scene and waits for its ready. */
export async function playScene<View extends FoundView>(
  screen: Screen<View>,
  scene: PlayedScene,
  options: PlayOptions = {}
): Promise<PlayResult> {
  const result = await playSteps(screen, scene, options);
  // A first step that found nothing may be an app that never got to the scene's screen: the ready
  // wait tells the two apart.
  const lostAtStart = result.stopped?.viewNeverShowed === true && result.played === 0;
  if (scene.ready === undefined || (result.ending !== 'drawn' && !lostAtStart)) return result;

  const { endBy } = options;
  const waited = await waitReady(screen, scene.id, scene.ready, { endBy, play: scene.play });
  if (waited.outcome === 'ready') return result;
  // The scene's own screen did show, so the step is what failed.
  if (lostAtStart && waited.outcome === 'timeout' && !waited.viewNeverShowed) return result;

  const [ending, line]: [SceneEnding, string] =
    waited.outcome === 'timeout'
      ? ['never-ready', waited.line]
      : [waited.fault.ending, waited.fault.message];
  return {
    ...result,
    ending,
    line: result.line === undefined ? line : endedAfterMiss(line, result.line),
  };
}

/** Plays the steps alone, for a platform that waits for the scene's ready itself (waitReady). */
export async function playSteps<View extends FoundView>(
  screen: Screen<View>,
  { id, play = [], ready }: PlayedScene,
  { endBy, beforeAct, onStep }: PlayOptions = {}
): Promise<PlayResult> {
  const of = play.length;
  const hide = hidesTyped(play);
  const rule = ready === undefined ? undefined : ruleOf(ready);
  const lastAct = play.map((step) => !('ready' in step)).lastIndexOf(true);
  const result: PlayResult = { ending: 'drawn', played: 0, of, warnings: [] };
  /** Whether the player itself waited for the scene's ready, after an open, and it held since. */
  let waitedForReady = false;

  const stoppedAt = (index: number, failure: StepFailure): PlayResult => {
    const description = describeStep(play[index]);
    const reason = failure.message;
    return {
      ...result,
      ending: failure.ending,
      stopped: { step: index + 1, description, reason, viewNeverShowed: failure.viewNeverShowed },
      line: couldNotPlay(id, stepOf(index + 1, of, description), reason),
    };
  };

  // An address the app shows nothing for gives no signal: only a ready after it reveals that.
  const unguarded =
    ready === undefined
      ? play.findIndex((step, index) => 'open' in step && !('ready' in (play[index + 1] ?? {})))
      : -1;
  if (unguarded >= 0) return stoppedAt(unguarded, new StepFailure(OPEN_NEEDS_READY));

  for (const [index, step] of play.entries()) {
    const named = stepOf(index + 1, of, describeStep(step));

    const waitFor = async (what: Ready | undefined): Promise<void> => {
      if (what === undefined) return;
      const waited = await waitReady(screen, id, what, { endBy, play });
      if (waited.outcome === 'timeout') throw new StepFailure(waited.line);
      if (waited.outcome === 'fault') {
        throw new StepFailure(waited.fault.message, false, waited.fault.ending);
      }
    };

    let readyEarly = false;
    /** Looks whether the scene is ready too early, then `beforeAct`; whether it did any of it. */
    const beforeActing = async (): Promise<boolean> => {
      const looks = rule !== undefined && namesAView(rule) && !result.readyTooEarly;
      if (rule && looks) {
        if (index === lastAct) await screen.settle?.();
        const showsNow = await readyShowsNow(screen, rule);
        if (showsNow === false) waitedForReady = false;
        readyEarly = showsNow === true && !waitedForReady;
      }
      await beforeAct?.(index + 1);
      return looks || beforeAct !== undefined;
    };
    const tellReadyEarly = (): void => {
      if (!readyEarly) return;
      result.readyTooEarly = { atStep: index, of };
      result.warnings.push(readyBeforeStep(id, named));
    };

    /** Finds the target, does what comes ahead of the act, and acts on the view found last. */
    const actOn = async (
      target: TapTarget,
      act: (view: View) => Promise<void>,
      popUpAct?: 'tap' | 'longPress'
    ): Promise<void> => {
      // A testID or an index names a view of the app, never a pop-up's button.
      const mayBeInPopUp =
        popUpAct !== undefined &&
        screen.lastResort !== undefined &&
        target.index === undefined &&
        matchedBy(target)?.by !== 'testID';
      let lookedEarly = false;
      let found = await findViews(screen, target, endBy, hide);
      if (!('missing' in found)) {
        // Looked for again: the screen may have changed in between.
        lookedEarly = await beforeActing();
        tellReadyEarly();
        if (lookedEarly) found = await findViews(screen, target, endBy, hide);
      }
      if ('missing' in found) {
        if (!mayBeInPopUp) throw new StepFailure(found.missing, true);
        if (!lookedEarly) await beforeActing();
        const pressed = (await screen.lastResort?.(target, popUpAct)) ?? { done: false };
        if (!pressed.done) {
          const reason = pressed.reason ? `. ${hide(pressed.reason)}` : '';
          throw new StepFailure(found.missing + reason, true);
        }
        if (!lookedEarly) tellReadyEarly();
        return;
      }
      if (target.index === undefined && found.views.length > 1) {
        result.warnings.push(severalMatches(id, named, nameOf(target), found.views.length));
      }
      await act(found.views[target.index ?? 0]);
    };

    onStep?.(index + 1, of, 'started');
    try {
      if (screen.elapsedMs() >= (endBy ?? Infinity)) throw new StepFailure(SCENE_TIME_RAN_OUT);
      if ('tap' in step) {
        await actOn(targetOf(step.tap), (view) => screen.tap(view), 'tap');
      } else if ('longPress' in step) {
        await actOn(targetOf(step.longPress), (view) => screen.longPress(view), 'longPress');
      } else if ('type' in step) {
        await actOn({ testID: step.type.testID }, (view) => screen.type(view, step.type.text));
      } else if ('swipe' in step) {
        const { testID, index: at, direction } = step.swipe;
        await actOn({ testID, index: at }, (view) => screen.swipe(view, direction));
      } else if ('open' in step) {
        const problem = screen.linkProblem(step.open);
        if (problem !== null) throw new StepFailure(hide(problem));
        await beforeActing();
        tellReadyEarly();
        await screen.open(step.open);
        if (!('ready' in (play[index + 1] ?? {}))) {
          await waitFor(ready);
          waitedForReady = true;
        }
      } else {
        await waitFor(step.ready);
      }
      const fault = await screen.fault();
      if (fault) throw failureOf(fault, hide);
    } catch (thrown) {
      return stoppedAt(index, await failureBehind(screen, thrown, hide));
    }
    result.played = index + 1;
    onStep?.(index + 1, of, 'done');
  }
  return result;
}

/** What a step reports: the app's own fault ahead of the miss or the refused act it caused. */
async function failureBehind<View extends FoundView>(
  screen: Screen<View>,
  thrown: unknown,
  hide: Hide
): Promise<StepFailure> {
  if (thrown instanceof StepFailure && thrown.ending !== 'play-failed') return thrown;
  const fault = await screen.fault();
  if (fault) return failureOf(fault, hide);
  return thrown instanceof StepFailure ? thrown : new StepFailure(hide(messageOf(thrown)));
}

/**
 * The views on screen that match, the one the step means among them, or the words for none by the
 * end of the time. Throws when the one meant can never be acted on.
 */
async function findViews<View extends FoundView>(
  screen: Screen<View>,
  target: TapTarget,
  endBy: number | undefined,
  hide: Hide
): Promise<{ views: View[] } | { missing: string }> {
  if (!matchedBy(target)) throw new StepFailure(NAMES_NO_VIEW);
  const startMs = screen.elapsedMs();
  const limitMs = cappedWait(FIND_TIMEOUT_MS, startMs, endBy);
  for (;;) {
    const fault = await screen.fault();
    if (fault) throw failureOf(fault, hide);

    let look: Look<View> = { views: [] };
    let unreadable: string | undefined;
    try {
      look = await screen.look(target);
    } catch (thrown) {
      unreadable = hide(messageOf(thrown));
    }
    const visible = look.views.filter((view) => view.onScreen);
    const meant = visible[target.index ?? 0];
    if (meant?.blockedBy !== undefined) throw new StepFailure(hide(meant.blockedBy));
    if (meant) return { views: visible };

    if (screen.elapsedMs() - startMs >= limitMs) {
      if (unreadable !== undefined) throw new StepFailure(unreadable);
      if (look.views.length > 0 && visible.length === 0) {
        throw new StepFailure(look.blocked ? hide(look.blocked) : allOffScreen(target));
      }
      return { missing: noVisibleView(target, limitMs, visible.length) };
    }
    await screen.sleep(POLL_MS);
  }
}
