/**
 * `sherlo capture` ON A WEB PROJECT: `--list`, `--scene` and `--all-scenes` through the project's
 * `@sherlo/web` (../../seams/webApp), kept and ended the way the native scenes are. Every scene is
 * drawn on each web device of the config, as a cloud run draws it, each kept as its own capture.
 */
import * as fs from 'fs';
import path from 'path';
import {
  ALL_SCENES_OPTION,
  AREA_OPTION,
  DISCOVER_OPTION,
  JSON_OPTION,
  LIST_OPTION,
  LOGS_OPTION,
  PNG_OPTION,
  PORT_OPTION,
  SCENE_OPTION,
  TREE_OPTION,
} from '../../constants';
import { EXIT_BLOCK, exitAfterOutput, throwError } from '../../helpers';
import {
  getCwd,
  emit,
  CAPTURES_FOLDER,
  guardCapture,
  makeScratchFolder,
  ownLookOf,
  readHoldingSegments,
  stillMovingIn,
  WEB_DEVICE_TARGETS,
  WEB_PACKAGE_INSTALL_LINE,
  type WebCapture,
  type WebDevice,
  type WebLook,
  type WebPackage,
  type WebRecord,
  type WebTarget,
} from '../../seams';
import { outcomeOf, renderWebCaptureDetails, type SceneOutcome } from '../../render';
import readWebDevices from '../shared/getValidatedCommandParams/readWebDevices';
import refuseInBrowser from '../shared/refuseInBrowser';
import { keepRecord, openCapture } from './runScene';
import type { CaptureOptions } from './captureOptions';

/** From the best ending to the worst: a scene counts as the worst of its drawings. */
const FROM_BEST: SceneOutcome[] = ['captured', 'never-settled', 'never-reached', 'failed'];

/** One picture to make of a scene: its screen, and what of its look is not the default one. */
type Drawing = { target: WebTarget; look: WebLook };

type SceneRun = { record: WebRecord; kept: boolean; pngError?: string };

export async function captureWeb(web: WebPackage, passedOptions: CaptureOptions): Promise<void> {
  if (passedOptions[DISCOVER_OPTION]) {
    throwError({ message: `\`--${DISCOVER_OPTION}\` is not available for a web scene.` });
  }
  refuseInBrowser({
    [`\`--${LOGS_OPTION}\``]: passedOptions[LOGS_OPTION],
    [`\`--${PORT_OPTION}\``]: passedOptions[PORT_OPTION],
  });

  if (passedOptions[LIST_OPTION]) {
    const ids = await sceneIds(web);
    process.stdout.write(
      passedOptions[JSON_OPTION]
        ? `${JSON.stringify(ids, null, 2)}\n`
        : ids.map((id) => `${id}\n`).join('')
    );
    return;
  }

  const sceneId = passedOptions[SCENE_OPTION];
  if (!sceneId && !passedOptions[ALL_SCENES_OPTION]) {
    throwError({
      message:
        `\`npx sherlo capture\` needs the scene to capture: \`--${SCENE_OPTION} <id>\`.\n` +
        '\n' +
        `  \`npx sherlo capture --${LIST_OPTION}\` lists them.`,
    });
  }

  const drawings = await drawingsOfTheConfig(passedOptions);
  try {
    if (sceneId) await captureOne(web, sceneId, drawings, passedOptions);
    else await captureAll(web, drawings, passedOptions);
  } finally {
    await web.closeBrowser();
  }
}

/** One for each web device of the config. `--json` prints JSON alone, so there nothing is said. */
async function drawingsOfTheConfig(passedOptions: CaptureOptions): Promise<Drawing[]> {
  const { result: devices, release } = await readHoldingSegments(async () => readWebDevices());
  if (!passedOptions[JSON_OPTION]) release();
  return devices.map((device) => ({
    target: WEB_DEVICE_TARGETS[device.id],
    look: ownLookOf(device),
  }));
}

