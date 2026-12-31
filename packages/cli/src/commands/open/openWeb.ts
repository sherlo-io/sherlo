/**
 * `sherlo open` ON A WEB PROJECT: a review page in the person's own browser shows the project's
 * scenes and runs one of them live, held open by the project's `@sherlo/web` (../../seams/webApp).
 * The command serves that page until it is stopped.
 */
import { randomBytes } from 'crypto';
import path from 'path';
import {
  LIST_OPTION,
  PORT_OPTION,
  SCENE_OPTION,
  STORY_OPTION,
  TIMEOUT_OPTION,
  WAIT_OPTION,
} from '../../constants';
import {
  EXIT_BLOCK,
  EXIT_SIGINT,
  EXIT_SIGTERM,
  exitAfterOutput,
  readProjectJson,
  throwError,
} from '../../helpers';
import {
  browser,
  CAPTURES_FOLDER,
  emit,
  getCwd,
  localServer,
  WEB_PACKAGE_INSTALL_LINE,
  type StreamMessage,
  type StreamScene,
  type WebPackage,
} from '../../seams';
import {
  renderReportBrowserNotOpened,
  renderReportPageMissing,
  type WebSceneNews,
} from '../../render';
import refuseInBrowser from '../shared/refuseInBrowser';
import type { OpenOptions } from './openOptions';
import { pagePath, reportOf } from './openPage';

export async function openWeb(web: WebPackage, passedOptions: OpenOptions): Promise<void> {
  refuseInBrowser({
    [`\`--${WAIT_OPTION}\``]: passedOptions[WAIT_OPTION],
    [`\`--${PORT_OPTION}\``]: passedOptions[PORT_OPTION],
    [`\`--${TIMEOUT_OPTION}\``]: passedOptions[TIMEOUT_OPTION],
  });

  if (passedOptions[STORY_OPTION]) {
    throwError({
      message:
        `A web project has no stories to open with \`--${STORY_OPTION}\`: ` +
        `name a scene with \`--${SCENE_OPTION} <id>\`.\n` +
        '\n' +
        `  \`npx sherlo capture --${LIST_OPTION}\` lists them.`,
    });
  }

  if (!web.openSceneStream) {
    throwError({
      message:
        'This project has a `@sherlo/web` too old to open a scene. Update it:\n' +
        `  \`${WEB_PACKAGE_INSTALL_LINE}\``,
    });
  }

  const pageFolder = localServer().pageFolder();
  if (!pageFolder) throwError({ message: renderReportPageMissing() });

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
    exitCode = await serveTheScenes({
      openSceneStream: web.openSceneStream,
      sceneId: passedOptions[SCENE_OPTION],
      pageFolder,
      signal: stopping.signal,
    });
  } finally {
    // Only now: a second Ctrl-C while the browser is closing must not cut it short.
    process.off('SIGINT', onInterrupt);
    process.off('SIGTERM', onTerminate);
  }
  exitCode = stopCode ?? exitCode;
  if (exitCode !== 0) await exitAfterOutput(exitCode);
}

/* ========================================================================== */

/** How long a run nobody watches waits for its page to open. */
const FIRST_VISIT_MS = 60_000;

/** How long it waits for a page that left to come back: a reload does so within moments. */
const NEXT_VISIT_MS = 10_000;

