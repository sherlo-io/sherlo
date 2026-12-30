// The steps of a scene and its ready rules, carried out on its screen.
import { messageOf } from './givenParts.js';
import type { Found, Screen } from './pageScreen.js';
import type { ReadyRule, Step, Target } from './scenes.js';

const FIND_MS = 5_000;
const POLL_MS = 100;
const READY_MS = 30_000;

type Named = Exclude<Target, string>;

const targetOf = (target: Target): Named =>
  typeof target === 'string' ? { testID: target } : target;

const nameOf = ({ testID, text, label }: Named): string => text ?? label ?? testID ?? '';

export const ruleOf = (ready: string | ReadyRule): ReadyRule =>
  typeof ready === 'string' ? { testID: ready } : ready;

const listed = (value: string | string[] | undefined): string[] =>
  value === undefined ? [] : [value].flat();

/** What a rule names on the screen, each with how it reads in a message. */
const namedIn = ({ testID, text, label, gone }: ReadyRule) => [
  ...listed(testID).map((id) => ({ target: { testID: id }, there: true, as: `testID "${id}"` })),
  ...listed(text).map((each) => ({ target: { text: each }, there: true, as: `text "${each}"` })),
  ...listed(label).map((each) => ({ target: { label: each }, there: true, as: `label "${each}"` })),
  ...listed(gone).map((id) => ({ target: { testID: id }, there: false, as: `"${id}" to be gone` })),
];

/** Whether a rule says anything to wait for. */
export const saysWhen = (rule: ReadyRule): boolean =>
  namedIn(rule).length > 0 || rule.requestsIdle === true;

/** The first thing a rule names that does not hold now; nothing when all do. */
async function missingOf(screen: Screen, rule: ReadyRule): Promise<string | undefined> {
  for (const { target, there, as } of namedIn(rule)) {
    if ((await screen.find(target)).length > 0 !== there) return as;
  }
  return undefined;
}

/**
 * Asks `attempt` until it gives a value or the time is up. A page that is loading throws from a read: it is asked
 * again, and what it threw is the reason if the time runs out. A fault of the page ends the wait at once.
 */
async function poll<Value>(
  screen: Screen,
  timeoutMs: number,
  attempt: () => Promise<{ value: Value } | { waiting: string }>
): Promise<Value> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    screen.check();
    const tried = await attempt().catch((thrown: Error) => ({ waiting: thrown.message }));
    if ('value' in tried) return tried.value;
    if (Date.now() >= deadline) throw new Error(tried.waiting);
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

export async function waitReady(screen: Screen, ready: string | ReadyRule): Promise<void> {
  const rule = ruleOf(ready);
  const timeoutMs = rule.timeoutMs ?? READY_MS;
  const notReady = (waitingFor: string) => ({
    waiting: `not ready after ${timeoutMs} ms, waiting for ${waitingFor}`,
  });
  await poll(screen, timeoutMs, async () => {
    const missing = await missingOf(screen, rule);
    if (missing) return notReady(missing);
    if (rule.requestsIdle !== false && !screen.requestsIdle()) return notReady('requests to stop');
    return { value: true };
  });
  screen.check();
}

async function find(screen: Screen, target: Named): Promise<Found> {
  const { index } = target;
  const name = `"${nameOf(target)}"`;
  type Matched = { first: Found; count: number };
  const { first, count } = await poll<Matched>(screen, FIND_MS, async () => {
    const matches = await screen.find(target);
    const at = matches[index ?? 0];
    if (at) return { value: { first: at, count: matches.length } };
    return {
      waiting:
        matches.length === 0
          ? `nothing visible matches ${name}`
          : `${name} matches ${matches.length} elements: there is no index ${index}`,
    };
  });
  if (index === undefined && count > 1) {
    throw new Error(`${name} matches ${count} elements: add index`);
  }
  return first;
}

/**
 * Fails when `ready` holds before the last play step: that step would prove nothing. It looks once
 * the page has settled, so that what comes by itself a moment after loading is there to be seen.
 */
export async function refuseHeld(screen: Screen, ready: string | ReadyRule): Promise<void> {
  const rule = ruleOf(ready);
  if (namedIn(rule).length === 0) return;
  await screen.settle();
  screen.check();
  if (await missingOf(screen, rule)) return;
  throw new Error('Ready already held before the last play step, so the step proves nothing');
}

/**
 * Carries out one play step; `before` runs once its target is there, just ahead of the step
 * itself, and not ahead of a wait, which does nothing to the screen.
 */