async function captureOne(
  web: WebPackage,
  sceneId: string,
  drawings: Drawing[],
  passedOptions: CaptureOptions
) {
  const runs = await runEveryDrawing(web, sceneId, drawings, passedOptions);

  if (passedOptions[JSON_OPTION]) {
    printJson(runs);
  } else if (runs.some(({ kept }) => kept)) {
    emit({
      kind: 'kept-capture',
      id: sceneId,
      ...(runs.every(({ record }) => record.kind !== 'scene') && { picture: false as const }),
    });
  }

  // Said before the exit: closing the browser after it would never run.
  if (outcomeOfScene(runs) !== 'captured' || runs.some(lacksAskedOutput)) {
    await web.closeBrowser();
    await exitAfterOutput(EXIT_BLOCK);
  }
}

async function captureAll(web: WebPackage, drawings: Drawing[], passedOptions: CaptureOptions) {
  const ids = await sceneIds(web);
  const asJson = passedOptions[JSON_OPTION] === true;
  if (ids.length === 0 && !asJson) {
    emit({ kind: 'no-scenes-to-capture' });
    return;
  }
  const all: SceneRun[] = [];
  const counts: Record<SceneOutcome, number> = {
    captured: 0,
    'never-settled': 0,
    'never-reached': 0,
    failed: 0,
  };
  for (const sceneId of ids) {
    const runs = await runEveryDrawing(web, sceneId, drawings, {
      ...passedOptions,
      [PNG_OPTION]: undefined,
    });
    all.push(...runs);
    counts[outcomeOfScene(runs)] += 1;
    // With no browser every scene ends the same way: it is said once.
    if (runs.some(({ record }) => record.kind === 'no-browser')) break;
  }
  if (asJson) {
    printJson(all);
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
  const notCaptured = counts.failed + counts['never-reached'] + counts['never-settled'];
  if (notCaptured > 0 || all.some(lacksAskedOutput)) {
    await web.closeBrowser();
    await exitAfterOutput(EXIT_BLOCK);
  }
}

/** A `--png` picture or a text tree that was asked for and did not come. */
function lacksAskedOutput({ record, pngError }: SceneRun): boolean {
  return pngError !== undefined || record.textTreeProblem !== undefined;
}

/** One entry for each drawing of a scene. Its whole file is kept with the capture, too long to print. */
function printJson(runs: SceneRun[]): void {
  const scenes = runs.map(({ record: { fileText, ...record }, pngError }) => ({
    sceneId: record.sceneId,
    record,
    ...(pngError && { pngError }),
  }));
  process.stdout.write(`${JSON.stringify({ scenes }, null, 2)}\n`);
}

function outcomeOfScene(runs: SceneRun[]): SceneOutcome {
  const ranks = runs.map(({ record }) => FROM_BEST.indexOf(outcomeOf(endingOf(record))));
  return FROM_BEST[Math.max(...ranks)];
}

/** Make the scene's drawings one after the other, and print each as it ends. */
async function runEveryDrawing(
  web: WebPackage,
  sceneId: string,
  drawings: Drawing[],
  passedOptions: CaptureOptions
): Promise<SceneRun[]> {
  const runs: SceneRun[] = [];
  for (const drawing of drawings) {
    const png = passedOptions[PNG_OPTION];
    const area = passedOptions[AREA_OPTION];
    const asksTree = passedOptions[TREE_OPTION] || area !== undefined;
    const run = await runWebScene(web, sceneId, drawing, {
      pngPath: png && pngPathOf(png, drawing),
      textTree: asksTree ? { area } : undefined,
    });
    runs.push(run);
    // What stops a scene before anything is drawn is the same for all: it is said once.
    const isSaidOnce = run.record.kind === 'no-such-scene' || run.record.kind === 'no-browser';
    if (!passedOptions[JSON_OPTION]) {
      printScene(run.record, { isSaidOnce, pngError: run.pngError });
    }
    if (isSaidOnce) break;
  }
  return runs;
}

/**
 * `--png out.png` is the desktop picture in the default look; the others go beside it, each under
 * what it differs in: `out.mobile.png`, `out.dark.png`, `out.mobile.dark.pl_PL.png`.
 */
function pngPathOf(png: string, { target, look }: Drawing): string {
  const parts = [...(target === 'desktop' ? [] : [target]), ...Object.values(look)];
  if (parts.length === 0) return png;
  const { dir, ext, name } = path.parse(png);
  return path.join(dir, `${[name, ...parts].join('.')}${ext}`);
}

async function sceneIds(web: WebPackage): Promise<string[]> {
  try {
    return (await web.listScenes({ cwd: getCwd() })).map((scene) => scene.id);
  } catch (error) {
    return throwError({ message: error.message });
  }
}

/** Make one drawing of a scene; keep its record, its device and its picture or last frame. */
function runWebScene(
  web: WebPackage,
  sceneId: string,
  { target, look }: Drawing,
  { pngPath, textTree }: { pngPath?: string; textTree?: { area?: string } }
): Promise<SceneRun> {
  const keptFolder = openCapture(sceneId, [target, ...Object.values(look)].join('_'));
  return guardCapture(keptFolder, async () => {
    // The package writes one file: the frame a stopped scene ended on, renamed when it is a picture.
    const scratch = keptFolder ? undefined : makeScratchFolder();
    const shot = keptFolder?.endedPath ?? path.join(scratch!, 'screen.png');
    let answer: WebCapture;
    let pngError: string | undefined;
    let savedPng: string | undefined;
    try {
      answer = await web.captureScene({
        cwd: getCwd(),
        sceneId,
        pngPath: shot,
        target,
        ...look,
        textTree,
      });
      refuseAnotherLook(look, answer.device);
      if (answer.kind === 'scene') {
        if (pngPath) {
          try {
            fs.copyFileSync(shot, pngPath);
            savedPng = pngPath;
          } catch (error) {
            pngError = error.message;
          }
        }
        for (const ending of ['.png', '.inspector.json']) {
          const written = shot.replace(/\.png$/, ending);
          if (keptFolder && fs.existsSync(written)) {
            fs.renameSync(written, keptFolder.screenPath.replace(/\.png$/, ending));
          }
        }
      }
    } finally {
      if (scratch) fs.rmSync(scratch, { recursive: true, force: true });
    }

    const { device, ...answered } = answer;
    const record: WebRecord = {
      ...answered,
      web: true,
      sceneId,
      target,
      ...look,
      ...(savedPng && { png: savedPng }),
    };
    const kept = await keepRecord(keptFolder, record, async () => device);
    return { record, kept, pngError };
  });
}

/** An older `@sherlo/web` draws the default look, whichever it is asked for. */
function refuseAnotherLook(asked: WebLook, drawnOn: WebDevice | undefined): void {
  if (!drawnOn || (drawnOn.theme === asked.theme && drawnOn.locale === asked.locale)) return;

  throwError({
    message:
      'This project has a `@sherlo/web` too old to draw a scene in another theme or locale. ' +
      'Update it:\n' +
      `  \`${WEB_PACKAGE_INSTALL_LINE}\``,
  });
}

/** How the scene ended, in a phone's words: one still moving never settled, picture or not. */
function endingOf(record: WebRecord): string {
  return stillMovingIn(record) ? 'never-settled' : record.kind;
}

/** The scene's line, as a run of every scene prints it, and what stands under it. */
function printScene(
  record: WebRecord,
  { isSaidOnce, pngError }: { isSaidOnce: boolean; pngError?: string }
) {
  emit({
    kind: 'scene-run-line',
    line: {
      sceneId: record.sceneId,
      ...(!isSaidOnce && { drawing: [record.target!, ...Object.values(ownLookOf(record))] }),
      ending: endingOf(record),
      changing: stillMovingIn(record),
      web: true,
      refused: 0,
    },
  });
  const details = renderWebCaptureDetails({
    message: record.message,
    textTree: record.textTree,
    textTreeProblem: record.textTreeProblem,
    pageErrors: record.pageErrors,
    warnings: record.warnings,
    png: record.png,
    pngError,
  });
  process.stdout.write(details.map((line) => `${line}\n`).join(''));
}