/** Serve the page and print the scenes' news until the command is stopped, then close everything. */
async function serveTheScenes({
  openSceneStream,
  sceneId,
  pageFolder,
  signal,
}: {
  openSceneStream: NonNullable<WebPackage['openSceneStream']>;
  sceneId: string | undefined;
  pageFolder: string;
  signal: AbortSignal;
}): Promise<number> {
  const root = getCwd();
  const printNews = newsPrinter();
  // News told while the scene first opens waits, so that the line saying it is open leads.
  let early: StreamMessage[] | undefined = [];
  let toPage: ((message: object) => void) | undefined;
  // What a page is told again as it connects is no news here.
  let isJoining = false;

  const scenes = await openSceneStream({
    cwd: root,
    sceneId,
    signal,
    tell: (message) => {
      toPage?.(message.type === 'scenes' ? withPictures(root, message.list) : message);
      if (isJoining) return;
      if (early) early.push(message);
      else printNews(message);
    },
  });
  if (scenes.kind !== 'opened') {
    if (!signal.aborted) {
      emit({ kind: 'opened-scene', state: { kind: 'web-scene-refused', message: scenes.message } });
    }
    return EXIT_BLOCK;
  }

  try {
    if (signal.aborted) return 0;

    const token = randomBytes(16).toString('hex');
    const visit = pageVisit();
    const server = await localServer().serve({
      pageFolder,
      capturesFolder: path.join(root, CAPTURES_FOLDER),
      report: () => reportOf(root, true, pagePath),
      live: {
        token,
        joined: (send) => {
          visit.joined();
          toPage = send;
          isJoining = true;
          scenes.join();
          isJoining = false;
        },
        heard: (message) => scenes.receive(message),
        left: () => {
          toPage = undefined;
          visit.left();
        },
      },
    });

    const address = `${server.address}/#token=${token}`;
    emit({ kind: 'opened-scene', state: { kind: 'opened-web-page', address, sceneId } });
    early.forEach(printNews);
    early = undefined;
    if (!(await browser().open(address))) {
      process.stdout.write(`${renderReportBrowserNotOpened().join('\n')}\n`);
    }

    const aborted = new Promise<void>((resolve) => {
      if (signal.aborted) resolve();
      signal.addEventListener('abort', () => resolve(), { once: true });
    });
    const endings = [server.stopped, aborted];
    // Nobody can press Ctrl+C in an agent's shell, and a run that never ends holds that shell.
    if (!localServer().watched()) endings.push(visit.over);
    await Promise.race(endings);
    server.stop();
    return 0;
  } finally {
    await scenes.close();
  }
}

/** `over` settles when the page never opened, or was closed and not opened again. */
function pageVisit(): { over: Promise<void>; joined(): void; left(): void } {
  let end = () => {};
  const over = new Promise<void>((settled) => {
    end = settled;
  });
  // Unref'd, so the wait never holds open a process that has stopped serving.
  const endIn = (ms: number) => setTimeout(() => end(), ms).unref();
  let ending = endIn(FIRST_VISIT_MS);

  return {
    over,
    joined: () => clearTimeout(ending),
    left: () => {
      ending = endIn(NEXT_VISIT_MS);
    },
  };
}

/** The list as the page shows it: under the project's name, each scene with its kept picture. */
function withPictures(root: string, list: StreamScene[]) {
  const kept = reportOf(root, false, pagePath).captures;
  return {
    type: 'scenes',
    project: readProjectJson(root, 'package.json')?.name ?? path.basename(root),
    list: list.map((scene) => {
      const pictures = kept.flatMap(({ id, device, picture }) =>
        id === scene.id && 'browser' in device && picture
          ? [
              {
                target: device.screenWidth < device.screenHeight ? 'mobile' : 'desktop',
                url: picture,
              },
            ]
          : []
      );
      return pictures.length > 0 ? { ...scene, pictures } : scene;
    }),
  };
}

/** Prints what the scenes tell, a request no mock answers only the first time. */
function newsPrinter(): (message: StreamMessage) => void {
  const gapsSaid = new Set<string>();
  let isFirstDrawing = true;
  const print = (news: WebSceneNews) =>
    emit({ kind: 'opened-scene', state: { kind: 'web-scene-news', news } });

  return (message) => {
    if (message.type === 'gap') {
      if (gapsSaid.has(message.message)) return;
      gapsSaid.add(message.message);
      print({ kind: 'to-mend', message: message.message });
    } else if (message.type === 'state') {
      if (message.state === 'loading') {
        isFirstDrawing = true;
      } else if (message.state === 'problem') {
        isFirstDrawing = false;
        print({ kind: 'problem', message: message.message ?? '' });
      } else {
        // The first drawing is what opening the scene was for, so it is not "drawn again".
        if (!isFirstDrawing) print({ kind: 'drawn-again' });
        isFirstDrawing = false;
        for (const warning of message.message?.split('\n') ?? []) {
          print({ kind: 'to-mend', message: warning });
        }
      }
    }
  };
}
