// The cases every platform's scenes end alike on, played on real pages.
import type { Browser } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CASE_SCENE_ID, mismatchesOf, SCENE_CASES } from '../../../../scenes/src/cases.js';
import type { CaseScreen, CaseView, SceneCase } from '../../../../scenes/src/cases.js';
import { playScene } from '../../builtIn/scenes/index.js';
import { elapsedMs, pageScreen } from '../../pageScreen.js';
import { closeBrowser, launchBrowser } from '../../webScreen.js';

const SITE = 'https://app.test';

/** What a page shows; `throwsAfterMs` is the case's fault, thrown by the page itself. */
type PageAsk = Pick<CaseScreen, 'views' | 'readableAfterMs'> & {
  throws?: { message: string; afterMs: number };
};

/** Runs in the page, so it is whole in itself; `note` is a call back to the test. */
function show({ views, readableAfterMs = 0, throws }: PageAsk): void {
  const HOLD_MS = 500;
  const { note } = window as unknown as { note: (act: string) => void };
  const add = (list: CaseView[]): void => {
    for (const view of list) {
      // Holds the view's place in the order while it is not there.
      const place = document.body.appendChild(document.createElement('section'));
      const element = document.createElement(view.is === 'field' ? 'input' : 'div');
      if (view.testID) element.dataset.testid = view.testID;
      if (view.label) element.setAttribute('aria-label', view.label);
      if (view.text) element.textContent = view.text;
      element.style.cssText = 'width: 200px; height: 30px; background: silver';
      if (view.invisible) element.style.visibility = 'hidden';
      if (view.offScreen) place.style.marginTop = '3000px';
      if (view.covered) {
        const cover = place.appendChild(document.createElement('div'));
        cover.style.cssText = 'position: absolute; z-index: 1; width: 300px; height: 40px';
      }
      const acted = (act: string): void => {
        // A view that takes a longer hold does nothing on a shorter one.
        if (view.takesHoldMs) return;
        note(`${act} ${view.is}`);
        add(view.brings ?? []);
      };
      let down = { x: 0, y: 0, at: 0 };
      element.addEventListener('pointerdown', ({ x, y }) => {
        const pressed = { x, y, at: performance.now() };
        down = pressed;
        if (!view.takesHoldMs) return;
        setTimeout(() => {
          if (down !== pressed) return;
          note(`longPress ${view.is}`);
          add(view.brings ?? []);
        }, view.takesHoldMs);
      });
      element.addEventListener('pointerup', ({ x, y }) => {
        const [right, below] = [x - down.x, y - down.y];
        const heldMs = performance.now() - down.at;
        down = { x: 0, y: 0, at: 0 };
        if (Math.hypot(right, below) < 5) acted(heldMs < HOLD_MS ? 'tap' : 'longPress');
        else if (Math.abs(right) > Math.abs(below)) acted(`swipe ${right < 0 ? 'left' : 'right'}`);
        else acted(`swipe ${below < 0 ? 'up' : 'down'}`);
      });
      element.addEventListener('input', () => acted('type'));
      if (view.showsAfterMs) setTimeout(() => place.append(element), view.showsAfterMs);
      else place.append(element);
      if (view.leavesAfterMs) setTimeout(() => element.remove(), view.leavesAfterMs);
    }
  };
  const readableAt = performance.now() + readableAfterMs;
  while (performance.now() < readableAt);
  add(views);
  if (throws) {
    setTimeout(() => {
      throw new Error(throws.message);
    }, throws.afterMs);
  }
}

let browser: Browser;

async function playCase({ screen: shown, scene, sceneMs }: SceneCase) {
  const { views, readableAfterMs, requests = [], fault, links = {} } = shown;
  // Small, since every look until the page is still takes a picture of it.
  const context = await browser.newContext({ viewport: { width: 320, height: 480 } });
  const page = await context.newPage();
  const acts: string[] = [];
  await page.exposeFunction('note', (act: string) => void acts.push(act));
  await context.route('**/*', async (route) => {
    const path = new URL(route.request().url()).pathname;
    const brought = links[path];
    if (brought) acts.push(`open ${path}`);
    const starts = brought && `onload = () => (${show})(${JSON.stringify({ views: brought })})`;
    await route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><body>${starts ? `<script>${starts}</script>` : ''}`,
    });
  });

  let shownAt = 0;
  const since = (): number => elapsedMs() - shownAt;
  const throws = fault?.ending === 'page-failed' ? fault : undefined;
  const unmocked = fault?.ending === 'unmocked-request' ? fault : undefined;
  const screen = pageScreen(context, () => page, {
    address: SITE,
    fullPage: false,
    // The mocks have a test of their own: here they only say what the case does.
    mocks: () => ({
      inFlight: () =>
        requests
          .filter(({ endsAfterMs = Infinity }) => since() < endsAfterMs)
          .map(({ name }) => name),
      startedCount: () => requests.length,
    }),
    unmocked: () => (unmocked && since() >= unmocked.afterMs ? unmocked.message : undefined),
  });
  await screen.load();
  shownAt = elapsedMs();
  // Not waited for: a page not readable yet answers no line of script.
  const showing = page.evaluate(show, { views, readableAfterMs, throws });
  const result = await playScene(
    screen,
    { id: CASE_SCENE_ID, ...scene },
    { endBy: sceneMs && shownAt + sceneMs }
  );
  const tookMs = since();
  await showing;
  await context.close();
  return { result, acts, tookMs };
}

/**
 * Each third is a test file of its own: together the cases are more work than one file may take.
 * The thirds are dealt by position, so a new case always lands in one of them.
 */
export function playSceneCases(third: 0 | 1 | 2): void {
  beforeAll(async () => {
    browser = await launchBrowser();
  }, 60_000);
  afterAll(closeBrowser);

  const cases = SCENE_CASES.filter((_, index) => index % 3 === third);
  describe.concurrent('every shared case ends on a page as it must', () => {
    it.each(cases)('$name', { timeout: 30_000 }, async (each) => {
      expect(mismatchesOf(each, 'web', await playCase(each))).toEqual([]);
    });
  });
}
