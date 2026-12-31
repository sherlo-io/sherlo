/**
 * `sherlo capture` ON A WEB PROJECT: `--list`, `--scene` and `--all-scenes` through the project's
 * `@sherlo/web` (../../seams/webApp), kept and ended the way the native scenes are.
 */
import * as fs from 'fs';
import path from 'path';
import {
  ALL_SCENES_OPTION,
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
  stillMovingIn,
  type WebCapture,
  type WebPackage,
  type WebRecord,
} from '../../seams';
import { outcomeOf, renderWebCaptureDetails, type SceneOutcome } from '../../render';
import refuseInBrowser from '../shared/refuseInBrowser';
import { keepRecord, openCapture } from './runScene';
import type { CaptureOptions } from './captureOptions';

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

  try {
    if (sceneId) await captureOne(web, sceneId, passedOptions);
    else await captureAll(web, passedOptions);
  } finally {
    await web.closeBrowser();
  }
}

async function captureOne(web: WebPackage, sceneId: string, passedOptions: CaptureOptions) {
  const { record, kept, pngError } = await runWebScene(web, sceneId, passedOptions[PNG_OPTION]);

  if (passedOptions[JSON_OPTION]) {
    process.stdout.write(`${JSON.stringify(record, null, 2)}\n`);
  } else {
    printScene(record, passedOptions, pngError);
    if (kept) {
      emit({
        kind: 'kept-capture',
        id: sceneId,
        ...(record.kind !== 'scene' && { picture: false as const }),
      });
    }
  }

  // Said before the exit: closing the browser after it would never run.
  if (endingOf(record) !== 'scene') {
    await web.closeBrowser();
    await exitAfterOutput(EXIT_BLOCK);
  }
}

async function captureAll(web: WebPackage, passedOptions: CaptureOptions) {
  const ids = await sceneIds(web);
  const asJson = passedOptions[JSON_OPTION] === true;
  if (ids.length === 0 && !asJson) {
    emit({ kind: 'no-scenes-to-capture' });
    return;
  }
  const scenes: { sceneId: string; record: WebRecord }[] = [];
  const counts: Record<SceneOutcome, number> = {
    captured: 0,
    'never-settled': 0,
    'never-reached': 0,
    failed: 0,
  };
  for (const sceneId of ids) {
    const { record } = await runWebScene(web, sceneId);
    counts[outcomeOf(endingOf(record))] += 1;
    if (asJson) scenes.push({ sceneId, record });
    else printScene(record, passedOptions);
    // With no browser every scene ends the same way: it is said once.
    if (record.kind === 'no-browser') break;
  }
  if (asJson) {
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
  if (counts.failed + counts['never-reached'] + counts['never-settled'] > 0) {
    await web.closeBrowser();
    await exitAfterOutput(EXIT_BLOCK);
  }
}

async function sceneIds(web: WebPackage): Promise<string[]> {
  try {
    return (await web.listScenes({ cwd: getCwd() })).map((scene) => scene.id);
  } catch (error) {
    return throwError({ message: error.message });
  }
}

/** Capture one scene and keep its record, its device and its picture or the frame it ended on. */
function runWebScene(web: WebPackage, sceneId: string, pngPath?: string) {
  const keptFolder = openCapture(sceneId);
  return guardCapture(keptFolder, async () => {
    // The package writes one file: the frame a stopped scene ended on, renamed when it is a picture.
    const scratch = keptFolder ? undefined : makeScratchFolder();
    const shot = keptFolder?.endedPath ?? path.join(scratch!, 'screen.png');
    let answer: WebCapture;
    let pngError: string | undefined;
    let savedPng: string | undefined;
    try {
      answer = await web.captureScene({ cwd: getCwd(), sceneId, pngPath: shot });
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
      ...(savedPng && { png: savedPng }),
    };
    const kept = await keepRecord(keptFolder, record, async () => device);
    return { record, kept, pngError };
  });
}

/** How the scene ended, in a phone's words: one still moving never settled, picture or not. */
function endingOf(record: WebRecord): string {
  return stillMovingIn(record) ? 'never-settled' : record.kind;
}

/** The scene's line, as a run of every scene prints it, and what stands under it. */
function printScene(record: WebRecord, passedOptions: CaptureOptions, pngError?: string) {
  emit({
    kind: 'scene-run-line',
    line: {
      sceneId: record.sceneId,
      ending: endingOf(record),
      changing: stillMovingIn(record),
      web: true,
      refused: 0,
    },
  });
  const details = renderWebCaptureDetails({
    message: record.message,
    words: passedOptions[TREE_OPTION] ? record.words : undefined,
    pageErrors: record.pageErrors,
    warnings: record.warnings,
    png: record.png,
    pngError,
  });
  process.stdout.write(details.map((line) => `${line}\n`).join(''));
}
