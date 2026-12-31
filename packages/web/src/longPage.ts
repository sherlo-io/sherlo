// A page taller than its screen: whether it is one, the walk down it that makes its parts load,
// and its one long picture.
import type { Page, Request } from 'playwright-core';
import type { Captured, Movement, Screen } from './pageScreen.js';
import { pictureDifference } from './pictureDifference.js';
import { within } from './within.js';

/** What a long page is given on top of the scene's own time, for the walk and the pictures. */
export const LONG_PAGE_MS = 20_000;
const MOST_SCREENS = 10;
/** A browser draws a longer picture with its end blank or repeated. */
const MOST_PIXELS = 16_382;
/** The most one request the walk started is waited for, and one wait of the walk takes in all. */
const REQUEST_MS = 3_000;
/**
 * How long after the last scroll and the last request the page counts as loaded: longer than the
 * half a second pages often hold back what a scroll asks for.
 */
const QUIET_MS = 750;
const POLL_MS = 50;
const STEP_MS = 5_000;
/** What the walk set off on the first screen may take this long to end; what changes later moves. */
const SETTLING_MS = 1_000;
/** A changed first screen that stays as it is this long was changed by the walk, not by itself. */
const STILL_MS = 6_000;
const PICTURE_POLL_MS = 100;

/** Of a page taller than its screen, under the names a phone's long pictures have. */
export type LongPicture = {
  isScrollable?: true;
  /** How many whole screens the picture holds. */
  scrollViewportCount?: number;
  /** The page goes on below the picture. */
  isTruncated?: boolean;
  /** The scene asked for one screen only. */
  hasDisabledScrollCapture?: true;
};

type Size = { width: number; height: number };

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Runs in the page, so it is whole in itself. */
function measurePage(width: number): { height: number; isLong: boolean } {
  const root = document.documentElement;
  const overflowOf = (element: Element): string => getComputedStyle(element).overflowY;
  // The browser gives the body's overflow to the window when the root sets none.
  const isBodys = overflowOf(root) === 'visible' && document.body;
  const overflow = overflowOf(isBodys ? document.body : root);
  const height = (document.scrollingElement ?? root).scrollHeight;
  const isLong =
    height > window.innerHeight &&
    !['hidden', 'clip'].includes(overflow) &&
    // A scene that scrolled its page shows that place, and one zoomed out has another scale.
    window.scrollY === 0 &&
    window.visualViewport!.scale === 1 &&
    window.innerWidth === width;
  return { height, isLong };
}

/** Runs in the page, so it is whole in itself. Two frames, so what looks for the scroll saw it. */
async function scrollPageTo(top: number): Promise<void> {
  window.scrollTo({ top, behavior: 'instant' });
  for (let frame = 0; frame < 2; frame += 1) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
}

const answered = <Value>(work: Promise<Value>): Promise<Value> =>
  within(STEP_MS, work, `the page did not answer within ${STEP_MS} ms`);

/** The requests a page starts from now on: what was open before is not the walk's to wait for. */
function watchRequests(page: Page) {
  const openSince = new Map<Request, number>();
  /** Of the last scroll, or the last start or end of a request. */
  let lastAt = Date.now();
  const started = (request: Request): void => {
    if (!/^https?:/.test(request.url())) return;
    lastAt = Date.now();
    openSince.set(request, lastAt);
  };
  const ended = (request: Request): void => {
    if (openSince.delete(request)) lastAt = Date.now();
  };
  page.on('request', started);
  page.on('requestfinished', ended);
  page.on('requestfailed', ended);

  return {
    scrolled: () => {
      lastAt = Date.now();
    },
    /** One held open is not waited out. */
    isAnyOpen: () => [...openSince.values()].some((since) => Date.now() - since < REQUEST_MS),
    isQuiet: () => Date.now() - lastAt >= QUIET_MS,
    stop: () => {
      page.off('request', started);
      page.off('requestfinished', ended);
      page.off('requestfailed', ended);
    },
  };
}

async function waitUntil(isOver: () => boolean | Promise<boolean>): Promise<void> {
  const deadline = Date.now() + REQUEST_MS;
  while (!(await isOver()) && Date.now() < deadline) await sleep(POLL_MS);
}

