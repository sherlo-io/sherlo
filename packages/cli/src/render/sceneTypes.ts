/** WHAT A SCENE RUN CAN COME TO: the shapes the scene screens (./capturedScene and beside it) draw. */
import type { BundleBuildFailure } from './bundleBuildFailure';
import type { CapturedView } from './capturedStory';
import type { NoAppEnding } from './noAppLines';
import type { SceneStop } from './sceneStop';
import type { UnansweredRequest } from './unansweredRequest';

/** What the SDK finds wrong in a faked GraphQL answer, as the app lists it. */
export type AnswerFinding = {
  kind:
    | 'field-missing'
    | 'typename-missing'
    | 'typename-matches-no-fragment'
    | 'no-query-text'
    | 'field-extra'
    | 'field-wrong-type';
  operation?: string;
  path?: string;
  expected?: string;
};

/** What a never-reached scene's record points to as its likely cause. */
export type LikelyCause = ('unanswered-requests' | 'logged-errors')[];

/** What the app threw, ran as real code and left unanswered, as the story's record keeps them; each only when there is any. */
export type SceneLeft = {
  /** What the app threw; `file` and `line` are where, when the app's stack said. */
  threw?: { name: string; message: string; file?: string; line?: number };
  stillReal?: string[];
  unanswered?: UnansweredRequest[];
  /** The ready view showed once `atStep` of the `of` steps had played: 0 when ahead of them all. */
  readyTooEarly?: { atStep: number; of: number };
  /** What the SDK found wrong in the faked GraphQL answers of the scene. */
  answerFindings?: AnswerFinding[];
  /** The distinct errors the app logged during the scene, counted and capped, as the app listed them. */
  loggedErrors?: { messages: { message: string; times: number }[]; moreLeftOut: number };
  /** The module fakes the scene declared and the app never used. */
  mockNotApplied?: { module: string; why?: 'bundler-had-not-seen-it' }[];
  /** The shape a fake gave a field, against the shape the app reads it as. */
  crashCause?: { dataPath: string; gave: string; appExpects: string };
  /** The requests a rule of the scene let reach the real network. */
  letThrough?: UnansweredRequest[];
  /** How the last run of the same scene ended, to say what changed. */
  lastRun?: {
    ending: 'captured' | 'never-settled' | 'never-reached';
    route: string[];
    refused: number;
  };
  /** The phone settings the scene asked for and Sherlo could not write. */
  phoneNotApplied?: {
    setting: string;
    wanted: string;
    why: 'app-not-installed' | 'phone-refused';
  }[];
};

/**
 * One step of a scene's `play`, as the scene file wrote it: a tap, a long-press, a typing or a
 * swipe on a view (named, never the typed text), or one of the app's own links.
 */
export type PlayStep =
  | { tap: string }
  | { longPress: string }
  | { type: string }
  | { swipe: string; direction: 'left' | 'right' | 'up' | 'down' }
  | { open: string };

/** The step whose view never showed: any step but a link. */
export type PlayMissing = Exclude<PlayStep, { open: string }>;

/** How a scene run ended, without the bundler's two refusals, which carry a port. */
export type SceneEnding =
  | { kind: 'no-such-scene'; sceneId: string; known: string[] }
  /** The bundler could not build the app's code, so the launched app never started. */
  | { kind: 'bundle-does-not-build'; sceneId: string; failure: BundleBuildFailure }
  /** The app's own JS threw while it started, before any scene could be put on it. */
  | {
      kind: 'crashed-at-boot';
      sceneId: string;
      error: { name: string; message: string; file: string; line: number };
    }
  /** The app booted and took the capture, and the capture threw; `error` is what the app said, when it said. */
  | ({
      kind: 'crashed-mid-capture';
      sceneId: string;
      error?: {
        name: string;
        message: string;
        /** Where the crash came from in the app's source, and the data it was reading. */
        file?: string;
        line?: number;
        dataPath?: string;
        /** The stack's top frames, as the app sent them, until they are read through the bundler. */
        topFrames?: string[];
      };
    } & SceneLeft)
  /** The app booted, and the scene's ready view never showed; `stayedOn` is the route the app was on. */
  | ({
      kind: 'never-reached';
      sceneId: string;
      ready: string;
      stayedOn: string[];
      /** The test ids on screen when the wait gave up, for the json reply only. */
      seen?: { testIDs: string[]; more: number };
      /** What the record points to as the likely cause. */
      likelyCause?: LikelyCause;
      /** Where the app stopped, when its screen was read: covered, blank or on another screen. */
      stop?: SceneStop;
    } & SceneLeft)
  /** A play step found no view with its testID within its limit; `route` is where the app stood. */
  | ({
      kind: 'play-target-missing';
      sceneId: string;
      route: string[];
      /** The steps done before the one that found nothing. */
      done: PlayStep[];
      missing: PlayMissing;
      limitMs: number;
    } & SceneLeft)
  /** The scene got ready and was read, but its screen never stopped changing within `seconds`. */
  | ({
      kind: 'never-settled';
      sceneId: string;
      seconds: number;
      reached: { route: string[]; ms: number };
      /** The views still changing when the stabilization gave up, by the tag the tree draws each by. */
      changing?: string[];
      tree: CapturedView;
    } & SceneLeft)
  /** The app took the capture and started over `restarts` times, and no picture came of it. */
  | { kind: 'restarted-mid-capture'; sceneId: string; restarts: number }
  /** The record. `bootMs` is the fresh boot; `reached.ms` is from there to the ready view showing. */
  | ({
      kind: 'scene';
      sceneId: string;
      bootMs: number;
      reached: { route: string[]; ms: number };
      play: PlayStep[];
      settled: { ms: number; frames: number };
      /** The phone's own density and font scale; absent when an older app says nothing of them. */
      density?: number;
      fontScale?: number;
      tree: CapturedView;
    } & SceneLeft);

/** How a run of `sherlo capture --scene` ended, as the screen needs it. */
export type CapturedScene = ({ kind: 'no-bundler'; port: number } | NoAppEnding | SceneEnding) & {
  /** The scene was a discover capture: its unanswered requests are the result, listed as rules. */
  discover?: true;
};

/** The picture `--png` asked for: where it goes, and why saving it failed when it did. */
export type ScenePicture = { path: string; error?: string };
