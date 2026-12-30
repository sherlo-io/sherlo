// The window a scene is held open in: its network and storage faked as for a picture, the scene
// started again each time the page is reloaded.
import { dirname } from 'node:path';
import type { Browser, CDPSession, Page } from 'playwright-core';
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
import { isPacked } from './packScenes.js';
import { pageScreen, type Screen } from './pageScreen.js';
import { playScene, withoutTyped } from './steps.js';
import { hostAndPort } from './webScreen.js';
import { within } from './within.js';

/** More reloads than this within `RELOADS_MS` is a page that reloads by itself. */
const MOST_RELOADS = 5;
const RELOADS_MS = 10_000;

const SERVED_BY = ['origin', 'devServer', 'hotReload'] as const;

/** Past the browser's own limit on a navigation, so that one is told in its own words. */
const OPEN_MS = 35_000;

/** Whether the copy of the site a picture is taken of has the file too. */
async function isInCopy(siteDir: string, file: string): Promise<boolean> {
  for (let path = file; path !== siteDir; path = dirname(path)) {
    if (!(await isPacked(path))) return false;
  }
  return true;
}

/** The file of the copy of the site that answers a path; none when a picture would have none. */
async function copiedFile(
  siteDir: string,
  pathname: string,
  navigation: boolean
): Promise<string | undefined> {
  const file = siteFile(siteDir, pathname, navigation);
  // A file a build has just taken away is not in the copy either.
  return file && (await isInCopy(siteDir, file).catch(() => false)) ? file : undefined;
}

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
  const onDevServer = first.origin === devOrigin;
  /** The dev server and its hot reload, for a page of the dev server's own; else nothing. */
  const passing = (onDevServer ? [first.origin, first.hotReload ?? first.origin] : []).map(
    hostAndPort
  );

  const context = await browser.newContext({
    ...BROWSER_SETTINGS,
    // A person watches this one: the page follows the window, and moves as it does for anyone.
    viewport: null,
    reducedMotion: 'no-preference',
    acceptDownloads: false,
    // As in a picture: what routes do not see goes to a proxy that is not there.
    proxy: {
      server: 'http://127.0.0.1:1',
      ...(onDevServer && { bypass: ['<-loopback>', ...passing].join() }),
    },
  });
  /** The window's tab and the browser's own line to it: both new once a tab stops answering. */
  let page: Page;
  let session: CDPSession;

  let ended = false;
  /** Aborted as the window closes: an answer still delayed would keep the process up. */
  const ending = new AbortController();
  let end!: () => void;
  const closed = new Promise<void>((resolve) => (end = resolve));
  let closing: Promise<void> | undefined;
  const close = (): Promise<void> =>
    (closing ??= (async () => {
      ended = true;
      ending.abort();
      await within(5_000, browser.close(), 'the browser does not close').catch(() => {});
      end();
    })());
  const onTabClose = () => void close();
  browser.on('disconnected', () => void close());

  const gaps = new Set<string>();
  const gap = (said: string): void => {
    const message = withoutTyped(said, draft.play);
    if (gaps.has(message)) return;
    gaps.add(message);
    tell({ kind: 'gap', message });
  };

  await context.routeWebSocket(
    (url) => !passing.includes(hostAndPort(url)),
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
    const { origin, path, html, siteDir, builtSite, mocks } = draft;
    for (const mock of mocks) {
      if (mock.kind === 'request' && matches(mock, request, origin)) {
        return answer(route, mock, ending.signal).catch(gone);
      }
    }
    const url = new URL(request.url());
    if (url.host === new URL(origin).host && ['GET', 'HEAD'].includes(request.method())) {
      if (onDevServer) {
        // The dev server answers what a picture, taken of the built site, would refuse.
        const asksData =
          ['fetch', 'xhr'].includes(request.resourceType()) &&
          // webpack's hot reload asks for this after each edit, and a built site never does.
          !url.pathname.endsWith('.hot-update.json');
        if (asksData && !(builtSite && (await copiedFile(builtSite, url.pathname, false)))) {
          gap(unmockedMessage(request));
        }
        return route.continue().catch(gone);
      }
      if (html !== undefined && url.pathname === path) {
        return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }).catch(gone);
      }
      const file =
        siteDir && (await copiedFile(siteDir, url.pathname, request.isNavigationRequest()));
      if (file) return route.fulfill({ path: file }).catch(gone);
    }
    if (url.pathname === '/favicon.ico') return route.fulfill({ status: 404 }).catch(gone);
    gap(unmockedMessage(request));
    return route.abort().catch(gone);
  });

  /** Whether the draft is still to be drawn, or drawn again. */
  let wanted = false;
  /** While the window itself opens an address: the browser may call that a reload too. */
  let navigating = false;
  const moving = async (move: () => Promise<unknown>): Promise<void> => {
    navigating = true;
    try {
      await move();
    } finally {
      navigating = false;
    }
  };

  const tab = pageScreen(context, () => page, {
    address: first.origin,
    base: `${first.origin}/`,
    fullPage: false,
    check: () => {
      if (wanted || ended) throw new Error('The page is to be drawn anew');
    },
  });
  const screen: Screen = { ...tab, open: (path) => moving(() => tab.open(path)) };

  let openings = 0;
  let script: string | undefined;

  const openAnew = async ({ origin, path, mocks }: Draft): Promise<void> => {
    // Held from the start: an opening given up on must not go on in the tab that replaces this one.
    const [opening, line] = [page, session];
    const storages = mocks.filter((mock) => mock.kind === 'storage');
    const cookies = storages.flatMap((mock) => mock.cookies);
    const clock = mocks.find((mock) => mock.kind === 'clock');
    await context.clock.setFixedTime(new Date(clock?.now ?? DEFAULT_NOW));
    await context.clearCookies();
    // What the page's own start does not clear.
    await line.send('Storage.clearDataForOrigin', {
      origin: new URL(origin).origin,
      storageTypes: 'indexeddb,cache_storage',
    });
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
      opening: String((openings += 1)),
    };
    if (script) {
      await line.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: script });
    }
    const added = await line.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `(${preparePage})(${JSON.stringify(prepared)})`,
    });
    script = added.identifier;
    await moving(async () => {
      // No response is a move within the page, by its "#": nothing was loaded.
      if (!(await opening.goto(new URL(path, origin).href))) await opening.reload();
    });
  };

  /** Puts a new tab in place of one that no longer runs a line of script; says whether it did. */
  const replaceHungTab = async (): Promise<boolean> => {
    const hung = page;
    // Only silence: a line that fails at once (the page on its way elsewhere) is an answer.
    const silent = await within(1_000, hung.evaluate('1'), 'hung').then(
      () => false,
      (thrown) => messageOf(thrown) === 'hung'
    );
    if (!silent || ended) return false;
    hung.off('close', onTabClose);
    // No new tab comes of a browser that is gone: the window is closing then.
    await takeTab().catch(() => close());
    await within(5_000, hung.close(), 'the page does not close').catch(() => {});
    screen.forgetRequests();
    return true;
  };

  let opened = false;
  let failure: string | undefined;
  const draw = async (scene: Draft): Promise<void> => {
    try {
      await within(OPEN_MS, openAnew(scene), 'the page does not answer');
      opened = true;
    } catch (thrown) {
      const replaced = await replaceHungTab();
      if (ended || (opened && wanted)) return;
      const reason = messageOf(thrown).split('\n')[0];
      let message = onDevServer
        ? `The dev server at ${scene.devServer} does not answer: start it (${reason})`
        : `The page does not open: ${reason}`;
      if (replaced) message = `The page stopped answering and got a new tab (${reason})`;
      if (opened) tell({ kind: 'problem', message });
      else failure = message;
      return;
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
  };

  let drawing = false;
  /** Whether the drawing under way, or the one before it, was cut short by a reload. */
  let cutByReload = false;
  const drawWanted = oneAtATime(async () => {
    if (!wanted || ended) return;
    wanted = false;
    drawing = true;
    await draw(draft);
    drawing = false;
    if (!wanted) cutByReload = false;
  });
  const drawAnew = (): Promise<void> => {
    wanted = true;
    return drawWanted();
  };

  let reloads: number[] = [];
  const onReload = (): void => {
    if (navigating || wanted || ended) return;
    // Reloaded in two drawings on end, the page does it itself: it goes on, as in a picture.
    if (drawing && cutByReload) return;
    const now = Date.now();
    reloads = [...reloads.filter((at) => now - at < RELOADS_MS), now];
    if (reloads.length <= MOST_RELOADS) {
      cutByReload = drawing;
      void drawAnew();
    } else if (reloads.length === MOST_RELOADS + 1) {
      tell({
        kind: 'problem',
        message: 'The page keeps reloading: its steps are not played again until it stops',
      });
    }
  };
  const closeOther = (other: Page) => void other.close().catch(() => {});
  const takeTab = async (): Promise<void> => {
    // The window's own new tab is no other page to close.
    context.off('page', closeOther);
    page = await context.newPage();
    context.on('page', closeOther);
    page.on('close', onTabClose);
    // An init script of the context cannot be taken back, and a new draft needs a new one.
    session = await context.newCDPSession(page);
    script = undefined;
    await session.send('Page.enable');
    // Asked of the browser, which tells a reload (the dev server's, the person's) from a link or a
    // form that leads to the page's own address.
    const mainFrame = (await session.send('Page.getFrameTree')).frameTree.frame.id;
    session.on('Page.frameStartedNavigating', ({ frameId, navigationType }) => {
      if (frameId === mainFrame && /^reload/.test(navigationType)) onReload();
    });
  };

  await takeTab();
  await drawAnew();

  return {
    failure,
    closed,
    close,
    // A page the scene makes itself is served in this window alone: its address opens nowhere else.
    address: draft.html === undefined ? new URL(draft.path, draft.origin).href : undefined,
    show: (next: Draft): void => {
      // What the window lets through is set for good when it is made.
      if (SERVED_BY.some((part) => next[part] !== first[part])) {
        const message = 'The scene is now served from elsewhere: close it and open it again';
        tell({ kind: 'problem', message });
        return;
      }
      draft = next;
      void drawAnew();
    },
    redraw: (): void => void drawAnew(),
  };
}
