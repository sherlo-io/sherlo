/**
 * `sherlo open` - the page of the kept captures (./openPage). `--scene <id>` opens one scene live,
 * and `--story <id>` puts the running app on one named story. The page also runs the project's
 * scenes live: a web project's in the browser (./openWeb), a phone project's on the phone
 * (./openPhone).
 *
 * A story's whole road is ../../seams/letterbox: the address Sherlo adds to the bundler, which the
 * SDK inside a running app is listening on. Nothing here talks to Sherlo's backend, reads the
 * project folder or needs a token - this command never leaves the developer's own machine.
 *
 * EVERY ENDING IS A NAMED ONE, because an agent is a first-class caller: it reads the first line
 * and acts on it, and "something went wrong" is not something to act on. The exit code separates
 * the two kinds of ending a caller cares about - the story is on screen, or it is not.
 */
import {
  JSON_OPTION,
  PORT_OPTION,
  SCENE_OPTION,
  STORY_OPTION,
  TIMEOUT_OPTION,
  WAIT_OPTION,
  sceneWithStoryRefusal,
} from '../../constants';
import { throwError, readPort, EXIT_BLOCK, exitAfterOutput } from '../../helpers';
import {
  emit,
  letterbox,
  holdTheCleanDevice,
  endOnNotDebuggable,
  isWebOnlyProject,
  listedScenes,
  getCwd,
  webAppsOn,
  webPackageOf,
  refuseWebAppOffTheBrowserRoad,
  localServer,
  workstation,
  type OpenStoryResult,
  type OpenSceneResult,
} from '../../seams';
import type { OpenedStory } from '../../render';
import type { OpenOptions } from './openOptions';
import openPage from './openPage';
import { openPhone } from './openPhone';
import { openWeb } from './openWeb';
import { endOnUnreadableScene } from '../shared/phoneOfScene';
import {
  bootOnScene,
  cleanPhone,
  findPhone,
  openedSceneEnding,
  readSetup,
  setPhoneUp,
} from './showScene';

/** How long `--wait` waits before it says the app never reported the story. */
const DEFAULT_TIMEOUT_SECONDS = 30;

async function open(passedOptions: OpenOptions): Promise<void> {
  const storyId = passedOptions[STORY_OPTION];
  const sceneId = passedOptions[SCENE_OPTION];

  if (sceneId && storyId) {
    throwError({ message: sceneWithStoryRefusal('open') });
  }
  // With nothing named to open, the page: of the captures, or of the project's scenes too, which
  // only a person at the keyboard can use. `--json` prints the captures alone.
  if (!sceneId && !storyId) {
    const showsScenes =
      !passedOptions[JSON_OPTION] && localServer().watched() && isWebOnlyProject(getCwd());
    const web = showsScenes ? await webPackageOf(getCwd()) : undefined;
    if (web?.openSceneStream) return openWeb(web, passedOptions);
    if (showsPhoneScenes(passedOptions)) return openPhone(readPort(passedOptions[PORT_OPTION]));
    return openPage(passedOptions);
  }
  if (passedOptions[JSON_OPTION]) {
    throwError({
      message: `\`--${JSON_OPTION}\` goes with \`npx sherlo open\` alone, with no story or scene.`,
    });
  }

  if (sceneId || isWebOnlyProject(getCwd())) {
    // A web project shows its scene on a page in the browser, and refuses a story (./openWeb).
    const web = await webPackageOf(getCwd());
    if (web) return openWeb(web, passedOptions);
    refuseWebAppOffTheBrowserRoad(getCwd());
  }
  if (sceneId) return openScene(sceneId, passedOptions);

  // With no scene, the page's return above leaves only a named story.
  const namedStory = storyId as string;
  const port = readPort(passedOptions[PORT_OPTION]);
  const seconds = readTimeout(passedOptions[TIMEOUT_OPTION]);
  const wait = Boolean(passedOptions[WAIT_OPTION]);

  const answer = await letterbox().openStory({
    storyId: namedStory,
    wait,
    port,
    timeoutSeconds: seconds,
  });
  const state = endingFor(answer, { storyId: namedStory, port, wait, seconds });

  emit({ kind: 'opened-story', state });

  // A story that is not on screen is the one failure a caller has to be able to branch on, and it
  // is not an error in the tool - the screen above already said what happened, in its own words.
  if (!storyIsOnScreen(state)) await exitAfterOutput(EXIT_BLOCK);
}

