// The page a scene is held open in: its network and storage faked as for a picture, the scene
// started again each time the page is reloaded.
import { dirname, extname } from 'node:path';
import type { Browser, BrowserContext, CDPSession, Page, Request } from 'playwright-core';
import {
  answerFor,
  type Declaration,
  HOST_DEFAULTS,
  networkMocksOf,
  rulesOfRun,
} from '../mocking-engine/core.js';
import { applyWebMocks, type SiteFile, type WebMockRun } from '../mocking-engine/web.js';
import { playScene } from './builtIn/scenes/index.js';
import { messageOf } from './builtIn/scenes/ready.js';
import { hidesTyped } from './builtIn/scenes/typedText.js';
import {
  BROWSER_SETTINGS,
  hostAndPort,
  ownPage,
  siteFile,
  toldAddress,
  WEB_DEVICES,
  type WebTarget,
  withMocksPlace,
} from './drawWebScene.js';
import { keepPhoneWidth } from './keepPhoneWidth.js';
import type { Draft } from './liveDraft.js';
import { neverUsedIn } from './neverUsedIn.js';
import { oneAtATime } from './oneAtATime.js';
import { splitStorage, unpackPart } from './packedParts.js';
import { isPacked } from './packScenes.js';
import { type PageScreen, pageScreen } from './pageScreen.js';
import { within } from './within.js';

/** More reloads than this within `RELOADS_MS` is a page that reloads by itself. */
const MOST_RELOADS = 5;
const RELOADS_MS = 10_000;

/** Leaving the old page is tried again this often when the page's own moves interrupt it. */
const MOST_LEAVES = 5;
/** How long a move given up on is waited for: it may as well have landed already. */
const LANDS_MS = 500;

/** What the page's network is bound to when it is made: a draft that differs needs a new one. */
export const servedBy = ({ origin, devServer, hotReload }: Draft): string =>
  JSON.stringify([origin, devServer, hotReload]);

/** Past the browser's own limit on a navigation, so that one is told in its own words. */
const OPEN_MS = 35_000;

export type LiveSceneNews =
  /** The page is about to be drawn anew: what no mock answered before is told again if asked. */
  | { kind: 'drawing' }
  /** The page was drawn anew and its steps finished; a warning says what to mend in the scene. */
  | { kind: 'shown'; warnings: string[] }
  /** Something the page asked for that no mock answers. */
  | { kind: 'gap'; message: string; method: string; address: string }
  /** The warnings are those of the steps before it. */
  | { kind: 'problem'; message: string; warnings?: string[] };

/** The window's page, with all that is bound to it: every part is new once a page stops answering. */
export type Tab = {
  context: BrowserContext;
  page: Page;
  /** The browser's own line to the page. */
  session: CDPSession;
  mocks: WebMockRun;
  screen: PageScreen;
  /** Of every page and frame shown so far: what they stored is in the browser still. */
  origins: Set<string>;
  crashed: boolean;
};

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
 * Whether the page asks its dev server for data, which a picture, taken of the built site, would
 * have no answer to; not for a part of the app, or for what only a dev server is asked.
 */
function asksData(request: Request): boolean {
  const { pathname } = new URL(request.url());
  switch (request.resourceType()) {
    case 'fetch':
    case 'xhr':
      // webpack's hot reload asks for this after each edit.
      return !pathname.endsWith('.hot-update.json');
    case 'eventsource':
      // Its hot reload again: "/__webpack_hmr", "/__webpack_hmr/client", "/_next/webpack-hmr".
      return !/webpack[-_]hmr(\/|$)/.test(pathname);
    case 'image':
    case 'media':
      // One with an extension may be an asset, which the built site has under another name.
      return !extname(pathname);
    default:
      return false;
  }
}

/** What a picture would refuse the request with; nothing when a mock answers it. */
function refusalOf(
  request: Request,
  declarations: Declaration[],
  siteOrigin: string
): string | undefined {
  const verdict = answerFor(
    {
      method: request.method(),
      url: request.url(),
      body: request.postData() ?? undefined,
      contentType: request.headers()['content-type'],
    },
    rulesOfRun({
      mocks: { ...networkMocksOf(declarations), passthrough: false },
      host: HOST_DEFAULTS.web,
      siteOrigin,
      socketPolicy: 'held',
      unansweredGets: 'refused',
      refusalScope: () => 'screen',
      recordRefusal: () => {},
    })
  );
  return verdict.kind === 'refusal' ? verdict.refusal.message : undefined;
}

/** A draft with its given parts as the page's mocks take them. */
const unpacked = (draft: Draft) => {
  const parts = draft.given.map(unpackPart);
  return { draft, parts, ...splitStorage(parts) };
};

