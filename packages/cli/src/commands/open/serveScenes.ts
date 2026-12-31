/**
 * THE PAGE THAT RUNS SCENES LIVE: served until the command is stopped, with the scenes' news
 * printed as it comes. A web project's scenes run in a browser (./openWeb), a phone project's on
 * the simulator or emulator (./openPhone).
 */
import { randomBytes } from 'crypto';
import path from 'path';
import {
  EXIT_BLOCK,
  exitAfterOutput,
  onStopSignal,
  readProjectJson,
  throwError,
} from '../../helpers';
import {
  browser,
  CAPTURES_FOLDER,
  emit,
  getCwd,
  localServer,
  ownLookOf,
  type SceneStream,
  type StreamMessage,
  type StreamScene,
  type WebLook,
  type WebPackage,
} from '../../seams';
import {
  renderReportBrowserNotOpened,
  renderReportPageMissing,
  type WebSceneNews,
} from '../../render';
import { pagePath, reportOf } from './openPage';

/** What scenes tell the page: what the web package tells, or the scene that runs on a phone. */
type SceneMessage =
  | StreamMessage
  /** `device` is the phone's name, once it is known. */
  | { type: 'scene'; sceneId: string; device?: string };

type WebSceneOptions = Parameters<NonNullable<WebPackage['openSceneStream']>>[0];

export type OpenSceneStream = (
  options: Omit<WebSceneOptions, 'tell'> & { tell(message: SceneMessage): void }
) => Promise<SceneStream>;

type ServedScenes = {
  openSceneStream: OpenSceneStream;
  /** The scene shown from the start, when one was named. */
  sceneId?: string;
  /** Where the scenes run; absent for a web project's, as on the page's line. */
  runsOn?: 'phone';
};

export async function serveScenes(scenes: ServedScenes): Promise<void> {
  const pageFolder = localServer().pageFolder();
  if (!pageFolder) throwError({ message: renderReportPageMissing() });

  // Heard from before the scenes open: stopped while they do, the command closes them all the same.
  const stopping = new AbortController();
  let stopCode: number | undefined;
  const stopListening = onStopSignal((code) => {
    stopCode ??= code;
    stopping.abort();
  });

  let exitCode: number;
  try {
    exitCode = await serveUntilStopped({ ...scenes, pageFolder, signal: stopping.signal });
  } finally {
    // Only now: a second Ctrl-C while the scenes are closing must not cut it short.
    stopListening();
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
async function serveUntilStopped({
  openSceneStream,
  sceneId,
  runsOn,
  pageFolder,
  signal,
}: ServedScenes & { pageFolder: string; signal: AbortSignal }): Promise<number> {
  const root = getCwd();
  const printNews = newsPrinter();
  // News told while the scene first opens waits, so that the line saying it is open leads.
  let early: SceneMessage[] | undefined = [];
  let toPage: ((message: object) => void) | undefined;
  // What a page is told again as it connects is no news here.
  let isJoining = false;

  const scenes = await openSceneStream({
    cwd: root,
    sceneId,
    signal,
    tell: (message) => {
      toPage?.(message.type === 'scenes' ? listForPage(root, message.list, runsOn) : message);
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
    emit({
      kind: 'opened-scene',
      state: runsOn
        ? { kind: 'opened-phone-page', address }
        : { kind: 'opened-web-page', address, sceneId },
    });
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

/** The list as the page shows it: under the project's name, each web scene with its kept picture. */
function listForPage(root: string, list: StreamScene[], runsOn: ServedScenes['runsOn']) {
  const project = readProjectJson(root, 'package.json')?.name ?? path.basename(root);
  if (runsOn) return { type: 'scenes', project, runsOn, list };

  const kept = reportOf(root, false, pagePath).captures;
  return {
    type: 'scenes',
    project,
    list: list.map((scene) => {
      const pictures = kept.flatMap(({ id, device, picture }) =>
        id === scene.id && 'browser' in device && picture
          ? [
              {
                target:
                  device.terminal ??
                  (device.screenWidth < device.screenHeight ? 'mobile' : 'desktop'),
                ...ownLookOf(device),
                url: picture,
              },
            ]
          : []
      );
      // The live window takes the first picture of its size, and it is in the default look.
      const looksApart = (look: WebLook) => Object.keys(ownLookOf(look)).length;
      pictures.sort((a, b) => looksApart(a) - looksApart(b));
      return pictures.length > 0 ? { ...scene, pictures } : scene;
    }),
  };
}

/** Prints what the scenes tell, a request no mock answers only the first time. */
function newsPrinter(): (message: SceneMessage) => void {
  const gapsSaid = new Set<string>();
  let isFirstDrawing = true;
  let scene: { sceneId: string; device?: string } | undefined;
  const print = (news: WebSceneNews) =>
    emit({ kind: 'opened-scene', state: { kind: 'web-scene-news', news } });

  return (message) => {
    if (message.type === 'scene') {
      scene = message;
    } else if (message.type === 'gap') {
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
        // A phone is not the page: the terminal says the scene is on it, and on which one.
        else if (scene?.device) {
          print({ kind: 'on-phone', sceneId: scene.sceneId, device: scene.device });
        }
        isFirstDrawing = false;
        for (const warning of message.message?.split('\n') ?? []) {
          print({ kind: 'to-mend', message: warning });
        }
      }
    }
  };
}
