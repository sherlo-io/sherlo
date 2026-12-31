// One `open` scene drawn on a phone or a desktop, with its network, signed-in person and clock
// faked from outside the page. Exported as "@sherlo/web/draw": it takes playwright-core's types and
// Node modules only, so it can be packed alone.
import { readdirSync, statSync, type Stats } from 'node:fs';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { Browser, Page, Request, Route } from 'playwright-core';
import { messageOf } from './givenParts.js';
import { LONG_PAGE_MS, longPageOf, type LongPicture } from './longPage.js';
import { type Captured, type Movement, pageScreen } from './pageScreen.js';
import type { InspectorData } from './readTree.js';
import type { ReadyRule, Step } from './scenes.js';
import { playToPicture, ruleOf, withoutTyped } from './steps.js';
import { within } from './within.js';

/** Where the site folder is served. */
export const SITE_ORIGIN = 'https://site.test';
/** The folder of the site that holds the pages scenes make themselves. */
export const PAGES = '__sherlo';
export const DEFAULT_NOW = '2026-01-15T12:00:00.000Z';
/** All of one scene's steps together. */
const SCENE_MS = 25_000;
/** Left for a step to say what it waited for before the scene is cut off. */
const GRACE_MS = 2_000;

export type WebTarget = 'mobile' | 'desktop';

export const WEB_DEVICES = {
  mobile: {
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
  desktop: {
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    isMobile: false,
    hasTouch: false,
  },
} as const;

/** What every scene's browser context is set to, whichever way the scene is made. */
export const BROWSER_SETTINGS = {
  locale: 'en-US',
  timezoneId: 'UTC',
  colorScheme: 'light',
  reducedMotion: 'reduce',
  // Routes do not see what a service worker asks for.
  serviceWorkers: 'block',
} as const;

export type StorageMock = {
  kind: 'storage';
  local: Record<string, string>;
  session: Record<string, string>;
  cookies: { name: string; value: string; path: string }[];
};
export type ClockMock = { kind: 'clock'; now: string };
/** "exact" and "prefix" starting with "/" are addresses on the site. */
export type UrlMatch = { exact: string } | { prefix: string } | { regex: string; flags: string };
export type RequestMock = {
  kind: 'request';
  url: UrlMatch;
  method?: string;
  operationName?: string;
  status: number;
  headers: Record<string, string>;
  bodyBase64: string;
  delayMs: number;
};
export type WebMock = StorageMock | ClockMock | RequestMock;

/** A scene as scenes.json holds it. */
export type WebScene = {
  id: string;
  /** "Screen/Scene" */
  name: string;
  /** A path on the site. */
  open: string;
  mocks: WebMock[];
  play: Step[];
  ready: string | ReadyRule;
  /** The Figma frame with the design of the screen. */
  figmaUrl?: string;
  /** One screen only, of a page taller than it too. */
  disableScrollCapture?: boolean;
};

export type SceneError = {
  kind: 'unmocked-request' | 'play-failed' | 'never-ready' | 'page-failed';
  message: string;
};

export type DrawnScene = {
  /** The page down to a cap; of a failed scene, one screen. */
  png: Buffer;
  error?: SceneError;
  words?: string[];
  /** Of the picture; none of a failed scene, or when it could not be read in time. */
  inspectorData?: InspectorData;
  pageErrors: string[];
} & Movement &
  LongPicture;

/** None for every path that cannot be looked at: a page may ask for any, a null byte included. */
function statOf(path: string): Stats | undefined {
  try {
    return statSync(path);
  } catch {
    return undefined;
  }
}

/**
 * The file of the site that answers a path; none when there is none or the path leaves the site.
 * A `navigation` to a path without an extension that has no file gets the root `index.html`, where
 * a single-page app routes it.
 */
export function siteFile(
  siteDir: string,
  pathname: string,
  navigation: boolean
): string | undefined {
  const root = resolve(siteDir);
  let asked: string;
  try {
    asked = join(root, decodeURIComponent(pathname));
  } catch {
    return undefined;
  }
  const inside = (path: string): boolean => path.startsWith(root + sep);
  if (asked !== root && !inside(asked)) return undefined;
  const found = [asked, `${asked}.html`, join(asked, 'index.html')].find(
    (path) => inside(path) && statOf(path)?.isFile()
  );
  if (found || !inside(asked) || extname(asked)) return found;
  const appPage = join(root, 'index.html');
  const fallback = navigation && statOf(appPage)?.isFile() ? appPage : undefined;
  // A Next.js export keeps one page for every value of a path's last part, as "[name].html".
  const folder = dirname(asked);
  if (!statOf(folder)?.isDirectory()) return fallback;
  const page = readdirSync(folder).find((name) => /^\[[^\]]+\]\.html$/.test(name));
  return page ? join(folder, page) : fallback;
}

