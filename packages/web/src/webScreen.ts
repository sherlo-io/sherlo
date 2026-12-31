// The browser of a local capture, and the screen of a scene whose given parts serve its address.
import { createRequire } from 'node:module';
import { type Browser, chromium, type Request } from 'playwright-core';
import { BROWSER_SETTINGS, WEB_DEVICES, type WebTarget } from './drawWebScene.js';
import { pageScreen, type Screen } from './pageScreen.js';

export type WebDevice = {
  browser: 'chromium';
  browserVersion: string;
  screenWidth: number;
  screenHeight: number;
  scale: number;
};

const { version } = createRequire(import.meta.url)('playwright-core/package.json');

/** Names the version: another one installs another Chromium, and the capture would still find none. */
const NOT_INSTALLED = `Chromium is not installed. Run: npx playwright-core@${version} install --only-shell chromium`;

/** Signals are the command's to handle: it must stop its own parts before the process ends. */
const NO_SIGNALS = { handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false };

/**
 * A part drawn again over an old one comes out a shade off, so each part is drawn whole. Chromium
 * draws a page in squares, and a big blurred shape shows a thin dark line where two of them meet:
 * a square larger than the longest picture has no such edge. The cloud's browser gets the same.
 */
const DRAWING_ARGS = [
  '--disable-partial-raster',
  '--default-tile-width=16384',
  '--default-tile-height=16384',
  '--max-untiled-layer-width=16384',
  '--max-untiled-layer-height=16384',
];

/** One for the whole process, until `closeBrowser`. */
let launched: Promise<Browser> | undefined;

export function launchBrowser(): Promise<Browser> {
  launched ??= chromium.launch({ args: DRAWING_ARGS, ...NO_SIGNALS }).catch((thrown) => {
    launched = undefined;
    throw /Executable doesn't exist/.test(String(thrown)) ? new Error(NOT_INSTALLED) : thrown;
  });
  return launched;
}

export const deviceOf = (browser: Browser, target: WebTarget = 'desktop'): WebDevice => {
  const { viewport, deviceScaleFactor } = WEB_DEVICES[target];
  return {
    browser: 'chromium',
    browserVersion: browser.version(),
    screenWidth: viewport.width,
    screenHeight: viewport.height,
    scale: deviceScaleFactor,
  };
};

/**
 * A browser of its own with a window on the desktop (none when `headless`, for tests):
 * Playwright's Chromium, or else the installed Google Chrome.
 */
export async function launchWindow(headless: boolean): Promise<Browser> {
  const options = { ...NO_SIGNALS, headless, args: ['--window-size=1280,880', ...DRAWING_ARGS] };
  try {
    return await chromium.launch(options);
  } catch (thrown) {
    if (!/Executable doesn't exist/.test(String(thrown))) throw thrown;
    return await chromium.launch({ ...options, channel: 'chrome' }).catch(() => {
      throw new Error(
        `No browser to open. Run: npx playwright-core@${version} install chromium (or install Google Chrome)`
      );
    });
  }
}

export async function closeBrowser(): Promise<void> {
  const browser = launched;
  launched = undefined;
  await (await browser)?.close();
}

/** What a proxy is told to leave alone: a host written without its port means every port. */
export function hostAndPort(address: string | URL): string {
  const { protocol, hostname, port } = new URL(address);
  return `${hostname}:${port || (/^(https|wss):$/.test(protocol) ? 443 : 80)}`;
}

/** A screen for `address`, in a context of its own. */
export async function openScreen(browser: Browser, address: string): Promise<Screen> {
  const { host } = new URL(address);
  const context = await browser.newContext({
    ...WEB_DEVICES.desktop,
    ...BROWSER_SETTINGS,
    // Routes do not see everything a page sends (a redirect, a worker's WebSocket): what goes to
    // another host goes to a proxy that is not there. The last rule wins, so the host comes last.
    proxy: { server: 'http://127.0.0.1:1', bypass: `<-loopback>,${hostAndPort(address)}` },
  });

  const faultOf = (request: Request): string | undefined => {
    const url = new URL(request.url());
    if (!/^https?:$/.test(url.protocol)) return undefined;
    if (url.host !== host) return `the page asked a host that is not the address's: ${url.host}`;
    if (['GET', 'HEAD'].includes(request.method())) return undefined;
    return `the page sent a request that is not GET: ${request.method()} ${url.pathname}`;
  };
  let fault: string | undefined;
  // Told here, not in the route: a redirect never gets there.
  context.on('request', (request) => {
    fault ??= faultOf(request);
  });
  await context.route('**/*', (route) => {
    const sent = faultOf(route.request()) ? route.abort() : route.continue();
    // The context can close while the request is held.
    return sent.catch(() => {});
  });

  await context.newPage();

  // The newest open tab is the screen, asked again each time: a link may open a new one.
  return pageScreen(context, () => context.pages().at(-1)!, {
    address,
    fullPage: true,
    check: () => {
      if (fault) throw new Error(fault);
    },
  });
}
