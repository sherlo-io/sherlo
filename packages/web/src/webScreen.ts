// The browser of a local capture, and the screen of a scene whose given parts serve its address.
import { createRequire } from 'node:module';
import { type Browser, chromium } from 'playwright-core';
import { WEB_DEVICES, type WebTarget } from './drawWebScene.js';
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

/** One for the whole process, until `closeBrowser`. */
let launched: Promise<Browser> | undefined;

export function launchBrowser(): Promise<Browser> {
  // Signals are the capture's to handle: the given parts must stop before the process ends.
  launched ??= chromium
    .launch({ handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false })
    .catch((thrown) => {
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

export async function closeBrowser(): Promise<void> {
  const browser = launched;
  launched = undefined;
  await (await browser)?.close();
}

/** A screen for `address`, in a context of its own. */
export async function openScreen(browser: Browser, address: string): Promise<Screen> {
  const { host } = new URL(address);
  const context = await browser.newContext({
    viewport: WEB_DEVICES.desktop.viewport,
    deviceScaleFactor: WEB_DEVICES.desktop.deviceScaleFactor,
    locale: 'en-US',
    timezoneId: 'UTC',
    colorScheme: 'light',
    reducedMotion: 'reduce',
  });

  let fault: string | undefined;
  context.on('request', (request) => {
    const url = new URL(request.url());
    if (!/^https?:$/.test(url.protocol)) return;
    if (url.host !== host) {
      fault ??= `the page asked a host that is not the address's: ${url.host}`;
    } else if (request.method() !== 'GET') {
      fault ??= `the page sent a request that is not GET: ${request.method()} ${url.pathname}`;
    }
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