/** The GraphQL operation a request names, in its JSON body or its query. */
function operationOf(request: Request): string | undefined {
  try {
    const body = request.postData();
    if (body) return JSON.parse(body).operationName;
  } catch {
    return undefined;
  }
  return new URL(request.url()).searchParams.get('operationName') ?? undefined;
}

export function matches(
  { url, method, operationName }: RequestMock,
  request: Request,
  /** What an address starting with "/" is on. */
  origin: string = SITE_ORIGIN
): boolean {
  if (method && method.toUpperCase() !== request.method()) return false;
  if (operationName && operationName !== operationOf(request)) return false;
  const asked = request.url();
  if ('regex' in url) return new RegExp(url.regex, url.flags).test(asked);
  const full = (address: string): string =>
    address.startsWith('/') ? `${origin}${address}` : address;
  return 'prefix' in url
    ? asked.startsWith(full(url.prefix))
    : asked === new URL(url.exact, origin).href;
}

/** An aborted `signal` ends a delayed answer unsent, and its timer with it. */
export async function answer(route: Route, mock: RequestMock, signal?: AbortSignal): Promise<void> {
  if (mock.delayMs) await delay(mock.delayMs, undefined, { signal });
  const { origin } = route.request().headers();
  await route.fulfill({
    status: mock.status,
    headers: {
      ...mock.headers,
      ...(origin && {
        'access-control-allow-origin': origin,
        'access-control-allow-credentials': 'true',
      }),
    },
    body: Buffer.from(mock.bodyBase64, 'base64'),
  });
}

export function unmockedMessage(request: Request): string {
  const operation = operationOf(request);
  const { href } = new URL(request.url());
  return `no mock answers ${request.method()} ${href}${operation ? ` (operationName ${operation})` : ''}`;
}

/** Whether a request is this page's, not another tab's. */
export function isOwnRequest(request: Request, page: Page): boolean {
  // A new tab's first request has no frame to ask.
  try {
    return request.frame().page() === page;
  } catch {
    return false;
  }
}

