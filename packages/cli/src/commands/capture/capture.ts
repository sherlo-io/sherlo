/**
 * `sherlo capture --story <id>` - put one story through the same steps a test run does, on the
 * developer's own running app, and print what the run would have recorded.
 *
 * The road is ../../seams/captureSocket: a socket at the bundler's address, relayed between this
 * command and the SDK inside the running app. Nothing here talks to Sherlo's backend, reads the
 * project folder or needs a token.
 *
 * EVERY ENDING IS A NAMED ONE, because an agent is a first-class caller. The exit code says the one
 * thing a caller branches on: whether a record came back. A story that threw, or never settled,
 * still came back with a record - that is the developer's news, not the tool's failure.
 */
import {
  ALL_SCENES_OPTION,
  AREA_OPTION,
  areaOnPhoneRefusal,
  areaWithoutSceneRefusal,
  JSON_OPTION,
  LIST_OPTION,
  LOGS_OPTION,
  DISCOVER_OPTION,
  PNG_OPTION,
  PORT_OPTION,
  SCENE_OPTION,
  STORY_OPTION,
  TREE_OPTION,
  allScenesRefusal,
  discoverRefusal,
  listRefusal,
  pngWithoutSceneRefusal,
  sceneWithStoryRefusal,
} from '../../constants';
import { throwError, EXIT_BLOCK, exitAfterOutput, readPort } from '../../helpers';
import {
  checkSceneStructure,
  getCwd,
  sceneIdsOfApp,
  emit,
  STABILIZATION_SETTINGS,
  captureSocket,
  deviceState,
  isTarget,
  isWebOnlyProject,
  CAPTURES_FOLDER,
  guardCapture,
  pictureKeptFor,
  sceneCameUp,
  webPackageOf,
  refuseWebAppOffTheBrowserRoad,
  type CaptureResult,
  type SceneCaptureResult,
} from '../../seams';
import { captureWeb } from './captureWeb';
import { keepTheCapture, openCapture, runScene, savePicture } from './runScene';
import {
  type PortTheAppAsks,
  type NoAppEnding,
  type CapturedStory,
  pngPictureWritten,
  type CapturedScene,
  lineAfterScene,
  sceneCauseOf,
  type CauseStreak,
  outcomeOf,
  type SceneOutcome,
} from '../../render';
import type { CaptureOptions } from './captureOptions';

