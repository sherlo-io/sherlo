// When a screen is ready to be drawn: what a scene's `ready` waits for.
import type { ViewName } from './names.js';
import type { FoundView, ReadyState, Screen, ScreenFault } from './screen.js';
import { hidesTyped } from './typedText.js';
import { ruleOf } from './types.js';
import type { PlayStep, Ready, ReadyRule } from './types.js';
import {
  endedWith,
  notGoneReason,
  notQuietFor,
  notReady,
  notShownReason,
  stillInFlight,
} from './words.js';

/** How long a scene that names no time of its own may take to be ready. */
export const READY_TIMEOUT_MS = 30_000;
/** How long between two looks at a screen. */
export const POLL_MS = 100;
/** The answer to one request is often the next request, sent a moment later. */
export const REQUESTS_QUIET_MS = 500;

export type ReadyResult =
  | { outcome: 'ready'; waitedMs: number }
  | {
      outcome: 'fault';
      fault: ScreenFault;
      /** The fault and, when the time had run out by then, what the screen was not ready for. */
      line: string;
    }
  | {
      outcome: 'timeout';
      limitMs: number;
      reasons: string[];
      /** Whether the rule waits for views and none of them showed at any look. */
      viewNeverShowed: boolean;
      line: string;
    };

export interface WaitLimits {
  /** The `elapsedMs()` at which the scene's own time is up: no wait goes on past it. */
  endBy?: number;
}

const listed = (names: string | string[] | undefined): string[] =>
  typeof names === 'string' ? [names] : (names ?? []);

const namesToShow = (rule: ReadyRule): ViewName[] => [
  ...listed(rule.testID).map((name) => ({ by: 'testID' as const, name })),
  ...listed(rule.text).map((name) => ({ by: 'text' as const, name })),
  ...listed(rule.label).map((name) => ({ by: 'label' as const, name })),
];

const namesToLeave = (rule: ReadyRule): ViewName[] =>
  listed(rule.gone).map((name) => ({ by: 'testID' as const, name }));

/** Whether the rule names any view, and not only requests or a time. */
export const namesAView = (rule: ReadyRule): boolean =>
  namesToShow(rule).length + namesToLeave(rule).length > 0;

interface Seen {
  toShow: { name: ViewName; state: ReadyState }[];
  toLeave: { name: ViewName; state: ReadyState }[];
  holds: boolean;
}

async function lookFor<View extends FoundView>(
  screen: Screen<View>,
  rule: ReadyRule
): Promise<Seen> {
  const show = namesToShow(rule);
  const leave = namesToLeave(rule);
  const states =
    show.length + leave.length > 0 ? await screen.readForReady([...show, ...leave]) : [];
  const toShow = show.map((name, at) => ({ name, state: states[at] }));
  const toLeave = leave.map((name, at) => ({ name, state: states[show.length + at] }));
  return {
    toShow,
    toLeave,
    holds:
      toShow.every(({ state }) => state === 'drawn') &&
      toLeave.every(({ state }) => state !== 'drawn' && state !== 'unreadable'),
  };
}

/**
 * Whether the views the rule names are as it wants them this moment: one look, no wait. Undefined
 * when the screen could not be read.
 */
export async function readyShowsNow<View extends FoundView>(
  screen: Screen<View>,
  rule: ReadyRule
): Promise<boolean | undefined> {
  if (!namesAView(rule)) return false;
  try {
    const { holds, toShow, toLeave } = await lookFor(screen, rule);
    const unreadable = [...toShow, ...toLeave].some(({ state }) => state === 'unreadable');
    return unreadable ? undefined : holds;
  } catch {
    return undefined;
  }
}

/** The time a wait of `ownMs` may take when the scene must be over by `endBy`. */
export const cappedWait = (ownMs: number, nowMs: number, endBy = Infinity): number =>
  Math.min(ownMs, Math.max(0, endBy - nowMs));

/**
 * Waits until `ready` holds: every view it names is drawn, every view that must be gone has left
 * and, unless it says otherwise, no request was on its way for a while. The app's own fault ends
 * the wait at once and is what the scene reports, also when it shows only as the time runs out.
 */
export async function waitReady<View extends FoundView>(
  screen: Screen<View>,
  sceneId: string,
  ready: Ready,
  /** `play` is what the scene typed before, kept out of what the platform says. */
  { endBy, play = [] }: WaitLimits & { play?: readonly PlayStep[] } = {}
): Promise<ReadyResult> {
  const rule = ruleOf(ready);
  const hide = hidesTyped(play);
  const watchRequests = rule.requestsIdle !== false;
  const startMs = screen.elapsedMs();
  const limitMs = cappedWait(rule.timeoutMs ?? READY_TIMEOUT_MS, startMs, endBy);
  // The wait starts as busy: a request the screen sends a moment from now still counts.
  let lastBusyMs = startMs;
  let showedAView = false;
  const faultNow = async (hasFailed: boolean): Promise<ScreenFault | undefined> => {
    const fault = await screen.fault(hasFailed);
    return fault ? { ...fault, message: hide(fault.message) } : undefined;
  };
  for (;;) {
    const fault = await faultNow(false);
    if (fault) return { outcome: 'fault', fault, line: fault.message };

    let seen: Seen | undefined;
    let unreadable: string | undefined;
    try {
      seen = await lookFor(screen, rule);
    } catch (thrown) {
      unreadable = hide(messageOf(thrown));
    }
    showedAView ||= seen?.toShow.some(({ state }) => state === 'drawn') ?? false;
    const nowMs = screen.elapsedMs();
    const requests = watchRequests ? screen.requests() : { inFlight: [] };
    if (requests.inFlight.length > 0) lastBusyMs = nowMs;
    const quietMs = Math.min(nowMs - lastBusyMs, requests.quietMs ?? Infinity);
    if (seen?.holds && (!watchRequests || quietMs >= REQUESTS_QUIET_MS)) {
      return { outcome: 'ready', waitedMs: nowMs - startMs };
    }

    if (nowMs - startMs >= limitMs) {
      screen.onTimeUp?.();
      const lateFault = await faultNow(true);
      const reasons = reasonsOf(seen, unreadable, requests.inFlight.map(hide));
      const line = notReady(sceneId, limitMs, reasons);
      if (lateFault) {
        return { outcome: 'fault', fault: lateFault, line: endedWith(lateFault.message, line) };
      }
      return {
        outcome: 'timeout',
        limitMs,
        reasons,
        viewNeverShowed: namesToShow(rule).length > 0 && !showedAView,
        line,
      };
    }
    await screen.sleep(POLL_MS);
  }
}

function reasonsOf(
  seen: Seen | undefined,
  unreadable: string | undefined,
  inFlight: string[]
): string[] {
  const reasons = unreadable === undefined ? [] : [unreadable];
  for (const { name, state } of seen?.toShow ?? []) {
    if (state !== 'drawn') reasons.push(notShownReason(name, state));
  }
  for (const { name, state } of seen?.toLeave ?? []) {
    const reason = notGoneReason(name.name, state);
    if (reason) reasons.push(reason);
  }
  if (inFlight.length > 0) reasons.push(stillInFlight(inFlight));
  if (reasons.length === 0) reasons.push(notQuietFor(REQUESTS_QUIET_MS));
  // A tree that could not be read is said once, not for each name.
  return [...new Set(reasons)];
}

/** What a thrown value says. */
export const messageOf = (thrown: unknown): string =>
  thrown instanceof Error ? thrown.message : String(thrown);