/** Runs in the page before its own scripts, so it is whole in itself. */
export function preparePage({
  origin,
  storage,
  opening,
}: {
  origin: string;
  storage: Pick<StorageMock, 'local' | 'session'>;
  /** Of a scene held open: names this opening of it. A new one starts from the scene's storage. */
  opening?: string;
}): void {
  let seed = 1;
  // mulberry32
  Math.random = () => {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  delete (window as any).RTCPeerConnection;
  delete (window as any).webkitRTCPeerConnection;
  window.open = () => null;
  if (location.origin !== origin) return;
  const mark = opening ?? '1';
  // A page that clears its storage keeps the mark, or its next load would pass for a new opening.
  const clear = Storage.prototype.clear;
  Storage.prototype.clear = function () {
    clear.call(this);
    if (this === sessionStorage) sessionStorage.setItem('__sherlo', mark);
  };
  // Once an opening, so a page loaded again keeps what it has itself changed since.
  if (sessionStorage.getItem('__sherlo') === mark) return;
  if (opening) localStorage.clear();
  sessionStorage.clear();
  for (const [key, value] of Object.entries(storage.local)) localStorage.setItem(key, value);
  for (const [key, value] of Object.entries(storage.session)) sessionStorage.setItem(key, value);
}

/** The picture of a page that no longer gives one. */
async function blankPicture(browser: Browser, target: WebTarget): Promise<Buffer> {
  const page = await browser.newPage(WEB_DEVICES[target]);
  try {
    return await page.screenshot();
  } finally {
    await page.close();
  }
}

/** Draws a scene in a context of its own. A fault of the scene is told, never thrown. */
export async function drawWebScene(
  browser: Browser,
  { siteDir, scene, target }: { siteDir: string; scene: WebScene; target: WebTarget }
): Promise<DrawnScene> {
  const context = await browser.newContext({
    ...WEB_DEVICES[target],
    ...BROWSER_SETTINGS,
    acceptDownloads: false,
    // Routes do not see everything a page sends (a worker's WebSocket, WebTransport): whatever they
    // miss goes to a proxy that is not there. Playwright sends loopback addresses through it too.
    proxy: { server: 'http://127.0.0.1:1' },
  });
  try {
    const storages = scene.mocks.filter((mock) => mock.kind === 'storage');
    const requests = scene.mocks.filter((mock) => mock.kind === 'request');
    const clock = scene.mocks.find((mock) => mock.kind === 'clock');
    await context.clock.setFixedTime(new Date(clock?.now ?? DEFAULT_NOW));
    await context.addInitScript(preparePage, {
      origin: SITE_ORIGIN,
      storage: {
        local: Object.assign({}, ...storages.map((mock) => mock.local)),
        session: Object.assign({}, ...storages.map((mock) => mock.session)),
      },
    });
    const cookies = storages.flatMap((mock) => mock.cookies);
    if (cookies.length > 0) {
      const domain = new URL(SITE_ORIGIN).hostname;
      await context.addCookies(cookies.map((cookie) => ({ ...cookie, domain })));
    }

    const page = await context.newPage();
    context.on('page', (other) => void other.close().catch(() => {}));
    await context.routeWebSocket(/.*/, (socket) => void socket.close());

    let unmocked: string | undefined;
    await context.route('**/*', async (route) => {
      const request = route.request();
      // The context can close while an answer is on its way.
      const gone = () => {};
      if (!isOwnRequest(request, page)) return route.abort().catch(gone);
      const mock = requests.find((each) => matches(each, request));
      if (mock) return answer(route, mock).catch(gone);
      const url = new URL(request.url());
      if (url.origin === SITE_ORIGIN && ['GET', 'HEAD'].includes(request.method())) {
        const path = siteFile(siteDir, url.pathname, request.isNavigationRequest());
        // A scene's own page is text we wrote ourselves: the browser is not to guess how.
        const contentType = url.pathname.startsWith(`/${PAGES}/`)
          ? 'text/html; charset=utf-8'
          : undefined;
        if (path) return route.fulfill({ path, contentType }).catch(gone);
      }
      if (url.pathname === '/favicon.ico') return route.fulfill({ status: 404 }).catch(gone);
      unmocked ??= unmockedMessage(request);
      return route.abort().catch(gone);
    });

    const screen = pageScreen(context, () => page, {
      address: `${SITE_ORIGIN}${scene.open}`,
      base: `${SITE_ORIGIN}/`,
      fullPage: false,
      check: () => {
        if (unmocked) throw new Error(unmocked);
      },
    });

    const pageErrors = () => screen.pageErrors.map((each) => withoutTyped(each, scene.play));
    let kind: SceneError['kind'] = 'page-failed';
    let firstScreen: Captured | undefined;
    try {
      const endBy = Date.now() + SCENE_MS;
      firstScreen = await within(
        SCENE_MS + GRACE_MS,
        (async () => {
          await screen.load();
          return playToPicture(
            screen,
            scene,
            (phase) => {
              kind = phase === 'play' ? 'play-failed' : 'never-ready';
            },
            endBy
          );
        })(),
        `the scene took over ${SCENE_MS} ms`
      );
      const { picture, ...read } = await within(
        LONG_PAGE_MS + GRACE_MS,
        longPageOf(page, screen, firstScreen, {
          viewport: WEB_DEVICES[target].viewport,
          scale: WEB_DEVICES[target].deviceScaleFactor,
          disableScrollCapture: scene.disableScrollCapture,
          waitsForRequests: ruleOf(scene.ready).requestsIdle !== false,
          endBy: Date.now() + LONG_PAGE_MS,
        }),
        `the scene took over ${LONG_PAGE_MS} ms for the page below its first screen`
      );
      return { png: picture, ...read, pageErrors: pageErrors() };
    } catch (thrown) {
      const error: SceneError = unmocked
        ? { kind: 'unmocked-request', message: unmocked }
        : { kind, message: withoutTyped(messageOf(thrown), scene.play) };
      // One that failed on the way down its page is shown as it was before, at the top.
      const png =
        firstScreen?.picture ?? (await screen.picture().catch(() => blankPicture(browser, target)));
      const words = firstScreen?.words ?? (await screen.words().catch(() => undefined));
      return { png, error, words, pageErrors: pageErrors() };
    }
  } finally {
    await within(5_000, context.close(), 'the page does not close').catch(() => {});
  }
}