async function capture(passedOptions: CaptureOptions): Promise<void> {
  const storyId = passedOptions[STORY_OPTION];
  const sceneId = passedOptions[SCENE_OPTION];

  refuseClashingOptions(passedOptions);

  // A story is no scene: `--story` alone leaves the project folder unread.
  if (!storyId) {
    const isForPrograms = Boolean(passedOptions[JSON_OPTION] || passedOptions[LIST_OPTION]);
    checkSceneStructure(getCwd(), { printNotes: !isForPrograms });
  }

  // A web project lists and captures its scenes in a browser, and is asked for one (./captureWeb).
  if (
    sceneId ||
    passedOptions[LIST_OPTION] ||
    passedOptions[ALL_SCENES_OPTION] ||
    !storyId ||
    isWebOnlyProject(getCwd())
  ) {
    const web = await webPackageOf(getCwd());
    if (web) return captureWeb(web, passedOptions);
    refuseWebAppOffTheBrowserRoad(getCwd());
  }
  if (passedOptions[AREA_OPTION] !== undefined) throwError({ message: areaOnPhoneRefusal() });

  if (passedOptions[LIST_OPTION]) return listStories(passedOptions);
  if (passedOptions[ALL_SCENES_OPTION]) return captureEveryScene(passedOptions);
  if (sceneId) return captureScene(sceneId, passedOptions);

  if (!storyId) {
    throwError({
      message:
        `\`npx sherlo capture\` needs the story to capture: \`--${STORY_OPTION} <id>\`.\n` +
        '\n' +
        '  A story id is what Storybook calls it, e.g. `foundation-typography--scales`.',
    });
  }

  const port = readPort(passedOptions[PORT_OPTION]);

  const keptFolder = openCapture(storyId);
  const { answer, kept } = await guardCapture(keptFolder, async () => {
    const target = keptFolder ? await deviceState().sceneTarget() : undefined;
    const answer = await captureSocket().captureStory({
      storyId,
      port,
      settings: STABILIZATION_SETTINGS,
    });
    if (keptFolder && target && isTarget(target) && answer.kind === 'captured') {
      await savePicture(target.device, keptFolder.screenPath);
    }
    return { answer, kept: await keepTheCapture(keptFolder, answer, target) };
  });

  if (passedOptions[JSON_OPTION]) {
    // The record already carries the app's own log lines (see ../../seams/captureSocket) - `--json`
    // is a program's own door, so it gets them whether or not `--logs` was also passed.
    process.stdout.write(`${JSON.stringify(answer, null, 2)}\n`);
  } else {
    const state = endingFor(answer, { storyId, port });
    emit({ kind: 'captured-story', state, showTree: passedOptions[TREE_OPTION] });

    // The one door that puts the app's own log on a terminal: opt-in, and never woven into the
    // fixed screen above (see ../../render/capturedLog). 'no-bundler' / 'no-app' / 'no-such-story'
    // never reached an app, so there is no log to have asked for.
    if (passedOptions[LOGS_OPTION] && (answer.kind === 'captured' || answer.kind === 'crashed')) {
      emit({ kind: 'captured-log', logs: answer.logs ?? [] });
    }
    if (kept) {
      emit({
        kind: 'kept-capture',
        id: storyId,
        ...(answer.kind !== 'captured' && { picture: false as const }),
      });
    }
  }

  if (answer.kind !== 'captured') await exitAfterOutput(EXIT_BLOCK);
}

export default capture;

/* ========================================================================== */

/** End the command on options that do not go together. */
function refuseClashingOptions(passedOptions: CaptureOptions): void {
  const storyId = passedOptions[STORY_OPTION];
  const sceneId = passedOptions[SCENE_OPTION];

  if (passedOptions[AREA_OPTION] !== undefined && !sceneId) {
    throwError({ message: areaWithoutSceneRefusal() });
  }
  if (passedOptions[LIST_OPTION]) {
    if (sceneId || storyId || passedOptions[ALL_SCENES_OPTION]) {
      throwError({ message: listRefusal() });
    }
    return;
  }
  if (passedOptions[ALL_SCENES_OPTION]) {
    if (sceneId || storyId || passedOptions[PNG_OPTION] || passedOptions[DISCOVER_OPTION]) {
      throwError({ message: allScenesRefusal() });
    }
    return;
  }
  if (sceneId && storyId) {
    throwError({ message: sceneWithStoryRefusal('capture') });
  }
  if (passedOptions[PNG_OPTION] && !sceneId) {
    throwError({ message: pngWithoutSceneRefusal() });
  }
  if (passedOptions[DISCOVER_OPTION] && (!sceneId || passedOptions[PNG_OPTION])) {
    throwError({ message: discoverRefusal() });
  }
}

/* ========================================================================== */

/**
 * `sherlo capture --list` - the story ids of the running app, one per line (`--json`: an array).
 * Nothing is restarted and no picture is taken. With no bundler, or no app, it ends as a capture does.
 */
async function listStories(passedOptions: CaptureOptions): Promise<void> {
  const port = readPort(passedOptions[PORT_OPTION]);
  const answer = await captureSocket().listStories({ port });

  if (answer.kind === 'listed') {
    process.stdout.write(
      passedOptions[JSON_OPTION]
        ? `${JSON.stringify(answer.ids, null, 2)}\n`
        : answer.ids.map((id) => `${id}\n`).join('')
    );
    return;
  }

  if (passedOptions[JSON_OPTION]) {
    process.stdout.write(`${JSON.stringify(answer, null, 2)}\n`);
  } else {
    emit({ kind: 'captured-story', state: endingFor(answer, { storyId: '', port }) });
  }
  await exitAfterOutput(EXIT_BLOCK);
}