export async function perform(
  screen: Screen,
  step: Step,
  before: () => Promise<void>
): Promise<void> {
  if ('ready' in step) {
    await waitReady(screen, step.ready);
  } else if ('open' in step) {
    await before();
    await screen.open(step.open);
  } else {
    const target =
      'tap' in step
        ? targetOf(step.tap)
        : 'longPress' in step
          ? targetOf(step.longPress)
          : 'type' in step
            ? { testID: step.type.testID }
            : { testID: step.swipe.testID, index: step.swipe.index };
    await find(screen, target);
    await before();
    // Looked for again: the page may have changed while `before` waited.
    const found = await find(screen, target);
    if ('tap' in step) await found.tap();
    else if ('longPress' in step) await found.longPress();
    else if ('type' in step) await found.type(step.type.text);
    else await found.swipe(step.swipe.direction);
  }
  screen.restartIdle();
  screen.check();
}

/** How far apart two pictures are, in our own words and numbers (`pictureDifference`). */
const DIFFERENCE = /(\d+ pixels still change, by up to \d+ of 255, within \d+x\d+ at \d+,\d+)/;

/**
 * A message with every text the scene types left out: a browser's own error may quote it. Only what
 * tells two pictures apart stays whole, whatever number was typed.
 */
export const withoutTyped = (message: string, play: Step[]): string => {
  const typed = play.flatMap((step) => ('type' in step && step.type.text ? [step.type.text] : []));
  // The longest first: a shorter one may be a part of it.
  typed.sort((a, b) => b.length - a.length);
  return message
    .split(DIFFERENCE)
    .map((part) =>
      DIFFERENCE.test(part)
        ? part
        : typed.reduce((text, each) => text.replaceAll(each, '<typed>'), part)
    )
    .join('');
};

/**
 * A loaded screen's play, then its ready rule, then `finish`. A failure names its step. `onPhase`
 * says which of the two is under way; no ready rule waits past `endBy`; `beforeLastAct` runs just
 * ahead of the last step that does something.
 */
export async function playScene<Seen>(
  screen: Screen,
  { play = [], ready }: { play?: Step[]; ready: string | ReadyRule },
  {
    finish,
    beforeLastAct,
    onPhase,
    endBy = Infinity,
  }: {
    finish: () => Promise<Seen>;
    beforeLastAct?: () => Promise<void>;
    onPhase?: (phase: 'play' | 'ready') => void;
    endBy?: number;
  }
): Promise<Seen> {
  const capped = (value: string | ReadyRule): ReadyRule => {
    const rule = ruleOf(value);
    const left = Math.max(0, Math.ceil((endBy - Date.now()) / 1_000) * 1_000);
    return { ...rule, timeoutMs: Math.min(rule.timeoutMs ?? READY_MS, left) };
  };
  let during = '';
  try {
    onPhase?.('play');
    // A step that only waits changes nothing, so the guard belongs to the last one that acts.
    const lastAct = play.findLastIndex((step) => !('ready' in step));
    for (const [index, step] of play.entries()) {
      during = `Step ${index + 1} of ${play.length} (${stepTitle(step)}): `;
      const next = 'ready' in step ? { ready: capped(step.ready) } : step;
      await perform(screen, next, async () => {
        if (index === lastAct) await beforeLastAct?.();
      });
    }

    onPhase?.('ready');
    // A page fault can show only after the last step's own check, so a later failure names that step.
    if (during) during = `After ${during.charAt(0).toLowerCase()}${during.slice(1)}`;
    await waitReady(screen, capped(ready));
    return await finish();
  } catch (thrown) {
    throw new Error(`${during}${messageOf(thrown)}`);
  }
}

/** A scene played to its picture and words. */
export const playToPicture = (
  screen: Screen,
  scene: { play?: Step[]; ready: string | ReadyRule },
  onPhase: (phase: 'play' | 'ready') => void,
  endBy?: number
): Promise<{ picture: Buffer; words: string[] }> =>
  playScene(screen, scene, {
    onPhase,
    endBy,
    beforeLastAct: () => refuseHeld(screen, scene.ready),
    finish: async () => {
      const seen = await screen.capture(endBy);
      screen.check();
      return seen;
    },
  });

/** A step as a failure names it. It never holds typed text. */
export function stepTitle(step: Step): string {
  const aimed = (target: Target): string => {
    const named = targetOf(target);
    const index = named.index === undefined ? '' : `, index ${named.index}`;
    return `"${nameOf(named)}"${index}`;
  };
  if ('tap' in step) return `Tap ${aimed(step.tap)}`;
  if ('longPress' in step) return `Long press ${aimed(step.longPress)}`;
  if ('type' in step) return `Type into "${step.type.testID}"`;
  if ('swipe' in step) return `Swipe ${aimed(step.swipe)} ${step.swipe.direction}`;
  if ('open' in step) return `Open "${step.open}"`;
  const waited = namedIn(ruleOf(step.ready)).map(({ as }) => as);
  return `Wait for ${waited.join(', ') || 'requests to stop'}`;
}
