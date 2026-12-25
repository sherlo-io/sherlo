/**
 * WHAT `sherlo capture --scene` PRINTS.
 *
 * Pure, like everything under ./: state in, lines out. A scene is one variant of one screen; the
 * app is booted fresh on its first screen, its play steps tap and open links until the scene's
 * ready view shows, and it is stabilized and read. The route is the one the app's own navigation
 * reached, read from the app; a scene file names no route. The road that produces the state is the capture
 * socket (../seams/captureSocket); a posed run states the answer and a real run gets it from the
 * app, and neither changes a line of what is printed.
 *
 * EVERY ENDING IS NAMED, as it is for a story (./capturedStory), and the two bundler refusals are
 * the story screen's own. The tree is the story screen's tree: one drawing of a view, not two.
 */
import chalk from 'chalk';
import type { RefusedRequest } from '../../../react-native-storybook/src/mocking/refusedRequest';
import { bundleBuildFailureLines } from './bundleBuildFailure';
import type { BundleBuildFailure } from './bundleBuildFailure';
import {
  NOTHING_BEFORE_DEATH,
  errorLine,
  treeLines,
  renderCapturedStory,
  seconds,
  settledLine,
} from './capturedStory';
import type { CapturedView } from './capturedStory';
import { editDistance } from './closestIds';
import type { NoAppEnding } from './noAppLines';
import { discoverLeftLines, neverSettledLeftLines, refusalLeftLines } from './sceneLeftLines';
import { phoneNotAppliedLines } from './phoneNotAppliedLines';
import { likelyCauseLines, neverReachedLines } from './sceneDiagnosis';
import { threwLines } from './threwLines';
import type { SceneStop } from './sceneStop';

/**
 * A request that no mock answered; the app lists it whether the story refused it or let it through.
 * The details are what a discover capture sends (masked, never a whole body); a story record keeps none.
 */
export type UnansweredRequest = RefusedRequest & {
  /** The npm package whose code made the request, when the app's call stack names one. */
  library?: string;
  /** Set on the Mac, never by the app: the package under node_modules whose code holds the host (see ./senderByCode). */
  codeNames?: string;
};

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
  /** The ready view showed after step `atStep` of `of`, before the last one. */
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

/**
 * Every line `sherlo capture --scene` prints, in order, the view tree last and only with `--tree`.
 * With `--png`, the line before the closing blank says whether the picture was saved.
 */
export function renderCapturedScene(
  state: CapturedScene,
  picture?: ScenePicture,
  showTree = false
): string[] {
  const lines = [
    ...phoneNotAppliedLines('phoneNotApplied' in state ? state : {}),
    ...sceneLines(state, showTree),
  ];
  if (!picture) return lines;

  return [...lines.slice(0, -1), ...pictureLines(state, picture), ''];
}

/** Whether `--png` has a picture to show for the scene: captured, or stopped with its screen read. */
function sceneIsPictured(state: CapturedScene): boolean {
  const stoppedWithScreen = state.kind === 'never-reached' && state.stop?.screen !== undefined;
  return state.kind === 'scene' || state.kind === 'never-settled' || stoppedWithScreen;
}

/** Whether the screen says "Picture saved to" for this scene: its `--png` picture was written. */
export function pngPictureWritten(state: CapturedScene, picture?: ScenePicture): boolean {
  return picture !== undefined && !picture.error && sceneIsPictured(state);
}

/**
 * What `--png` came to: the saved path under a captured scene, or under a scene that stopped with
 * its screen read (the picture shows where it stopped), the save's error, or that no scene was captured.
 */
function pictureLines(state: CapturedScene, picture: ScenePicture): string[] {
  if (!sceneIsPictured(state)) {
    return [chalk.dim('No picture saved: the scene was not captured')];
  }

  return picture.error
    ? [chalk.dim(`No picture saved: ${picture.error}`)]
    : [chalk.dim(`Picture saved to ${picture.path}`)];
}

