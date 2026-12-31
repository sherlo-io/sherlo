// A first screen that is not the same after the walk down its page.
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { fastClock } from './fixtures/fastClock.js';
import { GREEN, longSite, readPicture, RED } from './fixtures/longSite.js';

let site: Awaited<ReturnType<typeof longSite>>;
beforeAll(async () => {
  site = await longSite();
  fastClock(20);
});
afterAll(async () => {
  vi.restoreAllMocks();
  await site.close();
});

/** Runs `code` once, when the page is first scrolled. */
const onScroll = (code: string) =>
  `<script>addEventListener('scroll', () => { ${code} }, { once: true })</script>`;

it('keeps the first screen of before when scrolling changed it for good', async () => {
  const drawn = await site.draw(
    `${RED}${GREEN}${onScroll(`document.querySelector('div').style.background = '#00f'`)}`
  );
  expect(drawn.error).toBeUndefined();
  expect(readPicture(drawn.png, [0])).toEqual({ size: [1280, 800], colours: ['ff0000'] });
  expect(drawn).not.toHaveProperty('isScrollable');
});

// It starts to move on the scroll, so the pictures before it are equal each time, as they are now
// and then of a screen that moves from the start.
it('is long and marked as moving when its first screen goes on changing by itself', async () => {
  const drawn = await site.draw(
    `<p style="position: absolute; margin: 0; left: 100px; top: 50px; width: 60px; height: 40px"></p>
    ${RED}${GREEN}${onScroll(`
      let shade = 0;
      setInterval(() => {
        shade = (shade + 1) % 256;
        document.querySelector('p').style.background = 'rgb(0,0,' + shade + ')';
      }, 60);
    `)}`
  );
  expect(drawn.error).toBeUndefined();
  expect(readPicture(drawn.png).size).toEqual([1280, 1600]);
  expect(drawn).toMatchObject({
    isScrollable: true,
    hasMovingElement: true,
    movingArea: { x: 100, y: 50, width: 60, height: 40 },
  });
});
