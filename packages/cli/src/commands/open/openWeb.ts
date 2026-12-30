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
import {
  emit,
  getCwd,
  type LiveScene,
  WEB_PACKAGE_INSTALL_LINE,
  type WebPackage,
} from '../../seams';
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

  // News told while the page first loads waits, so that the line saying it is open leads.
  let early: LiveSceneNews[] | undefined = [];
  const scene = await web.openLiveScene({
    cwd: getCwd(),
    sceneId,
    tell: (news) => (early ? early.push(news) : printNews(news)),
  });

  emit({
    kind: 'opened-scene',
    state:
      scene.kind === 'opened'
        ? { kind: 'opened-web-scene', sceneId, address: scene.address }
        : { kind: 'web-scene-refused', message: scene.message },
  });
  // The first drawing is what the line above reports, so it is not "drawn again".
  early.filter((news) => news.kind !== 'shown').forEach(printNews);
  early = undefined;

  const exitCode = scene.kind === 'opened' ? await holdTheWindow(scene) : EXIT_BLOCK;
  if (exitCode !== 0) await exitAfterOutput(exitCode);
}

/* ========================================================================== */

function printNews(news: LiveSceneNews): void {
  emit({ kind: 'opened-scene', state: { kind: 'web-scene-news', news } });
}

/** Wait for the window to close or the command to be stopped, and answer with the exit code. */
async function holdTheWindow(scene: Extract<LiveScene, { kind: 'opened' }>): Promise<number> {
  let stop!: (exitCode: number) => void;
  const stopped = new Promise<number>((resolve) => (stop = resolve));
  const onInterrupt = () => stop(EXIT_SIGINT);
  const onTerminate = () => stop(EXIT_SIGTERM);
  process.on('SIGINT', onInterrupt);
  process.on('SIGTERM', onTerminate);

  try {
    return await Promise.race([scene.closed.then(() => 0), stopped]);
  } finally {
    await scene.close();
    // Only now: a second Ctrl-C while the browser is closing must not cut it short.
    process.off('SIGINT', onInterrupt);
    process.off('SIGTERM', onTerminate);
  }
}
