// Every sentence a scene ends with. A platform adds only why a view did not take an act.
import { matchedBy } from './names.js';
import type { ViewName } from './names.js';
import type { ReadyState } from './screen.js';
import { targetOf } from './types.js';
import type { PlayStep, TapTarget } from './types.js';

/** A limit is told as it was written; a wait cut short on a real clock is told to a tenth. */
const secondsOf = (ms: number): string =>
  `${Number.isInteger(ms) ? ms / 1_000 : Math.round(ms / 100) / 10} s`;

/** What the target is matched by: `testID "Row"`, `label "Row"` or `text "Row"`. */
export function nameOf(target: TapTarget): string {
  const wanted = matchedBy(target);
  return wanted ? `${wanted.by} "${wanted.name}"` : 'no name';
}

const indexSuffix = (index: number | undefined): string => (index ? ` #${index}` : '');

/** A step as every message names it. The text it types is left out. */
export function describeStep(step: PlayStep): string {
  if ('open' in step) return `open ${step.open}`;
  if ('ready' in step) return 'ready';
  if ('type' in step) return `type ${nameOf({ testID: step.type.testID })}`;
  if ('swipe' in step) {
    const { testID, index, direction } = step.swipe;
    return `swipe ${direction} ${nameOf({ testID })}${indexSuffix(index)}`;
  }
  const [verb, named] = 'longPress' in step ? ['long-press', step.longPress] : ['tap', step.tap];
  const target = targetOf(named);
  return `${verb} ${nameOf(target)}${indexSuffix(target.index)}`;
}

export const stepOf = (step: number, of: number, description: string): string =>
  `step ${step} of ${of} (${description})`;

export const couldNotPlay = (sceneId: string, step: string, reason: string): string =>
  `Scene ${sceneId} could not play ${step}: ${reason}`;

/** What ended a scene, and then what else went wrong: a step's miss or a ready that never held. */
export const endedWith = (ended: string, alsoWrong: string): string =>
  `${ended}${/[.!?]$/.test(ended) ? '' : '.'} ${alsoWrong}`;

export const NAMES_NO_VIEW = 'a tap names no testID, text or label';

export const OPEN_NEEDS_READY = "needs a ready after it (a ready step, or the scene's ready)";

export const SCENE_TIME_RAN_OUT = 'the time the scene may take ran out before it';

export function noVisibleView(target: TapTarget, limitMs: number, visible: number): string {
  const wanted = target.index ? ` (wanted #${target.index}, ${visible} visible)` : '';
  return `no visible view with ${nameOf(target)} after ${secondsOf(limitMs)}${wanted}`;
}

export const allOffScreen = (target: TapTarget): string =>
  `every view with ${nameOf(target)} is off screen`;

export const severalMatches = (
  sceneId: string,
  step: string,
  named: string,
  count: number
): string =>
  `Scene ${sceneId} ${step}: ${count} views match ${named} and the topmost was taken. Add an index to say which.`;

export const readyBeforeStep = (sceneId: string, step: string): string =>
  `Scene ${sceneId} was already ready before ${step}, so its picture does not prove that step worked.`;

/** Why a view that must show does not count as showing. */
export function notShownReason({ by, name }: ViewName, state: ReadyState): string {
  if (state === 'unreadable') return UNREADABLE;
  if (by === 'text') return `no view on screen shows the text "${name}"`;
  if (by === 'label') return `no view on screen has the accessibility label "${name}"`;
  if (state === 'too-deep') {
    return `view "${name}" is past the inspector's depth limit, so it cannot be seen`;
  }
  return state === 'hidden'
    ? `view "${name}" is on screen but not drawn`
    : `no view on screen has testID "${name}"`;
}

/** What to say of a view that must be gone; nothing when it plainly is. */
export function notGoneReason(name: string, state: ReadyState): string | undefined {
  if (state === 'unreadable') return UNREADABLE;
  if (state === 'drawn') return `view "${name}" is still showing`;
  // Named so a view the platform cannot see is not mistaken for one that left.
  return state === 'too-deep'
    ? `view "${name}" is past the inspector's depth limit and was read as gone`
    : undefined;
}

const UNREADABLE = 'the native view tree could not be read';

export const stillInFlight = (requests: string[]): string =>
  `${requests.length} ${requests.length === 1 ? 'request' : 'requests'} still in flight: ${requests.join(', ')}`;

export const notQuietFor = (quietMs: number): string =>
  `its requests had not been done for ${secondsOf(quietMs)}`;

export const notReady = (sceneId: string, limitMs: number, reasons: string[]): string =>
  `Scene ${sceneId} was not ready after ${secondsOf(limitMs)}: ${reasons.join('; ')}.`;

export const sameId = (
  id: string,
  one: { name: string; file: string },
  other: { name: string; file: string }
): string =>
  `Two scenes have the id ${id}: ${one.name} in ${one.file} and ${other.name} in ${other.file}. Give one of them another name. When two files share a name, rename the newer one and put its screen in front, such as InboxFilters: approved pictures follow the file's name.`;

export const refusedScene = (file: string, name: string, reason: string): string =>
  `Scene file ${file}: scene ${name} ${reason}.`;

/** `where` is `the file` or `scene Name`. */
export const oldKey = (file: string, where: string, key: string): string =>
  `Scene file ${file}: ${where} has a "${key}" key, which scenes no longer take. List what the scene starts from in "given" instead, such as given: [signedOut(), mock(...)].`;

export const serverInCloud = (sceneId: string, title: string): string =>
  `Scene ${sceneId} starts a server (${title}), which the cloud does not run. Mock its answers in "given" instead.`;
