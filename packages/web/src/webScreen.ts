// The browser a web scene runs in. No other file knows it.
import { type Browser, chromium, type ElementHandle } from 'playwright-core';
import { type Line, readPage } from './readWords.js';
import type { Target } from './scenes.js';
import { within } from './within.js';

const STEP_MS = 5_000;
const NAVIGATION_MS = 30_000;
/** How long no request is in flight before the requests count as idle. */
const IDLE_MS = 500;
const PICTURE_TRIES = 5;
/** How long a settled page's picture has been the same, and the most a page is given to settle. */
const REST_MS = 1_000;
const SETTLE_MS = 5_000;
const POLL_MS = 100;
const SCREEN = { width: 1280, height: 800 };
const SCALE = 1;

export type WebDevice = {
  browser: 'chromium';
  browserVersion: string;
  screenWidth: number;
  screenHeight: number;
  scale: number;
};

/** One match of a target, as a step acts on it. */
export interface Found {
  tap(): Promise<void>;
  longPress(): Promise<void>;
  type(text: string): Promise<void>;
  swipe(direction: 'left' | 'right' | 'up' | 'down'): Promise<void>;
}

export interface Screen {
  /** The messages of the errors the page threw and did not catch, so far. */
  pageErrors: string[];
  /** Opens the address. */
  load(): Promise<void>;
  /** The visible matches of a target, in the order `index` counts them. */
  find(target: Exclude<Target, string>): Promise<Found[]>;
  open(path: string): Promise<void>;
  /** Throws once the page did something a scene does not allow. */
  check(): void;
  requestsIdle(): boolean;
  /** Starts the requests' quiet period again: what a step asks for may come a moment later. */
  restartIdle(): void;
  /**
   * Waits until the requests are idle and the picture has been the same for a second. A page
   * that never rests is left as it is after five seconds.
   */
  settle(): Promise<void>;
  picture(): Promise<Buffer>;
  words(): Promise<string[]>;
  /** Waits for two pictures in a row with the same bytes, then reads the words. */
  capture(): Promise<{ picture: Buffer; words: string[] }>;
  close(): Promise<void>;
}

/** One for the whole process, until `closeBrowser`. */
let launched: Promise<Browser> | undefined;

export function launchBrowser(): Promise<Browser> {
  // Signals are the capture's to handle: the given parts must stop before the process ends.
  launched ??= chromium
    .launch({ handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false })
    .catch((thrown) => {
      launched = undefined;
      throw thrown;
    });
  return launched;
}

export const deviceOf = (browser: Browser): WebDevice => ({
  browser: 'chromium',
  browserVersion: browser.version(),
  screenWidth: SCREEN.width,
  screenHeight: SCREEN.height,
  scale: SCALE,
});

/** For the calls Playwright puts no time limit on: a page stuck in a loop never answers them. */
const answered = <Value>(work: Promise<Value>): Promise<Value> =>
  within(STEP_MS, work, `the page did not answer within ${STEP_MS} ms`);

export async function closeBrowser(): Promise<void> {
  const browser = launched;
  launched = undefined;
  await (await browser)?.close();
}

/** A screen for `address`, in a context of its own. */
export async function openScreen(browser: Browser, address: string): Promise<Screen> {
  const { host } = new URL(address);
  const context = await browser.newContext({
    viewport: SCREEN,
    deviceScaleFactor: SCALE,
    locale: 'en-US',
    timezoneId: 'UTC',
    colorScheme: 'light',
    reducedMotion: 'reduce',
  });
  context.setDefaultTimeout(STEP_MS);
  context.setDefaultNavigationTimeout(NAVIGATION_MS);

  let fault: string | undefined;
  const pageErrors: string[] = [];
  const inFlight = new Set<unknown>();
  let quietSince = Date.now();
  const settled = (request: unknown): void => {
    inFlight.delete(request);
    quietSince = Date.now();
  };
  context.on('request', (request) => {
    const url = new URL(request.url());
    if (!/^https?:$/.test(url.protocol)) return;
    inFlight.add(request);
    quietSince = Date.now();
    if (url.host !== host) {
      fault ??= `the page asked a host that is not the address's: ${url.host}`;
    } else if (request.method() !== 'GET') {
      fault ??= `the page sent a request that is not GET: ${request.method()} ${url.pathname}`;
    }
  });
  context.on('requestfinished', settled);
  context.on('requestfailed', settled);
  context.on('weberror', (error) => {
    pageErrors.push(error.error().message);
  });

  await context.newPage();

  // The newest open tab is the screen, asked again each time: a link may open a new one.
  const tab = () => context.pages().at(-1)!;
  const requestsIdle = () => inFlight.size === 0 && Date.now() - quietSince >= IDLE_MS;
  const picture = (): Promise<Buffer> =>
    tab().screenshot({ fullPage: true, animations: 'disabled', caret: 'hide' });
  const words = async (): Promise<string[]> =>
    ((await answered(tab().evaluate(readPage, 'lines' as const))) as Line[]).map(
      (line) => line.text
    );

  const foundOf = (element: ElementHandle<HTMLElement>): Found => {
    const pressAtCentre = async () => {
      await element.scrollIntoViewIfNeeded();
      const box = (await element.boundingBox())!;
      const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      const { mouse } = tab();
      await mouse.move(centre.x, centre.y);
      await mouse.down();
      return { box, centre, mouse };
    };
    return {
      tap: () => element.click(),
      type: (text) => element.fill(text),
      longPress: () =>
        answered(
          (async () => {
            const { mouse } = await pressAtCentre();
            await tab().waitForTimeout(600);
            await mouse.up();
          })()
        ),
      swipe: (direction) =>
        answered(
          (async () => {
            const { box, centre, mouse } = await pressAtCentre();
            const edges = {
              left: { x: box.x + 1, y: centre.y },
              right: { x: box.x + box.width - 1, y: centre.y },
              up: { x: centre.x, y: box.y + 1 },
              down: { x: centre.x, y: box.y + box.height - 1 },
            };
            await mouse.move(edges[direction].x, edges[direction].y, { steps: 10 });
            await mouse.up();
          })()
        ),
    };
  };

  return {
    pageErrors,
    load: async () => {
      await tab().goto(address);
    },
    find: async (target) => {
      const list = await answered(tab().evaluateHandle(readPage, target));
      const entries = [...(await answered(list.getProperties())).values()];
      await answered(list.dispose());
      return entries.map((entry) => foundOf(entry.asElement() as ElementHandle<HTMLElement>));
    },
    open: async (path) => {
      const below = new URL(path.replace(/^\//, ''), address.replace(/\/?$/, '/'));
      await tab().goto(below.href);
    },
    check: () => {
      if (fault) throw new Error(fault);
    },
    requestsIdle,
    restartIdle: () => {
      quietSince = Date.now();
    },
    settle: async () => {
      const deadline = Date.now() + SETTLE_MS;
      let last: Buffer | undefined;
      let sameSince = Date.now();
      while (Date.now() < deadline) {
        // No picture can be taken of a page that is just being replaced.
        const now = await picture().catch(() => undefined);
        if (!now || !last?.equals(now)) sameSince = Date.now();
        else if (requestsIdle() && Date.now() - sameSince >= REST_MS) return;
        last = now;
        await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      }
    },
    picture,
    words,
    capture: async () => {
      let before = await picture();
      for (let taken = 1; taken < PICTURE_TRIES; taken += 1) {
        const now = await picture();
        if (now.equals(before)) return { picture: now, words: await words() };
        before = now;
      }
      throw new Error('The screen does not come to rest');
    },
    close: () => context.close(),
  };
}
