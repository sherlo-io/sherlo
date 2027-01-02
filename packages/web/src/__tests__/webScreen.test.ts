import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { type BrowserContext, chromium, type Page } from 'playwright-core';
import { PNG } from 'pngjs';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { WHERE_A_MOCK_GOES } from '../builtIn/scenes/index.js';
import { drawWebScene, hostAndPort } from '../drawWebScene.js';
import { elapsedMs, type PageScreen, pageScreen } from '../pageScreen.js';
import { closeBrowser, launchBrowser, launchStreamBrowser } from '../webScreen.js';

/** What a server was asked, as "METHOD /path". */
const asked: string[] = [];
const servers: Server[] = [];
/** What the page does; it says "done" once that ended, whichever way. */
let script = '';
let app: string;
let other: string;

async function serve(): Promise<string> {
  const server = createServer((request, response) => {
    asked.push(`${request.method} ${request.url}`);
    if (request.url === '/away') response.writeHead(302, { location: `${other}/redirected` });
    else response.setHeader('content-type', 'text/html');
    response.end(
      request.url === '/'
        ? `<p>wait</p><script type=module>
            await (async () => { ${script} })().catch(() => {});
            document.querySelector('p').textContent = 'done';
          </script>`
        : ''
    );
  });
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

beforeAll(async () => {
  [app, other] = await Promise.all([serve(), serve()]);
});
afterAll(async () => {
  await closeBrowser();
  for (const server of servers) {
    server.closeAllConnections();
    server.close();
  }
});

const SCENE = {
  id: 'app',
  name: 'App/Any',
  open: '/',
  given: [],
  play: [],
  ready: { text: 'done' },
};
const unmocked = (request: string): string =>
  `no mock rule matches ${request}. Add a mockRequest for it to the scene. ${WHERE_A_MOCK_GOES}`;

/** Runs the script in a page of the app: what the servers were asked, and why the scene failed. */
async function run(code: string): Promise<{ asked: string[]; error?: string }> {
  script = code;
  asked.length = 0;
  const { error } = await drawWebScene(await launchBrowser(), {
    scene: SCENE,
    target: 'desktop',
    address: app,
  });
  return {
    asked: asked.filter((each) => !/^GET \/(favicon\.ico)?$/.test(each)),
    error: error?.message,
  };
}

const screenOver = (context: BrowserContext, page: Page): PageScreen =>
  pageScreen(context, () => page, {
    address: app,
    fullPage: false,
    mocks: () => ({ inFlight: () => [], startedCount: () => 0 }),
    unmocked: () => undefined,
  });

it('draws a scene held open as it draws a picture', async () => {
  const launch = vi.spyOn(chromium, 'launch').mockResolvedValue({} as never);
  try {
    await launchStreamBrowser();
    expect(launch.mock.calls[0][0]!.args).toEqual(
      expect.arrayContaining(['--disable-partial-raster', '--default-tile-width=16384'])
    );
  } finally {
    launch.mockRestore();
  }
});

it('names the port of an address in full, so that a proxy leaves no other port alone', async () => {
  expect(
    ['http://app.test/a', 'https://app.test', 'wss://app.test', 'ws://[::1]:3000'].map(hostAndPort)
  ).toEqual(['app.test:80', 'app.test:443', 'app.test:443', '[::1]:3000']);

  const newContext = vi.fn().mockRejectedValue(new Error('enough'));
  const drawn = drawWebScene({ newContext } as never, {
    scene: SCENE,
    target: 'desktop',
    address: 'http://localhost',
  });
  await expect(drawn).rejects.toThrow('enough');
  expect(newContext.mock.calls[0][0].proxy.bypass).toBe('<-loopback>,localhost:80');
});

it('waits for a picture that comes to rest late, and flags one that never does, with where it moves', async () => {
  script = `
    const box = document.body.appendChild(document.createElement('div'));
    box.style.cssText = 'position: fixed; left: 40px; top: 30px; width: 20px; height: 10px';
    let shade = 0;
    window.changing = setInterval(() => {
      box.style.background = 'rgb(' + (shade = (shade + 1) % 256) + ', 0, 0)';
    }, 5);
    window.stop = () => clearInterval(window.changing);`;
  const page = await (await launchBrowser()).newPage();
  const screen = screenOver(page.context(), page);
  try {
    await screen.load();
    await expect.poll(() => screen.words()).toEqual(['done']);
    const moving = await screen.capture(elapsedMs());
    expect(moving).toMatchObject({
      words: ['done'],
      hasMovingElement: true,
      movingArea: { x: 40, y: 30, width: 20, height: 10 },
    });
    expect(PNG.sync.read(moving.picture).width).toBe(1280);

    script += 'setTimeout(window.stop, 1_500);';
    await screen.load();
    await expect.poll(() => screen.words()).toEqual(['done']);
    const rested = await screen.capture();
    expect(rested.words).toEqual(['done']);
    expect(rested).not.toHaveProperty('hasMovingElement');
    expect(rested).not.toHaveProperty('movingArea');
  } finally {
    await screen.close();
  }
});

it('leaves a page wider than the window where it stood sideways after a tap', async () => {
  script = `
    const button = document.body.appendChild(document.createElement('button'));
    button.dataset.testid = 'far';
    button.style.cssText = 'position: absolute; left: 1900px; top: 1500px; width: 80px';
    button.onclick = () => (button.textContent = 'pressed at ' + (window.scrollX > 0));`;
  const page = await (await launchBrowser()).newPage();
  const screen = screenOver(page.context(), page);
  try {
    await screen.load();
    await expect.poll(() => screen.words()).toContain('done');
    const { views } = await screen.look({ testID: 'far' });
    await screen.tap(views[0]);
    expect(await page.textContent('button')).toBe('pressed at true');
    expect(await page.evaluate(() => window.scrollX)).toBe(0);
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  } finally {
    await screen.close();
  }
});

it('keeps the last picture while there is time to, when each picture is slow', async () => {
  vi.useFakeTimers({ toFake: ['performance'] });
  try {
    const mainFrame = { evaluate: async () => {} };
    let shade = 0;
    const page = {
      frames: () => [mainFrame],
      mainFrame: () => mainFrame,
      evaluate: async () => [],
      screenshot: async () => {
        vi.advanceTimersByTime(4_000);
        const picture = new PNG({ width: 1, height: 1 });
        picture.data.fill((shade += 1));
        return PNG.sync.write(picture);
      },
    };
    const context = { on() {}, setDefaultTimeout() {}, setDefaultNavigationTimeout() {} };
    const screen = screenOver(context as unknown as BrowserContext, page as unknown as Page);
    const endBy = elapsedMs() + 14_000;
    const { picture, hasMovingElement } = await screen.capture(endBy);
    expect(hasMovingElement).toBe(true);
    expect(PNG.sync.read(picture).data[0]).toBe(3);
    // Three pictures: a fourth would end after the scene is cut off.
    expect(endBy - elapsedMs()).toBe(2_000);
  } finally {
    vi.useRealTimers();
  }
});

it('lets the page read from its own address', async () => {
  expect(await run(`await fetch('/items'); await fetch('/items', { method: 'HEAD' })`)).toEqual({
    asked: ['GET /items', 'HEAD /items'],
  });
});

it('stops a request that is not GET before it is sent, and tells it', async () => {
  expect(await run(`await fetch('/items', { method: 'POST' })`)).toEqual({
    asked: [],
    error: unmocked(`POST ${app}/items`),
  });
});

it('stops a request to another host before it is sent, a redirected one too', async () => {
  expect(await run(`await fetch('${other}/items', { mode: 'no-cors' })`)).toEqual({
    asked: [],
    error: unmocked(`GET ${other}/items`),
  });
  const redirected = await run(`await fetch('/away', { mode: 'no-cors' })`);
  expect(redirected.asked).toEqual(['GET /away']);
  expect(redirected.error).toContain(`no mock rule matches GET ${other}/redirected. `);
});