function sceneLines(state: CapturedScene, showTree: boolean): string[] {
  switch (state.kind) {
    case 'no-bundler':
    case 'no-app':
      return renderCapturedStory(state);

    case 'no-such-scene':
      return noSuchSceneLines(state.sceneId, state.known);

    case 'bundle-does-not-build':
      return bundleBuildFailureLines(state.failure);

    case 'crashed-at-boot': {
      const { name, message, file, line } = state.error;
      return [
        `${chalk.red('✖')}  ${chalk.bold(state.sceneId)} never booted - the app's own code threw at start`,
        '',
        `  ${name}: ${message} (${file}:${line})`,
        '',
      ];
    }

    case 'crashed-mid-capture':
      return [
        `${chalk.red('✖')}  ${chalk.bold(
          state.sceneId
        )} failed after it booted - the capture stopped before it finished`,
        '',
        ...(state.error ? threwLines(state.error, undefined) : [chalk.dim(NOTHING_BEFORE_DEATH)]),
        ...leftOfScene(state),
        '',
      ];

    case 'never-reached':
      return [
        `${chalk.red('✖')}  ${chalk.bold(state.sceneId)} never got ready - no view ${
          state.ready
        } showed, and the app stayed on ${route(state.stayedOn)}`,
        '',
        ...neverReachedLines(state),
        ...(state.discover && state.likelyCause ? likelyCauseLines(state.likelyCause) : []),
        ...leftOfScene(state),
        '',
      ];

    case 'never-settled':
      return [
        `${chalk.yellow('◦')}  ${chalk.bold(state.sceneId)} got ready but never stopped changing within ${
          state.seconds
        }s`,
        chalk.dim('   A test run of this scene would stop at the same limit. What it read then:'),
        ...(state.changing && state.changing.length > 0
          ? [chalk.dim(`   Still changing: ${state.changing.join(', ')}`)]
          : []),
        ...(state.threw ? ['', errorLine(state.threw)] : []),
        ...leftOfScene(state, neverSettledLeftLines),
        '',
        ...treeLines(state.tree, showTree),
        '',
      ];

    case 'play-target-missing':
      return [
        `${chalk.red('✖')}  ${chalk.bold(state.sceneId)} stopped on ${route(
          state.route
        )} - its play could not go on`,
        ...state.done.map((step) => chalk.dim(`   ${playStep(step)}`)),
        '',
        `  ${missedStep(state.missing)} within ${state.limitMs / 1000}s.`,
        ...(state.threw ? ['', errorLine(state.threw)] : []),
        ...leftOfScene(state),
        '',
      ];

    case 'restarted-mid-capture':
      return [
        `${chalk.red('✖')}  Scene ${chalk.bold(state.sceneId)} never finished: the app started over ${
          state.restarts
        } ${state.restarts === 1 ? 'time' : 'times'} while Sherlo captured it`,
        '',
        '  Add --json or --logs to see the log lines of each restart and what the bundler saw before it.',
        '',
      ];

    case 'scene':
      return [
        `${chalk.green('✔')}  ${chalk.bold(state.sceneId)} captured, the way a test run records it`,
        chalk.dim(`   booted fresh in ${seconds(state.bootMs)}`),
        ...state.play.map((step) => chalk.dim(`   played ${playStep(step)}`)),
        chalk.dim(`   reached ${route(state.reached.route)} in ${seconds(state.reached.ms)}`),
        settledLine(state.settled.ms, state.settled.frames),
        ...(state.threw ? ['', errorLine(state.threw)] : []),
        ...leftOfScene(state),
        '',
        ...treeLines(state.tree, showTree),
        '',
      ];
  }
}

/**
 * What the scene left behind, in the picture its capture's kind draws: a discover capture's list
 * of rules (whatever its ending), else the ending's own picture, the refusal unless it says otherwise.
 */
function leftOfScene<State extends SceneLeft & { discover?: true }>(
  state: State,
  endingPicture: (state: State) => string[] = refusalLeftLines
): string[] {
  return state.discover ? discoverLeftLines(state) : endingPicture(state);
}

/* ========================================================================== */

/** `ChatStack › Chat` - the route as the app's navigation names it, outermost first. */
export function route(names: string[]): string {
  return names.join(' › ');
}

/**
 * `tap chat-header-menu found no view with that testID`. The app spells a tap by text or label as
 * `text "Row"` / `label "Row"`; a bare name is a testID.
 */
function missedStep(step: PlayMissing): string {
  const [verb, target] = verbAndTarget(step);
  const [, by, name] = TEXT_OR_LABEL_TARGET.exec(target) ?? [];
  return `${verb} ${by ? name : target} found no view with that ${by ?? 'testID'}`;
}

/** A target the app spells `text "Row"` or `label "Row"`; any other is a bare testID. */
const TEXT_OR_LABEL_TARGET = /^(text|label) "([\s\S]*)"$/;

function verbAndTarget(step: PlayMissing): [string, string] {
  if ('tap' in step) return ['tap', step.tap];
  if ('longPress' in step) return ['long-press', step.longPress];
  if ('type' in step) return ['type', step.type];
  return [`swipe ${step.direction}`, step.swipe];
}

/** `tap chat-header-menu`, `long-press testID "row"` or `open myapp://chat-list` - one play step, named for the capture. */
export function playStep(step: PlayStep): string {
  if ('open' in step) return `open ${step.open}`;
  if ('tap' in step) return `tap ${step.tap}`;
  const [verb, target] = verbAndTarget(step);
  return `${verb} ${TEXT_OR_LABEL_TARGET.test(target) ? target : `testID "${target}"`}`;
}

/** The refusal for a scene id the app does not have, shared by `open --scene` and `capture --scene`. */
export function noSuchSceneLines(sceneId: string, known: string[]): string[] {
  return [
    `${chalk.red('✖')}  No scene ${chalk.bold(sceneId)} in this app`,
    '',
    ...closestScenes(sceneId, known),
    '',
  ];
}

/**
 * The scenes offered back when the id was wrong: the few nearest to what was typed, by edit
 * distance, so a typo finds its target and a different screen's scenes stay out of the way.
 */
function closestScenes(typed: string, known: string[]): string[] {
  if (known.length === 0) return [chalk.dim('This app has no scenes at all.')];

  const nearest = [...known]
    .sort((a, b) => editDistance(typed, a) - editDistance(typed, b))
    .slice(0, 3);

  return [
    chalk.dim(`Closest of this app's ${known.length} scenes:`),
    ...nearest.map((id) => `  ${id}`),
  ];
}
