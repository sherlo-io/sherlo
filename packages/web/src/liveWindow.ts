// The window a scene is held open in: its network and storage faked as for a picture, its steps
// played again each time the page loads anew.
import type { Browser } from 'playwright-core';
import {
  answer,
  BROWSER_SETTINGS,
  DEFAULT_NOW,
  isOwnRequest,
  matches,
  preparePage,
  siteFile,
  unmockedMessage,
} from './drawWebScene.js';
import { messageOf } from './givenParts.js';
import type { Draft } from './liveDraft.js';
import type { LiveSceneNews } from './openLiveScene.js';
import { oneAtATime } from './oneAtATime.js';
import { pageScreen } from './pageScreen.js';
import { playScene, withoutTyped } from './steps.js';
import { within } from './within.js';

/** More reloads than this within `RELOADS_MS` is a page that reloads by itself. */
const MOST_RELOADS = 5;
const RELOADS_MS = 10_000;

/**
 * Opens the draft in a window of `browser`. `failure` says why it never opened; `show` draws a
 * new draft and `redraw` the same one anew.
 */
export async function openWindow(
  browser: Browser,
  first: Draft,
  tell: (news: LiveSceneNews) => void
) {
  let draft = first;
  const devOrigin = first.devServer && new URL(first.devServer).origin;
  const devHost = devOrigin && new URL(devOrigin).host;
  /** The dev server's host, when the page is its own. */
  const passingHost = () => (draft.origin === devOrigin ? devHost : undefined);

  const context = await browser.newContext({
    ...BROWSER_SETTINGS,
    // A person watches this one: the page follows the window, and moves as it does for anyone.
    viewport: null,
    reducedMotion: 'no-preference',
    acceptDownloads: false,
    // As in a picture: what routes do not see goes to a proxy that is not there. The dev server is
    // reached directly.
    proxy: {
      server: 'http://127.0.0.1:1',
      ...(devHost && { bypass: `<-loopback>,${devHost}` }),
    },
  });
  const page = await context.newPage();
  context.on('page', (other) => void other.close().catch(() => {}));

  let ended = false;
  let end!: () => void;
  const closed = new Promise<void>((resolve) => (end = resolve));
  let closing: Promise<void> | undefined;
  const close = (): Promise<void> =>
    (closing ??= (async () => {
      ended = true;
      await within(5_000, browser.close(), 'the browser does not close').catch(() => {});
      end();
    })());
  page.on('close', () => void close());
  browser.on('disconnected', () => void close());

  const gaps = new Set<string>();
  const gap = (said: string): void => {
    const message = withoutTyped(said, draft.play);
    if (gaps.has(message)) return;
    gaps.add(message);
    tell({ kind: 'gap', message });
  };

  await context.routeWebSocket(
    (url) => url.host !== passingHost(),
    (socket) => {
      gap(`no mock answers WebSocket ${socket.url()}`);
      void socket.close();
    }
  );
  // A redirect never gets to a route.
  context.on('request', (request) => {
    if (request.redirectedFrom() && new URL(request.url()).host !== new URL(draft.origin).host) {
      gap(unmockedMessage(request));
    }
  });
  await context.route('**/*', async (route) => {
    const request = route.request();
    // The window can close while an answer is on its way.
    const gone = () => {};
    if (!isOwnRequest(request, page)) return route.abort().catch(gone);
    const { origin, path, html, siteDir, mocks } = draft;
    for (const mock of mocks) {
      if (mock.kind === 'request' && matches(mock, request, origin)) {
        return answer(route, mock).catch(gone);
      }
    }
    const url = new URL(request.url());
    if (url.host === new URL(origin).host && ['GET', 'HEAD'].includes(request.method())) {
      if (passingHost()) return route.continue().catch(gone);
      if (html !== undefined && url.pathname === path) {
        return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }).catch(gone);
      }
      const file = siteDir && siteFile(siteDir, url.pathname, request.isNavigationRequest());
      if (file) return route.fulfill({ path: file }).catch(gone);
    }
    if (url.pathname === '/favicon.ico') return route.fulfill({ status: 404 }).catch(gone);
    gap(unmockedMessage(request));
    return route.abort().catch(gone);
  });

  // An init script of the context cannot be taken back, and a new draft needs a new one.
  const session = await context.newCDPSession(page);
  await session.send('Page.enable');

  // Asked of the browser: the page's own `performance` is faked together with its clock.
  let reloading = false;
  const mainFrame = (await session.send('Page.getFrameTree')).frameTree.frame.id;
  session.on('Page.frameStartedNavigating', ({ frameId, navigationType }) => {
    // A move within the page loads nothing, so it leaves the load under way what it was.
    if (frameId !== mainFrame || /sameDocument/i.test(navigationType)) return;
    reloading = navigationType === 'reload' || navigationType === 'reloadBypassingCache';
  });

  /** What is still to be drawn: the page opened anew, or only its steps after it reloaded. */
  let wanted: 'open' | 'replay' | undefined;
  const base = devOrigin || first.origin;
  const screen = pageScreen(context, () => page, {
    address: base,
    base: `${base}/`,
    fullPage: false,
    check: () => {
      if (wanted || ended) throw new Error('The page is to be drawn anew');
    },
  });

  let openings = 0;
  let script: string | undefined;
  let navigating = false;

  const openAnew = async ({ origin, path, mocks }: Draft): Promise<void> => {
    const storages = mocks.filter((mock) => mock.kind === 'storage');
    const cookies = storages.flatMap((mock) => mock.cookies);
    const clock = mocks.find((mock) => mock.kind === 'clock');
    await context.clock.setFixedTime(new Date(clock?.now ?? DEFAULT_NOW));
    await context.clearCookies();
    if (cookies.length > 0) {
      const domain = new URL(origin).hostname;
      await context.addCookies(cookies.map((cookie) => ({ ...cookie, domain })));
    }
    const prepared: Parameters<typeof preparePage>[0] = {
      origin,
      storage: {
        local: Object.assign({}, ...storages.map((mock) => mock.local)),
        session: Object.assign({}, ...storages.map((mock) => mock.session)),
      },
      opening: { id: String((openings += 1)), cookies },
    };
    if (script) {
      await session.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: script });
    }
    const added = await session.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `(${preparePage})(${JSON.stringify(prepared)})`,
    });
    script = added.identifier;
    navigating = true;
    try {
      // No response is a move within the page, by its "#": nothing was loaded.
      if (!(await page.goto(new URL(path, origin).href))) await page.reload();
    } finally {
      navigating = false;
    }
  };

  let opened = false;
  let failure: string | undefined;
  const drawWanted = oneAtATime(async () => {
    const how = wanted;
    wanted = undefined;
    if (!how || ended) return;
    const scene = draft;
    const address = new URL(scene.path, scene.origin).href;
    // Steps start where the scene opens, so a page they have left is opened anew.
    if (how === 'open' || (scene.play.length > 0 && page.url() !== address)) {
      try {
        await openAnew(scene);
        opened = true;
      } catch (thrown) {
        if (ended) return;
        const reason = messageOf(thrown).split('\n')[0];
        const message =
          scene.origin === devOrigin
            ? `The dev server at ${scene.devServer} does not answer: start it (${reason})`
            : `The page does not open: ${reason}`;
        if (opened) tell({ kind: 'problem', message });
        else failure = message;
        return;
      }
    }
    try {
      screen.restartIdle();
      await playScene(screen, scene, { finish: async () => screen.check() });
      tell({ kind: 'shown' });
    } catch (thrown) {
      // Cut short by what is drawn next: nothing to tell.
      if (wanted || ended) return;
      tell({ kind: 'problem', message: withoutTyped(messageOf(thrown), scene.play) });
    }
  });
  const want = (how: 'open' | 'replay'): Promise<void> => {
    wanted = wanted === 'open' ? wanted : how;
    return drawWanted();
  };

  let reloads: number[] = [];
  page.on('load', () => {
    if (navigating || !reloading) return;
    const now = Date.now();
    reloads = [...reloads.filter((at) => now - at < RELOADS_MS), now];
    if (reloads.length <= MOST_RELOADS) void want('replay');
    else if (reloads.length === MOST_RELOADS + 1) {
      tell({
        kind: 'problem',
        message: 'The page keeps reloading: its steps are not played again until it stops',
      });
    }
  });

  await want('open');

  return {
    failure,
    closed,
    close,
    // A page the scene makes itself is served in this window alone: its address opens nowhere else.
    address: draft.html === undefined ? new URL(draft.path, draft.origin).href : undefined,
    show: (next: Draft): void => {
      draft = next;
      void want('open');
    },
    redraw: (): void => void want('open'),
  };
}
