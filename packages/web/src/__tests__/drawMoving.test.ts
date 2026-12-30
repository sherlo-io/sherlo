import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Browser, chromium } from 'playwright-core';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { drawWebScene, type WebScene } from '../drawWebScene.js';

const CALM = `<!doctype html><body style="margin:0"><p data-testid="shown">Clock</p>`;
/** A canvas that is drawn anew for ever, each time in another colour. */
const MOVING = `${CALM}
<canvas width="60" height="40" style="position:absolute;left:100px;top:50px"></canvas><script>
const canvas = document.querySelector('canvas').getContext('2d');
let shade = 0;
const draw = () => {
  shade = (shade + 1) % 256;
  canvas.fillStyle = 'rgb(' + shade + ',0,0)';
  canvas.fillRect(0, 0, 60, 40);
  requestAnimationFrame(draw);
};
draw();
</script>`;

let siteDir: string;
let browser: Browser;

beforeAll(async () => {
  siteDir = await mkdtemp(join(tmpdir(), 'draw-moving-'));
  await writeFile(join(siteDir, 'calm.html'), CALM);
  await writeFile(join(siteDir, 'moving.html'), MOVING);
  await writeFile(join(siteDir, 'asking.html'), `${MOVING}<script>fetch('/api/items')</script>`);
  browser = await chromium.launch();
  // Twenty times as fast, so the seconds a moving screen is given pass soon.
  const start = Date.now();
  const startedAt = performance.now();
  vi.spyOn(Date, 'now').mockImplementation(() => start + (performance.now() - startedAt) * 20);
});

afterAll(async () => {
  vi.restoreAllMocks();
  await browser.close();
  await rm(siteDir, { recursive: true, force: true });
});

const draw = (scene: Pick<WebScene, 'open' | 'ready'>) =>
  drawWebScene(browser, {
    siteDir,
    scene: { id: 'clock', name: 'Clock/Any', mocks: [], play: [], ...scene },
    target: 'desktop',
  });

it('gives the last picture of a page that never rests, and says where it moves', async () => {
  const drawn = await draw({ open: '/moving', ready: 'shown' });
  expect(drawn.error).toBeUndefined();
  expect(drawn.png.subarray(1, 4).toString()).toBe('PNG');
  expect(drawn.words).toEqual(['Clock']);
  expect(drawn.hasMovingElement).toBe(true);
  expect(drawn.movingArea).toEqual({ x: 100, y: 50, width: 60, height: 40 });
});

it('gives a calm page the same bytes each time, and no flag', async () => {
  const [first, second] = [
    await draw({ open: '/calm', ready: 'shown' }),
    await draw({ open: '/calm', ready: 'shown' }),
  ];
  expect(first.error).toBeUndefined();
  expect(first.png.equals(second.png)).toBe(true);
  expect(first).not.toHaveProperty('hasMovingElement');
  expect(first).not.toHaveProperty('movingArea');
});

it('still fails a moving page that never gets ready or asks for what no mock answers', async () => {
  const late = await draw({ open: '/moving', ready: { testID: 'never', timeoutMs: 1_000 } });
  expect(late.error?.kind).toBe('never-ready');
  expect(late).not.toHaveProperty('hasMovingElement');

  const asking = await draw({ open: '/asking', ready: 'shown' });
  expect(asking.error?.kind).toBe('unmocked-request');
  expect(asking).not.toHaveProperty('hasMovingElement');
});
