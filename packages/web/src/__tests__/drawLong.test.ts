import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { fastClock } from './fixtures/fastClock.js';
import { BLUE, GREEN, longSite, readPicture, RED } from './fixtures/longSite.js';

const LONG_FIELDS = [
  'isScrollable',
  'scrollViewportCount',
  'isTruncated',
  'hasDisabledScrollCapture',
];

let site: Awaited<ReturnType<typeof longSite>>;
beforeAll(async () => {
  site = await longSite();
  fastClock(4);
});
afterAll(async () => {
  vi.restoreAllMocks();
  await site.close();
});

describe.concurrent('a page taller than its screen', () => {
  it('is one picture to its last row, the same bytes each time', async () => {
    const page = RED + GREEN + BLUE;
    const [drawn, again] = await Promise.all([site.draw(page), site.draw(page)]);
    expect(drawn.error).toBeUndefined();
    expect(drawn).toMatchObject({ isScrollable: true, scrollViewportCount: 3, isTruncated: false });
    expect(drawn).not.toHaveProperty('hasDisabledScrollCapture');
    expect(readPicture(drawn.png, [0, 799, 800, 1599, 1600, 2399])).toEqual({
      size: [1280, 2400],
      colours: ['ff0000', 'ff0000', '00ff00', '00ff00', '0000ff', '0000ff'],
    });
    expect(drawn.inspectorData!.viewHierarchy.height).toBe(2400);
    expect(drawn.png.equals(again.png)).toBe(true);
  });

  it('is cut at nine whole screens on a phone, of a list with no end', async () => {
    const { png, ...drawn } = await site.draw(
      `${RED}${RED}<script>
        addEventListener('scroll', () => {
          if (scrollY + innerHeight * 2 > document.body.scrollHeight)
            document.body.insertAdjacentHTML('beforeend', '${GREEN}');
        });
      </script>`,
      {},
      'mobile'
    );
    expect(drawn.error).toBeUndefined();
    expect(drawn).toMatchObject({ scrollViewportCount: 9, isTruncated: true });
    expect(readPicture(png, [15_191])).toEqual({ size: [780, 15_192], colours: ['00ff00'] });
  });

  it('is one screen when the scene asks for that, and says so', async () => {
    const drawn = await site.draw(RED + GREEN, { disableScrollCapture: true });
    expect(readPicture(drawn.png).size).toEqual([1280, 800]);
    expect(drawn).toMatchObject({ isScrollable: true, hasDisabledScrollCapture: true });
    expect(drawn).not.toHaveProperty('scrollViewportCount');
    expect(drawn).not.toHaveProperty('isTruncated');
  });
});

const WIDER_THAN_A_PHONE = `<main style="width: 800px">${RED}${GREEN}${BLUE}</main>`;

it.concurrent('draws a phone page with a part wider than the phone to its last row', async () => {
  const drawn = await site.draw(WIDER_THAN_A_PHONE, {}, 'mobile');
  expect(drawn.error).toBeUndefined();
  expect(drawn).toMatchObject({ isScrollable: true, isTruncated: false });
  expect(readPicture(drawn.png, [0, 4799])).toEqual({
    size: [780, 4800],
    colours: ['ff0000', '0000ff'],
  });
});

it.concurrent('keeps one screen of a page that asks the phone for another width', async () => {
  const zoomedOut = `<script>document.querySelector('meta').content = 'width=800'</script>`;
  const drawn = await site.draw(zoomedOut + WIDER_THAN_A_PHONE, {}, 'mobile');
  expect(drawn.error).toBeUndefined();
  expect(readPicture(drawn.png).size).toEqual([780, 1688]);
  expect(drawn).not.toHaveProperty('isScrollable');
});

it.concurrent.each([
  ['a page as tall as its screen', RED],
  ['a locked root', `<style>html { overflow: hidden }</style>${RED}${GREEN}`],
  ['a locked body', `<style>body { overflow: hidden }</style>${RED}${GREEN}`],
  [
    'a body that scrolls by itself',
    `<style>html { overflow: hidden } body { overflow: auto; height: 100vh }</style>${RED}${GREEN}`,
  ],
  ['a part that scrolls', `<main style="overflow: auto; height: 100vh">${RED}${GREEN}</main>`],
  ['a page left scrolled', `${RED}${GREEN}<script>scrollTo(0, 300)</script>`],
])('keeps one screen of %s', async (_, html) => {
  const drawn = await site.draw(html);
  expect(drawn.error).toBeUndefined();
  expect(readPicture(drawn.png).size).toEqual([1280, 800]);
  for (const field of LONG_FIELDS) expect(drawn).not.toHaveProperty(field);
});