/**
 * Opens the draft in a page of `browser` with the target's settings. `failure` says why it never
 * opened; `show` draws a new draft, served as the first one, and `redraw` the same one anew.
 */
export async function openWindow(
  browser: Browser,
  first: Draft,
  target: WebTarget,
  tell: (news: LiveSceneNews) => void,
  /** Called with the first tab, and with each that takes the place of a dead one. */
  onTab: (tab: Tab) => Promise<void>,
  /** Aborted, the window is wanted no longer: the drawing under way is cut short. */
  leaving: AbortSignal
) {
  let current = unpacked(first);
  const devOrigin = first.devServer && new URL(first.devServer).origin;
  const onDevServer = first.origin === devOrigin;
  /** The dev server and its hot reload, for a page of the dev server's own; else nothing. */
  const passing = (onDevServer ? [first.origin, first.hotReload ?? first.origin] : []).map(
    hostAndPort
  );

  let ended = false;

  const gaps = new Set<string>();
  const gap = (said: string, method: string, url: string): void => {
    const hide = hidesTyped(current.draft.play);
    const message = hide(withMocksPlace(said));
    if (gaps.has(message)) return;
    gaps.add(message);
    tell({ kind: 'gap', message, method, address: toldAddress(url, hide) });
  };

  /** Whether the draft is still to be drawn, or drawn again. */
  let wanted = false;
  /** While the window itself opens an address: the browser may call that a reload too. */
  let navigating = false;
  const moving = async <Value>(move: () => Promise<Value>): Promise<Value> => {
    navigating = true;
    try {
      return await move();
    } finally {
      navigating = false;
    }
  };

  let drawing = false;
  /** Whether the drawing under way, or the one before it, was cut short by a reload. */
  let cutByReload = false;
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

  const fileOf = async (path: string, navigation: boolean): Promise<SiteFile | undefined> => {
    const { html, agentHtml, path: own, siteDir } = current.draft;
    if (html !== undefined && path === own) {
      return ownPage(target === 'agent' ? (agentHtml ?? html) : html);
    }
    const file = siteDir && (await copiedFile(siteDir, path, navigation));
    return file ? { path: file } : undefined;
  };

  /** Tells of data the dev server gives, which a picture would have no answer to. */
  const tellDevServerData = async (request: Request): Promise<void> => {
    // A redirect is told by the mocks.
    if (request.redirectedFrom() || !['GET', 'HEAD'].includes(request.method())) return;
    const { draft, declarations } = current;
    const url = new URL(request.url());
    if (url.host !== new URL(draft.origin).host || !asksData(request)) return;
    const refusal = refusalOf(request, declarations, draft.origin);
    if (refusal === undefined) return;
    if (draft.builtSite && (await copiedFile(draft.builtSite, url.pathname, false))) return;
    gap(refusal, request.method(), request.url());
  };

  const openTab = async (): Promise<Tab> => {
    const context = await browser.newContext({
      ...BROWSER_SETTINGS,
      // A person watches this one: the page moves as it does for anyone.
      ...WEB_DEVICES[target],
      reducedMotion: 'no-preference',
      acceptDownloads: false,
      // As in a picture: what routes do not see goes to a proxy that is not there.
      proxy: {
        server: 'http://127.0.0.1:1',
        ...(onDevServer && { bypass: ['<-loopback>', ...passing].join() }),
      },
    });
    if (WEB_DEVICES[target].isMobile) await keepPhoneWidth(context);
    const page = await context.newPage();
    const mocks = await applyWebMocks(context, () => current.declarations, {
      siteOrigin: () => current.draft.origin,
      siteFile: fileOf,
      onUnmocked: ({ message, request }) => gap(message, request.method, request.url),
      storage: () => current.storage,
      live: { devServerOrigin: devOrigin },
    });
    if (onDevServer) {
      context.on('request', (request) => void tellDevServerData(request));
      // Asked before the mocks, so no mock answers a socket of these servers. The mocks would let
      // through only those of the dev server's own port.
      await context.routeWebSocket(
        (url) => passing.includes(hostAndPort(url)),
        (socket) => void socket.connectToServer()
      );
    }

    const screen = pageScreen(context, () => page, {
      address: first.origin,
      base: `${first.origin}/`,
      fullPage: false,
      mocks: () => mocks,
      // Told as a gap: the page a person works on goes on.
      unmocked: () => undefined,
    });
    // Asked of the browser, which tells a reload (the dev server's, the person's) from a link or a
    // form that leads to the page's own address.
    const session = await context.newCDPSession(page);
    await session.send('Page.enable');
    const mainFrame = (await session.send('Page.getFrameTree')).frameTree.frame.id;

    const opened: Tab = {
      context,
      page,
      session,
      mocks,
      screen: {
        ...screen,
        open: (path) => moving(() => screen.open(path)),
        // A person watches the steps go by after each edit: a wait for a page at rest is a picture's.
        settle: async () => {},
        fault: async (hasFailed) =>
          wanted || ended
            ? { ending: 'page-failed', name: 'DrawnAnew', message: 'The page is to be drawn anew' }
            : screen.fault(hasFailed),
      },
      origins: new Set([first.origin]),
      crashed: false,
    };
    session.on('Page.frameStartedNavigating', ({ frameId, navigationType }) => {
      if (frameId === mainFrame && /^reload/.test(navigationType)) onReload();
    });
    page.on('crash', () => (opened.crashed = true));
    page.on('framenavigated', (frame) => {
      if (/^https?:/.test(frame.url())) opened.origins.add(new URL(frame.url()).origin);
    });
    await onTab(opened);
    return opened;
  };
  let tab = await openTab();

  /** In the tab it is given: an opening given up on must not go on in the one that replaces it. */
  const openAnew = async (
    { page, session, mocks, screen, origins }: Tab,
    { origin, path }: Draft
  ): Promise<void> => {
    // The old page is left first: what it stores on its way out is then cleared too.
    const leave = (triesLeft: number): Promise<unknown> =>
      moving(() => page.goto('about:blank')).catch(async (thrown) => {
        // The reload that asked for this drawing may land first, and the move given up on lands
        // after it. Tried again before that, each try would be interrupted by the one before.
        const interrupted = /interrupted by another navigation/.test(messageOf(thrown));
        if (!interrupted || triesLeft === 0) throw thrown;
        const landed = () => page.waitForEvent('framenavigated', { timeout: LANDS_MS });
        await moving(landed).catch(() => {});
        return leave(triesLeft - 1);
      });
    await leave(MOST_LEAVES);
    for (const each of origins) {
      await session.send('Storage.clearDataForOrigin', { origin: each, storageTypes: 'all' });
    }
    await mocks.openAnew();
    // Only now: the old page asks for nothing more.
    gaps.clear();
    tell({ kind: 'drawing' });
    await moving(() => screen.load(new URL(path, origin).href));
  };

  /** Puts a new tab in place of one that crashed or runs no line of script; says whether it did. */
  const replaceDeadTab = async (): Promise<boolean> => {
    const dead = tab;
    // Only silence: a line that fails at once (the page on its way elsewhere) is an answer.
    const silent = await within(1_000, dead.page.evaluate('1'), 'hung').then(
      () => false,
      (thrown) => messageOf(thrown) === 'hung'
    );
    if ((!silent && !dead.crashed) || ended) return false;
    try {
      tab = await openTab();
      // Closed meanwhile, and only the old tab with it.
      if (ended) await tab.context.close();
    } catch {
      // No new tab comes of a browser that is gone.
      ended = true;
    }
    await within(5_000, dead.context.close(), 'the page does not close').catch(() => {});
    return true;
  };

  let opened = false;
  let failure: string | undefined;
  const draw = async (scene: Draft): Promise<void> => {
    // Left dead by what was drawn before: no fault of this draft, which goes in the new tab.
    await replaceDeadTab();
    try {
      await within(OPEN_MS, openAnew(tab, scene), 'the page does not answer');
      opened = true;
    } catch (thrown) {
      const replaced = await replaceDeadTab();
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
    const { ending, warnings, line } = await playScene(tab.screen, scene);
    // Cut short by what is drawn next: nothing to tell.
    if (wanted || ended) return;
    if (ending === 'drawn') {
      // What fails a picture only warns here: the page a person works on goes on.
      const unused = neverUsedIn(scene, current.parts, tab.mocks);
      tell({ kind: 'shown', warnings: [...warnings, ...unused] });
    } else tell({ kind: 'problem', message: line!, warnings });
  };

  const drawWanted = oneAtATime(async () => {
    if (!wanted || ended) return;
    wanted = false;
    drawing = true;
    await draw(current.draft);
    drawing = false;
    if (!wanted) cutByReload = false;
  });
  const drawAnew = (): Promise<void> => {
    wanted = true;
    return drawWanted();
  };

  const close = async (): Promise<void> => {
    ended = true;
    await within(5_000, tab.context.close(), 'the page does not close').catch(() => {});
  };
  leaving.addEventListener('abort', () => void close(), { once: true });
  if (leaving.aborted) void close();

  await drawAnew();

  return {
    failure,
    close,
    show: (next: Draft): void => {
      current = unpacked(next);
      void drawAnew();
    },
    redraw: (): void => void drawAnew(),
  };
}
