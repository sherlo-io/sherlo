// A scene's screen over a browser's page: what its steps and ready rules act on.
import type { BrowserContext, ElementHandle, Page } from 'playwright-core';
import type { WebMockRun } from '../mocking-engine/web.js';
import { matchedBy, type ViewName } from './builtIn/scenes/names.js';
import { LONG_PRESS_MS } from './builtIn/scenes/platformDifferences.js';
import { messageOf, POLL_MS, REQUESTS_QUIET_MS } from './builtIn/scenes/ready.js';
import type { FoundView, ReadyState, Screen } from './builtIn/scenes/screen.js';
import type { Direction } from './builtIn/scenes/types.js';
import { inPage } from './pageWalk.js';
import { type Area, pictureDifference } from './pictureDifference.js';
import { type InspectorData, readTree } from './readTree.js';
import { type Line, readPage } from './readWords.js';
import { pathProblem } from './scenes.js';
import { takePicture } from './takePicture.js';
import { within } from './within.js';

const STEP_MS = 5_000;
const NAVIGATION_MS = 30_000;
/** The most a frame inside the page is waited for before a picture. */
const FRAME_MS = 200;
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
/** The most the page's tree is waited for: the picture stands without it. */
const TREE_MS = 1_000;

/** An element, always one to act on: a page scrolls to it. */
interface PageView extends FoundView {
  element: ElementHandle<HTMLElement>;
}

/** Of a screen that went on changing; a screen come to rest has neither. */
export type Movement = {
  hasMovingElement?: true;
  /** Where its last two pictures differ, in the picture's pixels. */
  movingArea?: Area;
};

/** Asks for the page as a text tree: all of it, or the one element with the test id `area`. */
export type TextTreeAsk = { area?: string };

/** The tree as `locator.ariaSnapshot()` words it, or why there is none. */
export type TextTree = {
  textTree?: string;
  textTreeProblem?: string;
  /** Several elements had the test id asked for. */
  textTreeWarning?: string;
};

/**
 * A screen's last picture. The tree is of that very picture when the screen came to rest, of the
 * moment after it when it moves, and none when it could not be read.
 */
export type Captured = {
  picture: Buffer;
  words: string[];
  /** Only when asked. */
  text?: TextTree;
  inspectorData?: InspectorData;
} & Movement;

/** The first `height` CSS pixels of the page as one picture, however short the screen is. */
export type Tall = {
  height: number;
  /** Already known never to rest: two pictures are enough to tell where it moves. */
  isMoving: boolean;
};