/* ========================================================================== */

/**
 * `sherlo capture --scene <id>` - the app is booted fresh on one scene and read the way a test run
 * reads it. Any ending but the record is a refusal and leaves the process with EXIT_BLOCK.
 */
async function captureScene(sceneId: string, passedOptions: CaptureOptions): Promise<void> {
  const { answer, record, picture, port, discover, kept } = await runScene(sceneId, passedOptions);

  if (passedOptions[JSON_OPTION]) {
    process.stdout.write(`${JSON.stringify(record, null, 2)}\n`);
  } else {
    const state = capturedSceneEnding(answer, port, discover);
    emit({ kind: 'captured-scene', state, picture, showTree: passedOptions[TREE_OPTION] });
    if (passedOptions[LOGS_OPTION] && answer.kind !== 'no-bundler' && answer.kind !== 'no-app') {
      emit({ kind: 'captured-log', logs: answer.logs ?? [] });
    }
    if (kept) {
      // The same condition runScene keeps a picture by: only a scene that came up and threw nothing.
      // A scene whose --png picture was written still says where it is kept: the screen already says "Picture saved".
      const pictureSaved =
        pictureKeptFor(getCwd(), sceneId, answer).saves || pngPictureWritten(state, picture);
      emit({
        kind: 'kept-capture',
        id: sceneId,
        ...(!pictureSaved && { picture: false as const }),
      });
    }
  }

  if (sceneFailed(answer, discover)) await exitAfterOutput(EXIT_BLOCK);
}

/**
 * `sherlo capture --all-scenes` - every scene the app declares, one after another, each kept the
 * same way. The scenes are read where `--scene` finds one. Each prints one line as it finishes
 * (../../render/capturedAllScenes); a scene failing for the cause the one before it did warns
 * once and the run carries on, and a closing summary counts the endings and says where the
 * captures are.
 */
async function captureEveryScene(passedOptions: CaptureOptions): Promise<void> {
  const sceneIds = sceneIdsOfApp(getCwd());
  const asJson = passedOptions[JSON_OPTION] === true;
  if (sceneIds.length === 0 && !asJson) {
    emit({ kind: 'no-scenes-to-capture' });
    return;
  }
  let failed = false;
  let streak: CauseStreak = { count: 0, warned: false };
  const scenes: { sceneId: string; record: unknown }[] = [];
  const counts: Record<SceneOutcome, number> = {
    captured: 0,
    'never-settled': 0,
    'never-reached': 0,
    failed: 0,
  };
  for (const [index, sceneId] of sceneIds.entries()) {
    const { answer, record, discover } = await runScene(sceneId, passedOptions);
    failed = failed || sceneFailed(answer, discover);
    counts[outcomeOf(answer.kind)] += 1;
    const remaining = sceneIds.length - index - 1;
    const after = lineAfterScene(sceneId, answer, sceneCauseOf(answer), remaining, streak);
    streak = after.streak;
    if (asJson) scenes.push({ sceneId, record });
    else emit({ kind: 'scene-run-line', line: after.line });
    // Code that does not build fails every scene the same way: it is said once, before the rest run.
    if (answer.kind === 'bundle-does-not-build' && !asJson) {
      emit({
        kind: 'captured-scene',
        state: capturedSceneEnding(answer, readPort(passedOptions[PORT_OPTION])),
      });
      break;
    }
  }
  if (asJson) {
    // One document for the whole run; each scene's record is what `--scene <id> --json` prints.
    process.stdout.write(`${JSON.stringify({ scenes }, null, 2)}\n`);
  } else {
    emit({
      kind: 'all-scenes-summary',
      summary: {
        folder: CAPTURES_FOLDER,
        captured: counts.captured,
        neverSettled: counts['never-settled'],
        neverReached: counts['never-reached'],
        failed: counts.failed,
      },
    });
  }
  if (failed) await exitAfterOutput(EXIT_BLOCK);
}

