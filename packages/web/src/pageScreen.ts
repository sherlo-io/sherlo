// A scene's screen over a browser's page: what its steps and ready rules act on.
import type { BrowserContext, ElementHandle, Page } from 'playwright-core';
import { inPage } from './pageWalk.js';
import { type Area, pictureDifference } from './pictureDifference.js';
import { type InspectorData, readTree } from './readTree.js';
import { type Line, readPage } from './readWords.js';
import type { Target } from './scenes.js';
import { within } from './within.js';

const STEP_MS = 5_000;
const NAVIGATION_MS = 30_000;
/** The most a frame inside the page is waited for before a picture. */
const FRAME_MS = 200;
/** How long no request is in flight before the requests count as idle. */
const IDLE_MS = 500;
/** One picture: a machine with no graphics card draws a large page of blurs and blends slowly. */
const PICTURE_MS = 15_000;
/** A screen still changing is given up on after this many pictures and this long, both. */
const PICTURE_TRIES = 5;
const CAPTURE_MS = 8_000;
/** How far past `endBy` a try may still end: the scene is cut off soon after, with no reason told. */
const LATE_MS = 1_500;
/** How long a settled page's picture has been the same, and the most a page is given to settle. */
const REST_MS = 1_000;
const SETTLE_MS = 5_000;
const POLL_MS = 100;
/** The most the page's tree is waited for: the picture stands without it. */
const TREE_MS = 1_000;

/** One match of a target, as a step acts on it. */
export interface Found {
  tap(): Promise<void>;
  longPress(): Promise<void>;
  type(text: string): Promise<void>;
  swipe(direction: 'left' | 'right' | 'up' | 'down'): Promise<void>;
}

/** Of a screen that went on changing; a screen come to rest has neither. */
export type Movement = {
  hasMovingElement?: true;
  /** Where its last two pictures differ, in the picture's pixels. */
  movingArea?: Area;
};

/**
 * A screen's last picture. The tree is of that very picture when the screen came to rest, of the
 * moment after it when it moves, and none when it could not be read.
 */
export type Captured = {
  picture: Buffer;
  words: string[];
  inspectorData?: InspectorData;
} & Movement;

/** The first `height` CSS pixels of the page as one picture, however short the screen is. */
export type Tall = {
  height: number;
  /** Already known never to rest: two pictures are enough to tell where it moves. */
  isMoving: boolean;
};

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
  /** For a tab that was replaced: what it still asked for may never be reported as over. */
  forgetRequests(): void;
  /**
   * Waits until the requests are idle and the picture has been the same for a second. A page
   * that never rests is left as it is after five seconds.
   */
  settle(): Promise<void>;
  picture(): Promise<Buffer>;
  words(): Promise<string[]>;
  /**
   * Waits for two pictures in a row with the same bytes, then reads the page. A screen that went
   * on changing for eight seconds, or until `endBy`, gives its last picture and where it moves;
   * sooner when pictures are so slow that one more would come too late.
   */
  capture(endBy?: number, tall?: Tall): Promise<Captured>;
  close(): Promise<void>;
}

/**
 * Holds each endless animation an SVG makes by itself (a spinner) at the same moment for every
 * picture: Playwright's `animations: 'disabled'` stops only those of CSS and of scripts. One that
 * ends is left to end. Runs in the page, so it is whole in itself.
 */
