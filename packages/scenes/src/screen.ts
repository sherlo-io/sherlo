// What a platform gives the player: a screen it can look at and act on.
import type { ViewName } from './names.js';
import type { Direction, SceneEnding, TapTarget } from './types.js';

/** A view a look found. A platform adds its own handle to it. */
export interface FoundView {
  /** Whether a finger could land on it now. */
  onScreen: boolean;
  /** Why this view can never be acted on, though it is on screen; the step fails at once. */
  blockedBy?: string;
}

export interface Look<View extends FoundView> {
  /** The drawn views that match, the topmost first, then the leftmost. */
  views: View[];
  /** Why no match can be reached, said when the time runs out with every one of them off screen. */
  blocked?: string;
}

/**
 * `hidden`: there but not drawn. `too-deep`: past the depth the platform can read. `unreadable`:
 * the screen could not be read at all.
 */
export type ReadyState = 'drawn' | 'hidden' | 'absent' | 'too-deep' | 'unreadable';

/** What the app or the page itself did wrong. It ends the scene ahead of any miss or wait. */
export interface ScreenFault {
  ending: Extract<SceneEnding, 'unmocked-request' | 'page-failed'>;
  name: string;
  message: string;
}

export type LastResort = { done: true } | { done: false; reason?: string };

/**
 * Whatever looks for a name matches it by `isMatch` (names.ts), and by no rule of its own:
 * - a testID is matched exactly;
 * - in a text or a label, any whitespace is one space, and curly and straight quotes are the same;
 * - a target with several names goes by its testID, else its label, else its text.
 */
export interface Screen<View extends FoundView = FoundView> {
  /** A look that throws, as one at a loading page does, is asked again until the time runs out. */
  look(target: TapTarget): Promise<Look<View>>;
  /** Each act throws one line that says why the view did not take it. */
  tap(view: View): Promise<void>;
  longPress(view: View): Promise<void>;
  type(view: View, text: string): Promise<void>;
  swipe(view: View, direction: Direction): Promise<void>;
  open(address: string): Promise<void>;
  /** Why `address` is none this platform opens; null when it is one. */
  linkProblem(address: string): string | null;
  /** The state of each name, in the order asked. */
  readForReady(names: ViewName[]): Promise<ReadyState[]>;
  /**
   * The requests on their way now, each as `GET https://...`. `quietMs` is how long ago the last
   * one began or ended, from a platform that sees every one of them.
   */
  requests(): { inFlight: string[]; quietMs?: number };
  /**
   * Said word for word: the player takes the typed text out of it. `hasFailed`: a look, an act or a
   * wait has just failed for good. A platform whose app may go on after an error of its own tells
   * that error only then, for it says why.
   */
  fault(hasFailed: boolean): Promise<ScreenFault | null>;
  /**
   * Another way to act on a target no look found, as on a button of a system pop-up. Asked only for
   * a text or a label with no index.
   */
  lastResort?(target: TapTarget, act: 'tap' | 'longPress'): Promise<LastResort>;
  /** Lets the screen come to rest before the last look that asks whether it is ready too early. */
  settle?(): Promise<void>;
  /** A ready wait ran out: whatever counts only once the screen is judged, counts from here. */
  onTimeUp?(): void;
  /** Time that passed, on a clock no scene can stop. */
  elapsedMs(): number;
  sleep(ms: number): Promise<void>;
}