export interface PageScreen extends Screen<PageView> {
  /** The messages of the errors the page threw and did not catch since `load`. */
  pageErrors: string[];
  /** Opens the scene's address; a window that stays open says which one it is now. */
  load(now?: string): Promise<void>;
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
  capture(endBy?: number, tall?: Tall, textTree?: TextTreeAsk): Promise<Captured>;
  /** The text tree of the page as it is now, for a screen whose capture was never reached. */
  textTree(ask: TextTreeAsk): Promise<TextTree>;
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

/** On a clock that no change of the machine's time moves. */
export const elapsedMs = (): number => performance.now();
export const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/** Where a scene's path is when what it opens is served at `base`, which may have a path itself. */
export const addressBelow = (base: string, path: string): string =>
  new URL(path.replace(/^\//, ''), base.replace(/\/?$/, '/')).href;

/** Call it before the page loads: it hears the page's errors from here on. */
export function pageScreen(
  context: BrowserContext,
  tab: () => Page,
  {
    address,
    base = address,
    fullPage,
    mocks,
    unmocked,
  }: {
    address: string;
    /** What the path of an `open` step is below. */
    base?: string;
    /** The whole page, or the viewport only. */
    fullPage: boolean;
    /** What answers the page's requests now. */
    mocks: () => Pick<WebMockRun, 'inFlight' | 'startedCount'>;
    /** What a request no mock answers was told as; nothing while there was none. */
    unmocked: () => string | undefined;
  }
): PageScreen {
  context.setDefaultTimeout(STEP_MS);
  context.setDefaultNavigationTimeout(NAVIGATION_MS);

  const pageErrors: string[] = [];
  context.on('weberror', (error) => {
    pageErrors.push(error.error().message);
  });
  // The fixed clock runs the page's timers itself and only logs what one throws. Its script has no
  // address, so what the page logs is told apart from it.
  context.on('console', (logged) => {
    if (logged.type() !== 'error' || logged.location().url !== '') return;
    pageErrors.push(
      logged
        .text()
        .split('\n')[0]
        .replace(/^\w*Error: /, '')
    );
  });

  let quietSince = elapsedMs();
  let startedBefore = 0;
  const requests = (): { inFlight: string[]; quietMs: number } => {
    const inFlight = mocks()
      .inFlight()
      .filter((request) => / https?:/.test(request));
    const started = mocks().startedCount();
    if (inFlight.length > 0 || started !== startedBefore) quietSince = elapsedMs();
    startedBefore = started;
    return { inFlight, quietMs: elapsedMs() - quietSince };
  };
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
    return takePicture(tab(), {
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

  /** The elements a scene's step finds by a name, the topmost first. */
  const elementsOf = async (view: ViewName): Promise<ElementHandle<HTMLElement>[]> => {
    const list = await answered(tab().evaluateHandle(inPage(readPage, { view })));
    const entries = [...(await answered(list.getProperties())).values()];
    await answered(list.dispose());
    const elements = entries.map((entry) => entry.asElement() as ElementHandle<HTMLElement>);
    return answered(Promise.all(elements.map(inItsFrame)));
  };

  const readTextTree = async (area: string | undefined): Promise<TextTree> => {
    if (area === undefined) return { textTree: await tab().locator('body').ariaSnapshot() };
    const found = await elementsOf({ by: 'testID', name: area });
    if (found.length === 0) {
      return { textTreeProblem: `No element on the screen has the test id "${area}".` };
    }
    // Only a locator gives a tree, so the element is found again among those of its test id.
    const id = JSON.stringify(area);
    const sameId = (await found[0].ownerFrame())!.locator(
      `[data-testid=${id}], [data-test-id=${id}]`
    );
    const index = await sameId.evaluateAll(
      (all, taken) => all.indexOf(taken as HTMLElement),
      found[0]
    );
    // The page replaced the element meanwhile: nth(-1) would take the last one.
    if (index < 0) throw new Error('the element is gone');
    return {
      textTree: await sameId.nth(index).ariaSnapshot(),
      ...(found.length > 1 && {
        textTreeWarning: `${found.length} elements have the test id "${area}" and the topmost was taken.`,
      }),
    };
  };
  const textTreeOf = async ({ area }: TextTreeAsk, ms: number): Promise<TextTree> => {
    try {
      return await within(ms, readTextTree(area), 'the text tree is read too slowly');
    } catch {
      return { textTreeProblem: 'The text tree of the page could not be read.' };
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

  /** Runs an act on an element, and says in one line why the page did not take it. */
  const acted = async (act: Promise<unknown>): Promise<void> => {
    try {
      await act;
    } catch (thrown) {
      const said = messageOf(thrown);
      throw new Error(
        said.includes('intercepts pointer events')
          ? 'another element lies over it'
          : said.split('\n')[0].replace(/^\w+\.\w+: /, '')
      );
    }
  };
  /**
   * Puts the page back where it stood sideways. Reaching an element moves a page wider than the
   * window by an amount that is not the same each time, so the picture would differ.
   */
  const withoutSidewaysMove = async (act: () => Promise<void>): Promise<void> => {
    const left = await answered(tab().evaluate(() => window.scrollX));
    await act();
    const putBack = tab().evaluate(
      (x) => window.scrollTo({ left: x, top: window.scrollY, behavior: 'instant' }),
      left
    );
    // The act may have opened another page, which stands at its start.
    await answered(putBack).catch(() => undefined);
  };
  const swipeOver = async (
    element: ElementHandle<HTMLElement>,
    direction: Direction
  ): Promise<void> => {
    // Brings it into view and refuses one with another element over it, as a click does.
    await element.hover();
    const box = (await element.boundingBox())!;
    const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const edges = {
      left: { x: box.x + 1, y: centre.y },
      right: { x: box.x + box.width - 1, y: centre.y },
      up: { x: centre.x, y: box.y + 1 },
      down: { x: centre.x, y: box.y + box.height - 1 },
    };
    const { mouse } = tab();
    await mouse.down();
    await mouse.move(edges[direction].x, edges[direction].y, { steps: 10 });
    await mouse.up();
  };

  return {
    pageErrors,
    load: async (now = address) => {
      pageErrors.length = 0;
      await tab().goto(now);
    },
    look: async (target) => {
      const found = await elementsOf(matchedBy(target)!);
      return { views: found.map((element) => ({ onScreen: true, element })) };
    },
    tap: ({ element }) => acted(withoutSidewaysMove(() => element.click())),
    longPress: ({ element }) =>
      acted(withoutSidewaysMove(() => element.click({ delay: LONG_PRESS_MS.web }))),
    type: ({ element }, text) => acted(withoutSidewaysMove(() => element.fill(text))),
    swipe: ({ element }, direction) => acted(answered(swipeOver(element, direction))),
    open: (path) => {
      return acted(tab().goto(addressBelow(base, path)));
    },
    linkProblem: (path) => pathProblem(path) ?? null,
    readForReady: (states) => answered(tab().evaluate<ReadyState[]>(inPage(readPage, { states }))),
    requests,
    fault: async (hasFailed) => {
      const message = unmocked();
      if (message !== undefined) {
        return { ending: 'unmocked-request', name: 'UnmockedRequest', message };
      }
      return hasFailed && pageErrors.length > 0
        ? { ending: 'page-failed', name: 'PageError', message: pageErrors[0] }
        : null;
    },
    settle: async () => {
      const deadline = elapsedMs() + SETTLE_MS;
      let last: Buffer | undefined;
      let sameSince = elapsedMs();
      while (elapsedMs() < deadline) {
        // No picture can be taken of a page that is just being replaced.
        const now = await picture().catch(() => undefined);
        const { inFlight, quietMs } = requests();
        if (!now || !last?.equals(now)) sameSince = elapsedMs();
        else if (
          inFlight.length === 0 &&
          quietMs >= REQUESTS_QUIET_MS &&
          elapsedMs() - sameSince >= REST_MS
        ) {
          return;
        }
        last = now;
        await sleep(POLL_MS);
      }
    },
    elapsedMs,
    sleep,
    picture: () => picture(),
    words,
    textTree: (ask) => textTreeOf(ask, TREE_MS),
    capture: async (endBy = Infinity, tall, textTree) => {
      const deadline = Math.min(elapsedMs() + CAPTURE_MS, endBy);
      let before = await picture(tall);
      for (let taken = 2; ; taken += 1) {
        const askedAt = elapsedMs();
        const now = await picture(tall);
        const atRest = now.equals(before);
        const oneMoreEndsAt = elapsedMs() + (elapsedMs() - askedAt);
        const enough = tall?.isMoving || (taken >= PICTURE_TRIES && elapsedMs() >= deadline);
        if (atRest || enough || oneMoreEndsAt >= endBy + LATE_MS) {
          const treeMs = Math.min(TREE_MS, endBy + LATE_MS - elapsedMs());
          // Asked for together, so the page gets no time to change between; the words go first.
          const [read, inspectorData, text] = await Promise.all([
            words(),
            treeOf(now, treeMs, fullPage || !!tall),
            textTree && textTreeOf(textTree, treeMs),
          ]);
          const movingArea = atRest ? undefined : pictureDifference(before, now);
          return {
            picture: now,
            words: read,
            ...(text && { text }),
            ...(inspectorData && { inspectorData }),
            ...(movingArea && { hasMovingElement: true, movingArea }),
          };
        }
        before = now;
        await sleep(POLL_MS);
      }
    },
    close: () => context.close(),
  };
}
