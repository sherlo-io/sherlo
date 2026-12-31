import { afterAll, beforeAll, expect, it } from 'vitest';
import type { RequestMock } from '../drawWebScene.js';
import { BLUE, GREEN, longSite, readPicture, RED } from './fixtures/longSite.js';

let site: Awaited<ReturnType<typeof longSite>>;
beforeAll(async () => {
  site = await longSite();
});
afterAll(() => site.close());

/** Runs `code` once, when the page is first scrolled. */
const onScroll = (code: string) =>
  `<script>addEventListener('scroll', async () => { ${code} }, { once: true })</script>`;
const answerFor = (path: string, delayMs: number): RequestMock => ({
  kind: 'request',
  url: { exact: path },
  status: 200,
  headers: {},
  bodyBase64: Buffer.from('#00f').toString('base64'),
  delayMs,
});

it.concurrent('has the parts that load on the way down, and the header that hid is back', async () => {
  const { png, error } = await site.draw(
    `<header style="position: fixed; top: 0; width: 100%; height: 50px; background: #ff0"></header>
    ${RED}<div id="late"></div>${GREEN}
    <script>addEventListener('scroll', () => {
      document.querySelector('header').hidden = scrollY > 0;
    })</script>
    ${onScroll(`late.style.background = await (await fetch('/late')).text()`)}`,
    { mocks: [answerFor('/late', 100)] }
  );
  expect(error).toBeUndefined();
  expect(readPicture(png, [10, 100, 1200, 1700]).colours).toEqual([
    'ffff00',
    'ff0000',
    '0000ff',
    '00ff00',
  ]);
});

it.concurrent('fails on a request only the way down sends, and shows the first screen', async () => {
  const drawn = await site.draw(`${RED}${GREEN}${onScroll(`fetch('/api/more')`)}`);
  expect(drawn.error).toEqual({
    kind: 'unmocked-request',
    message: 'no mock answers GET https://site.test/api/more',
  });
  expect(readPicture(drawn.png, [0, 799])).toEqual({
    size: [1280, 800],
    colours: ['ff0000', 'ff0000'],
  });
  expect(drawn).not.toHaveProperty('isScrollable');
  expect(drawn).not.toHaveProperty('scrollViewportCount');
  expect(drawn).not.toHaveProperty('isTruncated');
  expect(drawn).not.toHaveProperty('hasDisabledScrollCapture');
});

it.concurrent('fails on such a request that the page holds back for a while', async () => {
  const drawn = await site.draw(
    `${RED}${GREEN}<script>
      let timer;
      addEventListener('scroll', () => {
        clearTimeout(timer);
        timer = setTimeout(() => fetch('/api/more'), 300);
      });
    </script>`
  );
  expect(drawn.error?.message).toBe('no mock answers GET https://site.test/api/more');
});

it.concurrent('goes on down a list that asks late and draws its answer late', async () => {
  const drawn = await site.draw(
    `${RED}${GREEN}<b id="end" style="display: block; height: 1px"></b><script>
      const later = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      let left = 1;
      const seen = new IntersectionObserver(async ([{ isIntersecting }]) => {
        if (!isIntersecting || left === 0) return;
        left -= 1;
        seen.disconnect();
        await later(60);
        await fetch('/items');
        await later(100);
        end.insertAdjacentHTML('beforebegin', '${BLUE}');
        seen.observe(end);
      });
      seen.observe(end);
    </script>`,
    { mocks: [answerFor('/items', 50)] }
  );
  expect(drawn.error).toBeUndefined();
  expect(readPicture(drawn.png, [1600, 2399])).toEqual({
    size: [1280, 2401],
    colours: ['0000ff', '0000ff'],
  });
});

it('waits for no request of a scene that is ready with some still open', async () => {
  const startedAt = performance.now();
  const drawn = await site.draw(
    `${RED}${GREEN}<script>fetch('/held')</script>${onScroll(`fetch('/held')`)}`,
    {
      mocks: [answerFor('/held', 60_000)],
      ready: { testID: 'shown', requestsIdle: false },
    }
  );
  expect(drawn.error).toBeUndefined();
  expect(readPicture(drawn.png).size).toEqual([1280, 1600]);
  // Under the three seconds a request of the walk is otherwise waited for.
  expect(performance.now() - startedAt).toBeLessThan(2_900);
});