export default open;

/* ========================================================================== */

/**
 * `sherlo open --scene <id>` - the app is booted fresh on one scene and stays there. `--wait` and
 * `--timeout` mean nothing here: the answer comes once the app has booted and moved.
 */
async function openScene(sceneId: string, passedOptions: OpenOptions): Promise<void> {
  const port = readPort(passedOptions[PORT_OPTION]);

  // The scene opens on a clean device, which stays clean until the developer stops the command;
  // every ending - a throw and an interrupt included - puts it back.
  const phone = await findPhone();
  const setup = await readSetup(phone, sceneId).catch(endOnUnreadableScene);
  const restore = await cleanPhone(phone, setup).catch(endOnNotDebuggable);
  let answer: OpenSceneResult;
  try {
    const phoneNotApplied = await setPhoneUp(phone, setup);
    answer = await bootOnScene(phone, { sceneId, port });
    const state = openedSceneEnding(answer, { sceneId, port, phoneNotApplied });
    emit({ kind: 'opened-scene', state });
    if (restore && answer.kind === 'scene-opened') await holdTheCleanDevice();
  } finally {
    await restore?.();
  }

  if (answer.kind !== 'scene-opened') await exitAfterOutput(EXIT_BLOCK);
}

/**
 * Whether the page runs the project's scenes on a phone: only for a person at the keyboard, whose
 * team the service said has scenes, on a project that is no web app and has a scene. `--port` is
 * the bundler's, so it goes with this page and with no other.
 */
function showsPhoneScenes(passedOptions: OpenOptions): boolean {
  const root = getCwd();
  return (
    !passedOptions[JSON_OPTION] &&
    passedOptions[WAIT_OPTION] === undefined &&
    passedOptions[TIMEOUT_OPTION] === undefined &&
    localServer().watched() &&
    workstation().scenesFlag() === 'on' &&
    !isWebOnlyProject(root) &&
    !webAppsOn() &&
    declaresScenes(root)
  );
}

/** Whether there is a scene to list; scenes that cannot be read count, for the page says why. */
function declaresScenes(root: string): boolean {
  try {
    return listedScenes(root).length > 0;
  } catch {
    return true;
  }
}

/**
 * What the screen shows for what the letterbox answered.
 *
 * The story id comes from the run rather than the answer, because the refusal a reader needs is
 * about the id they typed - an app that does not have it cannot hand it back.
 */
function endingFor(
  answer: OpenStoryResult,
  run: { storyId: string; port: number; wait: boolean; seconds: number }
): OpenedStory {
  switch (answer.kind) {
    case 'no-bundler':
      return { kind: 'no-bundler', port: run.port };
    case 'no-app':
      return { kind: 'no-app', port: run.port };
    case 'no-such-story':
      return { kind: 'no-such-story', storyId: run.storyId, known: answer.known };
    case 'handed-over':
      if (answer.rendered === 'timed-out') {
        return { kind: 'timed-out', storyId: answer.storyId, seconds: run.seconds };
      }
      // The app painted it and said it threw doing so. That is the developer's news, not the
      // tool's failure - the story IS on screen, showing what it threw.
      if (answer.threw) {
        return { kind: 'painted-and-threw', storyId: answer.storyId, threw: answer.threw };
      }
      return { kind: 'opened', storyId: answer.storyId, waited: run.wait };
  }
}

/**
 * Whether the story reached the screen, which is the only thing this command's exit code says.
 *
 * A story that threw reached it: the developer is looking at their own error where the story
 * should have been, which is exactly what they asked to see. Exiting non-zero there would tell a
 * caller `sherlo open` failed, when what failed is the story.
 */
function storyIsOnScreen(state: OpenedStory): boolean {
  return state.kind === 'opened' || state.kind === 'painted-and-threw';
}

function readTimeout(passed: string | undefined): number {
  if (passed === undefined) return DEFAULT_TIMEOUT_SECONDS;

  const seconds = Number(passed);
  if (!Number.isFinite(seconds) || seconds <= 0) {
    throwError({
      message: `\`--${TIMEOUT_OPTION}\` takes a number of seconds, and \`${passed}\` is not one.`,
    });
  }

  return seconds;
}
