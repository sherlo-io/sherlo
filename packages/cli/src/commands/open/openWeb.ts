/**
 * `sherlo open --scene <id>` ON A WEB PROJECT: the project's `@sherlo/web` (../../seams/webApp)
 * opens the scene in a browser window, and the command holds until that window closes or it is
 * stopped.
 */
import {
  LIST_OPTION,
  PORT_OPTION,
  SCENE_OPTION,
  STORY_OPTION,
  TIMEOUT_OPTION,
  WAIT_OPTION,
} from '../../constants';
import { EXIT_BLOCK, EXIT_SIGINT, EXIT_SIGTERM, exitAfterOutput, throwError } from '../../helpers';
import { emit, getCwd, WEB_PACKAGE_INSTALL_LINE, type WebPackage } from '../../seams';
import type { LiveSceneNews } from '../../render';
import refuseInBrowser from '../shared/refuseInBrowser';
import type { OpenOptions } from './openOptions';

export async function openWeb(web: WebPackage, passedOptions: OpenOptions): Promise<void> {
  refuseInBrowser({
    [`\`--${WAIT_OPTION}\``]: passedOptions[WAIT_OPTION],
    [`\`--${PORT_OPTION}\``]: passedOptions[PORT_OPTION],
    [`\`--${TIMEOUT_OPTION}\``]: passedOptions[TIMEOUT_OPTION],
  });

  const sceneId = passedOptions[SCENE_OPTION];
  if (!sceneId) {
    return throwError({
      message:
        `A web project has no stories to open with \`--${STORY_OPTION}\`: ` +
        `name a scene with \`--${SCENE_OPTION} <id>\`.\n` +
        '\n' +
        `  \`npx sherlo capture --${LIST_OPTION}\` lists them.`,
    });
  }

  if (!web.openLiveScene) {
    throwError({
      message:
        'This project has a `@sherlo/web` too old to open a scene. Update it:\n' +
        `  \`${WEB_PACKAGE_INSTALL_LINE}\``,
    });
  }

  // Heard from before the browser starts: stopped while it opens, the command closes it all the same.
  const stopping = new AbortController();
  let stopCode: number | undefined;
  const stopWith = (exitCode: number) => () => {
    stopCode ??= exitCode;
    stopping.abort();
  };
  const onInterrupt = stopWith(EXIT_SIGINT);
  const onTerminate = stopWith(EXIT_SIGTERM);
  process.on('SIGINT', onInterrupt);
  process.on('SIGTERM', onTerminate);

  let exitCode: number;
  try {
    exitCode = await holdTheScene(web.openLiveScene, sceneId, stopping.signal);
  } finally {
    // Only now: a second Ctrl-C while the browser is closing must not cut it short.
    process.off('SIGINT', onInterrupt);
    process.off('SIGTERM', onTerminate);
  }
  exitCode = stopCode ?? exitCode;
  if (exitCode !== 0) await exitAfterOutput(exitCode);
}

/* ========================================================================== */

/** Open the scene, print its news until the window closes or `signal` is aborted, then close it. */
async function holdTheScene(
  openLiveScene: NonNullable<WebPackage['openLiveScene']>,
  sceneId: string,
  signal: AbortSignal
): Promise<number> {
  // News told while the page first loads waits, so that the line saying it is open leads.
  let early: LiveSceneNews[] | undefined = [];
  const scene = await openLiveScene({
    cwd: getCwd(),
    sceneId,
    tell: (news) => (early ? early.push(news) : printNews(news)),
    signal,
  });

  if (!signal.aborted) {
    // The first drawing is what the line saying it is open reports, so it is not "drawn again".
    const warnings = early.flatMap((news) => (news.kind === 'shown' ? news.warnings : []));
    emit({
      kind: 'opened-scene',
      state:
        scene.kind === 'opened'
          ? { kind: 'opened-web-scene', sceneId, address: scene.address, warnings }
          : { kind: 'web-scene-refused', message: scene.message },
    });
    early.filter((news) => news.kind !== 'shown').forEach(printNews);
    early = undefined;
  }

  if (scene.kind !== 'opened') return EXIT_BLOCK;
  const stopped = new Promise<void>((resolve) => {
    if (signal.aborted) resolve();
    signal.addEventListener('abort', () => resolve(), { once: true });
  });
  await Promise.race([scene.closed, stopped]);
  await scene.close();
  return 0;
}

function printNews(news: LiveSceneNews): void {
  emit({ kind: 'opened-scene', state: { kind: 'web-scene-news', news } });
}