/** Whether a scene ending leaves the command with the block code; a discover capture's list is not a failure. */
function sceneFailed(answer: SceneCaptureResult, discover: boolean): boolean {
  // A discover capture holds requests, so the scene often never gets ready: that is its list, not a failure.
  return answer.kind !== 'scene' && !(discover && answer.kind === 'never-reached');
}

/**
 * What the screen shows for a capture that found no app. An app refused for its code, old or with no
 * launch code, is told what to do about it: the screen shows that detail under `why: 'old-code'`.
 * The other causes have no words of their own here. The port the app asks rides along whatever the
 * cause, and the screen puts it first.
 */
function noAppEnding(
  answer: { why?: string; detail?: string; appAsks?: PortTheAppAsks },
  port: number
): NoAppEnding {
  const refusedForItsCode = answer.why === 'old-code' || answer.why === 'no-launch-code';
  const asks = answer.appAsks && { appAsks: answer.appAsks };
  return refusedForItsCode && answer.detail !== undefined
    ? { kind: 'no-app', port, why: 'old-code', detail: answer.detail, ...asks }
    : { kind: 'no-app', port, ...asks };
}

/** What the screen shows for what the app answered about a scene: the bundler's refusals carry the port. */
function capturedSceneEnding(
  answer: SceneCaptureResult,
  port: number,
  discover = false
): CapturedScene {
  if (answer.kind === 'no-bundler') return { kind: answer.kind, port };
  if (answer.kind === 'no-app') return noAppEnding(answer, port);
  // The screen has no ending of its own for a scene that kept its picture and had a request refused:
  // it shows the scene, with the refused requests it lists.
  const shown = sceneCameUp(answer) ? { ...answer, kind: 'scene' as const } : answer;
  return discover ? { ...shown, discover: true } : shown;
}

/** What the screen shows for what the app answered. */
function endingFor(answer: CaptureResult, run: { storyId: string; port: number }): CapturedStory {
  switch (answer.kind) {
    case 'no-bundler':
      return { kind: 'no-bundler', port: run.port };
    case 'no-app':
      return noAppEnding(answer, run.port);
    case 'no-such-story':
      return {
        kind: 'no-such-story',
        storyId: run.storyId,
        known: answer.known,
        ...(answer.brokenFiles && { brokenFiles: answer.brokenFiles }),
      };
    case 'crashed':
      return {
        kind: 'crashed',
        storyId: answer.storyId,
        ...(answer.error && { error: answer.error }),
      };
    case 'captured':
      if (answer.threw) {
        return {
          kind: 'captured-and-threw',
          storyId: answer.storyId,
          threw: answer.threw,
          tree: answer.tree,
        };
      }
      if (answer.settled === 'timed-out') {
        return {
          kind: 'never-settled',
          storyId: answer.storyId,
          seconds: STABILIZATION_SETTINGS.timeoutMs / 1000,
          ...(answer.changing && { changing: answer.changing }),
          ...(answer.unanswered && { unanswered: answer.unanswered }),
          tree: answer.tree,
        };
      }
      return {
        kind: 'captured',
        storyId: answer.storyId,
        settledMs: answer.settled.ms,
        frames: answer.settled.frames,
        ...(answer.parts !== undefined && { parts: answer.parts }),
        ...(answer.hasNetworkImage !== undefined && { hasNetworkImage: answer.hasNetworkImage }),
        ...(answer.stillReal && { stillReal: answer.stillReal }),
        ...(answer.unanswered && { unanswered: answer.unanswered }),
        tree: answer.tree,
      };
  }
}
