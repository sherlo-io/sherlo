// The browser of a local capture, and the device its pictures are of.
import { createRequire } from 'node:module';
import { type Browser, chromium } from 'playwright-core';
import { WEB_DEVICES, type WebTarget, type WebTheme } from './drawWebScene.js';

export type WebDevice = {
  browser: 'chromium';
  browserVersion: string;
  screenWidth: number;
  screenHeight: number;
  scale: number;
  /** Light when missing. */
  theme?: WebTheme;
  /** Like "pl_PL"; "en_US" when missing. */
  locale?: string;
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

export const deviceOf = (
  browser: Browser,
  target: WebTarget = 'desktop',
  { theme, locale }: Pick<WebDevice, 'theme' | 'locale'> = {}
): WebDevice => {
  const { viewport, deviceScaleFactor } = WEB_DEVICES[target];
  return {
    browser: 'chromium',
    browserVersion: browser.version(),
    screenWidth: viewport.width,
    screenHeight: viewport.height,
    scale: deviceScaleFactor,
    ...(theme && { theme }),
    ...(locale && { locale }),
  };
};

/**
 * A headless browser of its own for a scene held open: Playwright's Chromium, or else the
 * installed Google Chrome. It draws two dots to the pixel, else a phone's streamed picture is blurry.
 */
export async function launchStreamBrowser(): Promise<Browser> {
  const options = { ...NO_SIGNALS, args: ['--force-device-scale-factor=2', ...DRAWING_ARGS] };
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
