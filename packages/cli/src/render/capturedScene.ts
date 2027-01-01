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
import { bundleBuildFailureLines } from './bundleBuildFailure';
import {
  NOTHING_BEFORE_DEATH,
  errorLine,
  treeLines,
  renderCapturedStory,
  seconds,
  settledLine,
  UNUSED_MOCK_ERROR,
  unusedMockLines,
} from './capturedStory';
import { editDistance } from './closestIds';
import { discoverLeftLines, neverSettledLeftLines, refusalLeftLines } from './sceneLeftLines';
import { phoneNotAppliedLines } from './phoneNotAppliedLines';
import { likelyCauseLines, neverReachedLines } from './sceneDiagnosis';
import { threwLines } from './threwLines';
import type { CapturedScene, PlayMissing, PlayStep, SceneLeft, ScenePicture } from './sceneTypes';

export type * from './sceneTypes';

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
      if (state.threw?.name === UNUSED_MOCK_ERROR) {
        return [...unusedMockLines(state.sceneId, state.threw.message), ...leftOfScene(state), ''];
      }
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
function playStep(step: PlayStep): string {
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
