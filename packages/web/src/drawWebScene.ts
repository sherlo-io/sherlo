// One scene drawn on a phone or a desktop, with its network, signed-in person and clock faked from
// outside the page. Exported as "@sherlo/web/draw": it takes playwright-core's types and Node
// modules only, so it can be packed alone.
import { readdirSync, readFileSync, statSync, type Stats } from 'node:fs';
import { dirname, extname, join, resolve, sep } from 'node:path';
import type { Browser } from 'playwright-core';
import { applyWebMocks, type SiteFile } from '../mocking-engine/web.js';
import {
  type Given,
  partsOf,
  playScene,
  ruleOf,
  type SceneEnding,
  WHERE_A_MOCK_GOES,
} from './builtIn/scenes/index.js';
import { messageOf, POLL_MS } from './builtIn/scenes/ready.js';
import { hidesTyped } from './builtIn/scenes/typedText.js';
import { keepPhoneWidth } from './keepPhoneWidth.js';
import { LONG_PAGE_MS, longPageOf, type LongPicture } from './longPage.js';
import { neverUsedIn, type PackedDifference } from './neverUsedIn.js';
import { letsRequestsOut, type PagePart, splitStorage, unpackPart } from './packedParts.js';
import {
  addressBelow,
  type Captured,
  elapsedMs,
  type Movement,
  pageScreen,
  sleep,
  type TextTreeAsk,
} from './pageScreen.js';
import type { InspectorData } from './readTree.js';
import { pageSaver } from './savePage.js';
import type { PlayStep, Ready } from './scenes.js';
import { takePicture } from './takePicture.js';
import { within } from './within.js';

/** Where the site folder is served. */
export const SITE_ORIGIN = 'https://site.test';
/** The folder of the site that holds the pages scenes make themselves. */
export const PAGES = '__sherlo';
/** All of one scene together: more than its ready rule alone may take. */
const SCENE_MS = 45_000;
/** Left for a step to say what it waited for before the scene is cut off. */
const GRACE_MS = 2_000;
/** Left for the other requests of a scene that failed on one, so that all of them are told. */
const LAST_REQUESTS_MS = 1_000;

/** The last two are terminals: what a command prints to a person, and what it gives an agent. */
export type WebTarget = 'mobile' | 'desktop' | 'person' | 'agent';
export type WebTheme = 'light' | 'dark';

/** Wide enough for the columns a terminal page has, its margins included. */
const TERMINAL = {
  viewport: { width: 880, height: 560 },
  deviceScaleFactor: 2,
  isMobile: false,
  hasTouch: false,
} as const;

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
  person: TERMINAL,
  agent: TERMINAL,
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

/** A scene as scenes.json holds it. */
export type WebScene = {
  id: string;
  /** "Screen/Scene" */
  name: string;
  /** The scenes file it is from, relative to the project; none in what an older version packed. */
  file?: string;
  /** A path on the site. */
  open: string;
  /** What the agent device opens instead, of a scene that shows a command's output. */
  openAsAgent?: string;
  given: Given<PagePart>;
  /**
   * What sets the scene apart, each with the places of its parts in `given`. One the page never
   * used fails the scene.
   */
  differences?: PackedDifference[];
  play: PlayStep[];
  ready: Ready;
  /** The Figma frame with the design of the screen. */
  figmaUrl?: string;
  /** One screen only, of a page taller than it too. */
  disableScrollCapture?: boolean;
};

export type SceneError = { kind: Exclude<SceneEnding, 'drawn'>; message: string };

export type UnmockedRequest = { address: string; method: string };

