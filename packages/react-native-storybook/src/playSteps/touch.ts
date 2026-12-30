/**
 * The touch and the link a play step is made of (see ./index for when each is used). Apart from the
 * player, so that the tests of the player every platform shares act on the phone with these too.
 */
import { Linking } from 'react-native';
import { logTheLine } from '../connection';
import { unreachedReason } from '../nativeTouch';
import type { WalkedFiber } from '../sealedCore';
import type { OpenStep } from '../scenes';
import SherloModule from '../SherloModule';
import { nativeTagOf, publicInstanceOf, touchEvent } from '../tapReach';
import type { Frame } from '../tapReach';
import type { Found } from '../visibleViews';

/** How long a link waits for the system to take it. */
const STEP_TIMEOUT_MS = 10_000;
/** How long the finger rests on the view: past a Pressable's press-in delay, short of a long press. */
export const PRESS_HOLD_MS = 150;
/** How long the finger rests for a long-press: past a Pressable's 500 ms long-press delay. */
export const LONG_PRESS_HOLD_MS = 800;
/** How long a link has to reach the app's navigation (a `url` event is native code's, a tick later). */
const LINK_SETTLE_MS = 300;

/**
 * Open the link as the system does for a member's tap on it: the app is asked to open its own URL,
 * native code hands it back as a `url` event, and the navigation's linking routes it. Throws one
 * line when the system finds no app for the link (a scheme the app does not register).
 */
export async function openLink(step: OpenStep): Promise<void> {
  if (typeof step.open !== 'string' || !step.open.includes('://')) {
    throw new Error(`"${step.open}" is not a link (expected scheme://path)`);
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLate = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`the system did not take the link after ${STEP_TIMEOUT_MS / 1000} s`)),
      STEP_TIMEOUT_MS
    );
  });
  try {
    await Promise.race([Linking.openURL(step.open), tooLate]);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`no app takes ${step.open}: ${reason}`);
  } finally {
    clearTimeout(timer);
  }
  await new Promise((resolve) => setTimeout(resolve, LINK_SETTLE_MS));
}

/**
 * Tap the view found: by the native touch at its frame's middle, held PRESS_HOLD_MS, else by the
 * synthetic press (see the top of ./index for where that is), which also stands in when the
 * touch landed inside the target and no React recognizer took it. Throws when the touch hit
 * another view, or when this iOS lacks the private calls the touch is made of.
 */
export async function tapView(
  { fiber, frame }: Found,
  stage: string,
  holdMs = PRESS_HOLD_MS,
  verb: 'tap' | 'long-press' = 'tap'
): Promise<void> {
  const x = frame ? frame.x + frame.width / 2 : 0;
  const y = frame ? frame.y + frame.height / 2 : 0;
  const touched = frame ? await SherloModule.tap(x, y, holdMs) : null;
  // One line per tap step, written where the step ends: the path it took, the point, the target's
  // native tag and, when the native touch answered, what it hit.
  const logTap = (path: string) =>
    logTheLine(
      `${stage} ${verb} by ${path} at ${x},${y} target ${nativeTagOf(fiber)}` +
        (touched
          ? ` hitClass ${touched.hitClass} hitTag ${touched.hitTag} reachedReact ${touched.reachedReact}`
          : '')
    );
  if (!touched) return logTap(await pressView(fiber, frame, holdMs, verb));
  const unreached = unreachedReason(fiber, touched, verb);
  if (unreached) {
    logTap('native touch');
    throw new Error(unreached);
  }
  // The touch landed inside the target and no React recognizer took it (a native control, say):
  // nothing covers the target, so the synthetic press stands in.
  logTap(touched.reachedReact ? 'native touch' : await pressView(fiber, frame, holdMs, verb));
}

/* ========================================================================== */

/**
 * The synthetic press of `fiber`: the view that becomes the responder is granted the touch and
 * released after PRESS_HOLD_MS. With no responder on the way to the root, the nearest component
 * above the view that takes an `onPress` is called. Says which of the two answered, and throws
 * when nothing does.
 */
async function pressView(
  fiber: WalkedFiber,
  frame: Frame | undefined,
  holdMs = PRESS_HOLD_MS,
  verb: 'tap' | 'long-press' = 'tap'
): Promise<'synthetic press' | 'the nearest onPress' | 'the nearest onLongPress'> {
  const handler = verb === 'tap' ? 'onPress' : 'onLongPress';
  const path: WalkedFiber[] = [];
  for (let node: WalkedFiber | null | undefined = fiber; node; node = node.return) {
    if (typeof node.type === 'string' && node.memoizedProps) path.push(node);
  }
  const at = frame
    ? { pageX: frame.x + frame.width / 2, pageY: frame.y + frame.height / 2 }
    : { pageX: 0, pageY: 0 };
  const touched = publicInstanceOf(fiber);
  let timestamp = 0;
  const eventFor = (responder: WalkedFiber | undefined, phase: string) =>
    touchEvent(touched, responder && publicInstanceOf(responder), at, timestamp, phase);

  const responder = findResponder(path, eventFor);
  if (responder) {
    responder.memoizedProps.onResponderGrant?.(eventFor(responder, 'onResponderGrant'));
    await new Promise((resolve) => setTimeout(resolve, holdMs));
    timestamp += holdMs;
    responder.memoizedProps.onResponderRelease?.(eventFor(responder, 'onResponderRelease'));
    return 'synthetic press';
  }
  for (let above: WalkedFiber | null | undefined = fiber; above; above = above.return) {
    const onHandler = above.memoizedProps?.[handler];
    if (typeof onHandler === 'function') {
      onHandler(eventFor(fiber, handler));
      return verb === 'tap' ? 'the nearest onPress' : 'the nearest onLongPress';
    }
  }
  throw new Error(
    `nothing at the view answers a ${verb} (no responder and no ${handler} above it)`
  );
}

/**
 * The view that takes the touch, as React Native's responder system picks it: any view asking
 * during the capture phase, from the root down, else the first view asking as the start bubbles up
 * from the touched view.
 */
function findResponder(
  path: WalkedFiber[],
  eventFor: (responder: WalkedFiber, phase: string) => object
): WalkedFiber | undefined {
  const asks = (fiber: WalkedFiber, handler: string): boolean => {
    const ask = fiber.memoizedProps?.[handler];
    return typeof ask === 'function' && ask(eventFor(fiber, handler)) === true;
  };
  const capturing = [...path]
    .reverse()
    .find((fiber) => asks(fiber, 'onStartShouldSetResponderCapture'));
  return capturing ?? path.find((fiber) => asks(fiber, 'onStartShouldSetResponder'));
}