/** Down to the page's end or to `most`, one screen at a time, and back to the top. */
async function walkDown(
  page: Page,
  { width, height }: Size,
  most: number,
  waitsForRequests: boolean
): Promise<void> {
  const requests = watchRequests(page);
  const isLoaded = () => !requests.isAnyOpen() && requests.isQuiet();
  const scrollTo = async (to: number): Promise<void> => {
    await answered(page.evaluate(scrollPageTo, to));
    requests.scrolled();
  };
  let top = 0;
  // Asked anew each time: a list may have grown.
  const goesOn = async (): Promise<boolean> => {
    const end = (await answered(page.evaluate(measurePage, width))).height;
    return top + height < Math.min(end, most);
  };
  try {
    while (await goesOn()) {
      top += height;
      await scrollTo(top);
      if (!waitsForRequests) continue;
      await waitUntil(() => !requests.isAnyOpen());
      // The end may move on: a page asks a moment after the scroll, and draws one after the answer.
      await waitUntil(async () => (await goesOn()) || isLoaded());
    }
    await scrollTo(0);
    // This is a scroll too: what it sets off is not to come while the pictures are taken.
    if (waitsForRequests) await waitUntil(isLoaded);
  } finally {
    requests.stop();
  }
}

/** What changed the first screen since `before`; a `Movement` when it goes on changing by itself. */
async function changeSince(before: Buffer, screen: Screen): Promise<'none' | 'walk' | Movement> {
  const startedAt = Date.now();
  let last = await screen.picture();
  let stillSince = Date.now();
  while (!last.equals(before)) {
    if (Date.now() - stillSince >= STILL_MS) return 'walk';
    await sleep(PICTURE_POLL_MS);
    const now = await screen.picture();
    if (!now.equals(last) && !now.equals(before)) {
      stillSince = Date.now();
      if (stillSince - startedAt >= SETTLING_MS) {
        return { hasMovingElement: true, movingArea: pictureDifference(last, now) };
      }
    }
    last = now;
  }
  return 'none';
}

/**
 * The long picture of a page taller than its screen, and what is read with it. Any other page
 * keeps `seen`, its one-screen capture, and so does a page whose first screen the walk changed: a
 * long picture would show a state the scene did not ask for.
 */
export async function longPageOf(
  page: Page,
  screen: Screen,
  seen: Captured,
  {
    viewport,
    scale,
    disableScrollCapture,
    waitsForRequests,
    endBy,
  }: {
    viewport: Size;
    scale: number;
    disableScrollCapture?: boolean;
    /** Not of a scene that is ready with requests still open: its page may never stop asking. */
    waitsForRequests: boolean;
    endBy: number;
  }
): Promise<Captured & LongPicture> {
  const measured = () => answered(page.evaluate(measurePage, viewport.width));
  if (!(await measured()).isLong) return seen;
  if (disableScrollCapture) return { ...seen, isScrollable: true, hasDisabledScrollCapture: true };

  // Whole screens, so a picture that is cut ends where a screen does.
  const screens = Math.min(MOST_SCREENS, Math.floor(MOST_PIXELS / (viewport.height * scale)));
  const most = screens * viewport.height;
  await walkDown(page, viewport, most, waitsForRequests);
  screen.check();
  // One that never rested differs from itself, so it proves nothing about the walk. Nor does one
  // that still moves and only by luck had two equal pictures before.
  let { hasMovingElement, movingArea } = seen;
  if (!hasMovingElement) {
    const change = await changeSince(seen.picture, screen);
    screen.check();
    if (change === 'walk') return seen;
    if (change !== 'none') ({ hasMovingElement, movingArea } = change);
  }

  // Held from here on: a page that grows while it is drawn would never give two equal pictures.
  const { height } = await measured();
  const tall = Math.max(viewport.height, Math.min(height, most));
  const drawn = await screen.capture(endBy, { height: tall, isMoving: !!hasMovingElement });
  screen.check();
  return {
    ...(hasMovingElement && { hasMovingElement, movingArea }),
    ...drawn,
    isScrollable: true,
    scrollViewportCount: Math.max(1, Math.floor(tall / viewport.height)),
    isTruncated: height > most,
  };
}