/** A text with the value of every query in it hidden, and whatever an address signs in with. */
export const withoutQueryValues = (text: string): string =>
  text
    .replace(/([?&#][^=&#?'"`\s]*=)[^&#'"`\s]+/g, '$1hidden')
    .replace(/(\/\/)[^/@\s'"`]+@/g, '$1hidden@');

/** The address of a request as it is told: a path of the site without the origin it is served on here. */
export const toldAddress = (url: string, hide: (text: string) => string): string =>
  hide(withoutQueryValues(url.startsWith(`${SITE_ORIGIN}/`) ? url.slice(SITE_ORIGIN.length) : url));

/** The engine knows no scenes folder: its advice to add a mock gets the place of that mock. */
export const withMocksPlace = (message: string): string =>
  message.endsWith(' for it to the scene.') ? `${message} ${WHERE_A_MOCK_GOES}` : message;

/** A typed text also as a text tree words it: spaces joined, quotes escaped, "+" in a query. */
const asInTextTree = (text: string): string[] => {
  const joined = text
    .replace(/[\u200b\u00ad]/g, '')
    .trim()
    .replace(/\s+/g, ' ');
  const quoted = JSON.stringify(joined).slice(1, -1);
  return [
    text,
    joined,
    quoted,
    joined.replace(/'/g, "''"),
    quoted.replace(/'/g, "''"),
    encodeURIComponent(joined).replace(/%20/g, '+'),
  ];
};

export type DrawnScene = {
  /**
   * The page down to a cap, or the whole page of a scene at an address; of a failed scene, one
   * screen.
   */
  png: Buffer;
  error?: SceneError;
  words?: string[];
  /** The page as a text tree, typed texts hidden; only when asked. */
  textTree?: string;
  /** Why the text tree asked for is missing. */
  textTreeProblem?: string;
  /** Of the picture; none of a failed scene, or when it could not be read in time. */
  inspectorData?: InspectorData;
  pageErrors: string[];
  /** What to mend in a scene that was drawn all the same, one sentence each. */
  warnings: string[];
  /** Every request no mock answered until the scene ended, each once, its query values hidden. */
  unmocked: UnmockedRequest[];
  /** The page as it stood in the picture, one html file; only when asked and it could be made. */
  savedPage?: string;
} & Movement &
  LongPicture;

/** The site a scene's page is on: a folder, or the address of a server that runs. */
export type Site = { siteDir: string } | { address: string };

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

/** A page a scene wrote itself, as the text it is: the browser is not to guess how to read it. */
export const ownPage = (body: string): SiteFile => ({
  body,
  contentType: 'text/html; charset=utf-8',
});

function answerOf(siteDir: string, pathname: string, navigation: boolean): SiteFile | undefined {
  const path = siteFile(siteDir, pathname, navigation);
  if (path === undefined) return undefined;
  return pathname.startsWith(`/${PAGES}/`) ? ownPage(readFileSync(path, 'utf8')) : { path };
}

/** What a proxy is told to leave alone: a host written without its port means every port. */
export function hostAndPort(address: string | URL): string {
  const { protocol, hostname, port } = new URL(address);
  return `${hostname}:${port || (/^(https|wss):$/.test(protocol) ? 443 : 80)}`;
}

/** Where the scene's page is, and what serves it. */
function placeOf(site: Site, open: string) {
  if ('siteDir' in site) {
    return {
      origin: SITE_ORIGIN,
      address: `${SITE_ORIGIN}${open}`,
      base: `${SITE_ORIGIN}/`,
      fullPage: false,
      siteFile: (path: string, navigation: boolean) => answerOf(site.siteDir, path, navigation),
    };
  }
  const { origin } = new URL(site.address);
  return {
    origin,
    address: open === '/' ? site.address : addressBelow(site.address, open),
    base: site.address,
    fullPage: true,
    siteFile: () => undefined,
    live: { devServerOrigin: origin },
    // The last rule wins, so the address comes last.
    bypass: `<-loopback>,${hostAndPort(site.address)}`,
  };
}

/** The picture of a page that no longer gives one. */
async function blankPicture(browser: Browser, target: WebTarget): Promise<Buffer> {
  const page = await browser.newPage(WEB_DEVICES[target]);
  try {
    return await takePicture(page);
  } finally {
    await page.close();
  }
}

/** Draws a scene in a context of its own. A fault of the scene is told, never thrown. */
export async function drawWebScene(
  browser: Browser,
  {
    scene,
    target,
    theme,
    locale,
    passthroughAllowed = false,
    savePage = false,
    textTree,
    ...site
  }: {
    scene: WebScene;
    target: WebTarget;
    /** Light when none is given. */
    theme?: WebTheme;
    /** Like "pl_PL"; "en_US" when none is given. */
    locale?: string;
    /** Whether a scene that asks for it may reach the real network. Never in a cloud run. */
    passthroughAllowed?: boolean;
    /** Whether the page is also kept as `savedPage`. */
    savePage?: boolean;
    textTree?: TextTreeAsk;
  } & Site
): Promise<DrawnScene> {
  const parts = partsOf(scene.given).map(unpackPart);
  const { declarations, storage } = splitStorage(parts);
  const {
    origin,
    address,
    base,
    fullPage,
    siteFile: fileOf,
    live,
    bypass,
  } = placeOf(site, target === 'agent' ? (scene.openAsAgent ?? scene.open) : scene.open);
  const letOut = passthroughAllowed && parts.some(letsRequestsOut);
  const context = await browser.newContext({
    ...WEB_DEVICES[target],
    ...BROWSER_SETTINGS,
    ...(theme && { colorScheme: theme }),
    ...(locale && { locale: locale.replaceAll('_', '-') }),
    acceptDownloads: false,
    // Routes do not see everything a page sends (a worker's WebSocket, WebTransport): whatever they
    // miss goes to a proxy that is not there. Playwright sends loopback addresses through it too.
    ...(!letOut && { proxy: { server: 'http://127.0.0.1:1', bypass } }),
  });
  try {
    if (WEB_DEVICES[target].isMobile) await keepPhoneWidth(context);
    const save = savePage ? pageSaver(context) : undefined;
    const page = await context.newPage();
    const hide = hidesTyped(scene.play);
    const hideInTree = hidesTyped(
      scene.play.flatMap((step) =>
        'type' in step
          ? asInTextTree(step.type.text).map((text) => ({ type: { testID: '', text } }))
          : []
      )
    );
    // The casts: set in callbacks only, these two would count as never set.
    let unmocked = undefined as string | undefined;
    const unanswered = new Map<string, UnmockedRequest>();
    const mocks = await applyWebMocks(context, () => declarations, {
      siteOrigin: () => origin,
      siteFile: fileOf,
      onUnmocked: ({ request: { method, url }, message }) => {
        unmocked ??= withMocksPlace(message);
        const address = toldAddress(url, hide);
        unanswered.set(`${method} ${address}`, { method, address });
      },
      storage: () => storage,
      passthroughAllowed,
      live,
    });
    const screen = pageScreen(context, () => page, {
      address,
      base,
      fullPage,
      mocks: () => mocks,
      unmocked: () => unmocked,
    });

    const warnings: string[] = [];
    /** What a throw means at this point of the scene. */
    let kind: SceneError['kind'] = 'page-failed';
    let error = undefined as SceneError | undefined;
    const drawn = async () => {
      const endBy = elapsedMs() + SCENE_MS;
      await screen.load();
      kind = 'never-ready';
      const played = await playScene(screen, scene, { endBy });
      warnings.push(...played.warnings);
      if (played.ending !== 'drawn') {
        error = { kind: played.ending, message: played.line! };
        return undefined;
      }
      return screen.capture(endBy, undefined, textTree);
    };
    const firstScreen = await within(
      SCENE_MS + GRACE_MS,
      drawn(),
      `the scene took over ${SCENE_MS} ms`
    ).catch((thrown) => {
      error ??= { kind, message: hide(messageOf(thrown)) };
    });
    let captured: (Captured & LongPicture) | void = firstScreen;
    // A scene at an address has its whole page in the picture already.
    if (firstScreen && unmocked === undefined && !fullPage) {
      kind = 'page-failed';
      const { viewport, deviceScaleFactor: scale } = WEB_DEVICES[target];
      captured = await within(
        LONG_PAGE_MS + GRACE_MS,
        longPageOf(page, screen, firstScreen, {
          viewport,
          scale,
          disableScrollCapture: scene.disableScrollCapture,
          waitsForRequests: ruleOf(scene.ready).requestsIdle !== false,
          endBy: elapsedMs() + LONG_PAGE_MS,
        }),
        `the scene took over ${LONG_PAGE_MS} ms for the page below its first screen`
      ).catch((thrown) => {
        error = { kind, message: hide(messageOf(thrown)) };
      });
    }
    // One made while the picture was taken counts too, and it says more than what it led to.
    if (unmocked !== undefined && error?.kind !== 'unmocked-request') {
      error = { kind: 'unmocked-request', message: hide(unmocked) };
    }
    if (unmocked !== undefined) {
      // The first one ends the scene at once: those sent beside it are still on their way.
      const deadline = elapsedMs() + LAST_REQUESTS_MS;
      while (screen.requests().inFlight.length > 0 && elapsedMs() < deadline) await sleep(POLL_MS);
    }
    if (captured && !error) {
      const unused = neverUsedIn(scene, parts, mocks);
      if (unused.length > 0) error = { kind: 'page-failed', message: unused.join('\n') };
    }

    // A scene that never got to its capture is pictured and read now, as it stands.
    const shot = firstScreen ?? {
      picture: await screen.picture().catch(() => blankPicture(browser, target)),
      words: await screen.words().catch(() => undefined),
      text: textTree && (await screen.textTree(textTree)),
    };
    // Of the first screen: the walk down a long page may change what it says.
    const { textTree: tree, textTreeProblem, textTreeWarning } = shot.text ?? {};
    if (textTreeWarning) warnings.push(textTreeWarning);
    const asText = {
      ...(tree !== undefined && { textTree: hideInTree(tree) }),
      ...(textTreeProblem && { textTreeProblem }),
    };

    const shown = (text: string) => withoutQueryValues(hide(text));
    const told = {
      pageErrors: screen.pageErrors.map(shown),
      warnings: warnings.map(shown),
      unmocked: [...unanswered.values()],
    };
    /** Asked once the picture is taken: saving is not to change it. */
    const kept = async () => {
      const savedPage = await save?.(page);
      return savedPage === undefined ? {} : { savedPage };
    };
    if (captured && !error) {
      const { picture, text, ...read } = captured;
      return { png: picture, ...read, ...asText, ...told, ...(await kept()) };
    }
    // One that failed on the way down its page is shown as it was before, at the top.
    const { picture: png, words } = shot;
    return { png, error, words, ...asText, ...told, ...(await kept()) };
  } finally {
    await within(5_000, context.close(), 'the page does not close').catch(() => {});
  }
}