function holdSvgAnimations(): void {
  // A minute in, what plays once beside a spinner is over.
  const HELD_AT_SECONDS = 60;
  const ENDLESS = '[repeatCount="indefinite"], [repeatDur="indefinite"], [begin*=".end"]';
  const holdIn = (root: Document | ShadowRoot): void => {
    // A drawing shown with `use` runs on the clock of the svg that shows it.
    const showsEndless = (use: SVGUseElement): boolean => {
      const shown = root.getElementById(use.href.baseVal.replace(/^#/, ''));
      return !!shown && (shown.matches(ENDLESS) || !!shown.querySelector(ENDLESS));
    };
    // Each svg has a clock of its own, one inside another svg too.
    for (const svg of root.querySelectorAll('svg')) {
      if (!svg.querySelector(ENDLESS) && ![...svg.querySelectorAll('use')].some(showsEndless)) {
        continue;
      }
      // Set again, the same moment is drawn anew, a shade off here and there.
      if (svg.animationsPaused() && svg.getCurrentTime() === HELD_AT_SECONDS) continue;
      svg.pauseAnimations();
      svg.setCurrentTime(HELD_AT_SECONDS);
    }
    for (const element of root.querySelectorAll('*')) {
      if (element.shadowRoot) holdIn(element.shadowRoot);
    }
  };
  holdIn(document);
}

/** For the calls Playwright puts no time limit on: a page stuck in a loop never answers them. */
const answered = <Value>(work: Promise<Value>): Promise<Value> =>
  within(STEP_MS, work, `the page did not answer within ${STEP_MS} ms`);

/** Call it before the page loads: it counts the context's requests from here on. */
export function pageScreen(
  context: BrowserContext,
  tab: () => Page,
  {
    address,
    base = address,
    fullPage,
    check,
  }: {
    address: string;
    /** What the path of an `open` step is below. */
    base?: string;
    /** The whole page, or the viewport only. */
    fullPage: boolean;
    check: () => void;
  }
): Screen {
  context.setDefaultTimeout(STEP_MS);
  context.setDefaultNavigationTimeout(NAVIGATION_MS);

  const pageErrors: string[] = [];
  const inFlight = new Set<unknown>();
  let quietSince = Date.now();
  const settled = (request: unknown): void => {
    inFlight.delete(request);
    quietSince = Date.now();
  };
  context.on('request', (request) => {
    if (!/^https?:/.test(request.url())) return;
    inFlight.add(request);
    quietSince = Date.now();
  });
  context.on('requestfinished', settled);
  context.on('requestfailed', settled);
  context.on('weberror', (error) => {
    pageErrors.push(error.error().message);
  });

  const requestsIdle = () => inFlight.size === 0 && Date.now() - quietSince >= IDLE_MS;
  const picture = async (tall?: Tall): Promise<Buffer> => {
    const page = tab();
    // A frame can go away while it is asked, and a lazy one far below never answers: nothing of
    // it is loaded.
    const held = page.frames().map((frame) => {
      const holding = frame.evaluate(holdSvgAnimations).catch(() => {});
      return frame === page.mainFrame()
        ? answered(holding)
        : within(FRAME_MS, holding, 'the frame did not answer').catch(() => {});
    });
    await Promise.all(held);
    return tab().screenshot({
      fullPage: fullPage || !!tall,
      ...(tall && {
        clip: { x: 0, y: 0, width: tab().viewportSize()!.width, height: tall.height },
      }),
      animations: 'disabled',
      caret: 'hide',
      timeout: PICTURE_MS,
    });
  };
  const words = async (): Promise<string[]> =>
    (await answered(tab().evaluate<Line[]>(inPage(readPage, 'lines')))).map((line) => line.text);
  const treeOf = async (
    taken: Buffer,
    ms: number,
    isWholePage: boolean
  ): Promise<InspectorData | undefined> => {
    try {
      // A png's width and height, from its header.
      const size = { width: taken.readUInt32BE(16), height: taken.readUInt32BE(20) };
      const ask = { ...size, fullPage: isWholePage };
      const read = tab().evaluate<InspectorData>(inPage(readTree, ask));
      return await within(ms, read, 'the tree is read too slowly');
    } catch {
      return undefined;
    }
  };

  /** Playwright clicks an element of a frame at the right place only by a handle of that frame. */
  const inItsFrame = async (
    element: ElementHandle<HTMLElement>
  ): Promise<ElementHandle<HTMLElement>> => {
    const frame = await element.ownerFrame();
    if (!frame || frame === tab().mainFrame()) return element;
    const own = await frame.evaluateHandle((same) => same, element);
    return own.asElement() as ElementHandle<HTMLElement>;
  };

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
      const list = await answered(tab().evaluateHandle(inPage(readPage, target)));
      const entries = [...(await answered(list.getProperties())).values()];
      await answered(list.dispose());
      const elements = entries.map((entry) => entry.asElement() as ElementHandle<HTMLElement>);
      return (await answered(Promise.all(elements.map(inItsFrame)))).map(foundOf);
    },
    open: async (path) => {
      const below = new URL(path.replace(/^\//, ''), base.replace(/\/?$/, '/'));
      await tab().goto(below.href);
    },
    check,
    requestsIdle,
    restartIdle: () => {
      quietSince = Date.now();
    },
    forgetRequests: () => inFlight.clear(),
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
    picture: () => picture(),
    words,
    capture: async (endBy = Infinity, tall) => {
      const deadline = Math.min(Date.now() + CAPTURE_MS, endBy);
      let before = await picture(tall);
      for (let taken = 2; ; taken += 1) {
        const askedAt = Date.now();
        const now = await picture(tall);
        const atRest = now.equals(before);
        const oneMoreEndsAt = Date.now() + (Date.now() - askedAt);
        const enough = tall?.isMoving || (taken >= PICTURE_TRIES && Date.now() >= deadline);
        if (atRest || enough || oneMoreEndsAt >= endBy + LATE_MS) {
          const treeMs = Math.min(TREE_MS, endBy + LATE_MS - Date.now());
          // Asked for together, so the page gets no time to change between; the words go first.
          const [read, inspectorData] = await Promise.all([
            words(),
            treeOf(now, treeMs, fullPage || !!tall),
          ]);
          const movingArea = atRest ? undefined : pictureDifference(before, now);
          return {
            picture: now,
            words: read,
            ...(inspectorData && { inspectorData }),
            ...(movingArea && { hasMovingElement: true, movingArea }),
          };
        }
        before = now;
        await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      }
    },
    close: () => context.close(),
  };
}
