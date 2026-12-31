import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { drawWebScene, type WebTheme } from '../drawWebScene.js';
import { deviceOf } from '../webScreen.js';
import { browser, drawRig, siteDir } from './fixtures/drawRig.js';

const PAGE = `<!doctype html><html><head><meta name="color-scheme" content="light dark"><style>
  body { background: rgb(250, 250, 250) }
  @media (prefers-color-scheme: dark) { body { background: rgb(10, 10, 10) } }
  #light { display: none }
  @media (prefers-color-scheme: light) { #light { display: block } }
  div { color-scheme: light dark; color: light-dark(rgb(1, 1, 1), rgb(200, 200, 200)) }
</style><style media="(prefers-color-scheme: dark)">div { width: 77px }</style></head>
<body><p id="told"></p><p id="light">by day</p><div>box</div><script>
  told.textContent = [
    matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
    navigator.language,
    navigator.languages.join('+'),
    new Intl.NumberFormat().format(1234567.5),
    new Date(0).toLocaleDateString(undefined, { month: 'long' }),
    Intl.DateTimeFormat().resolvedOptions().timeZone,
  ].join(' | ');
  told.dataset.testid = 'done';
</script></body></html>`;

const SCENE = {
  id: 'app',
  name: 'App/Any',
  open: '/',
  given: [],
  play: [],
  ready: { testID: 'done' },
};

drawRig(PAGE);

let server: Server;
let address: string;
const acceptLanguages: (string | undefined)[] = [];
beforeAll(async () => {
  server = createServer((request, response) => {
    if (request.url === '/') acceptLanguages.push(request.headers['accept-language']);
    response.setHeader('content-type', 'text/html').end(PAGE);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
});

it.concurrent('shows the page the theme and the language it is drawn in', async () => {
  const { error, words } = await drawWebScene(browser, {
    scene: SCENE,
    target: 'desktop',
    theme: 'dark',
    locale: 'pl_PL',
    address,
  });
  expect(error).toBeUndefined();
  const [told] = words!;
  expect(told.replace(/\s/g, ' ')).toBe('dark | pl-PL | pl-PL | 1 234 567,5 | styczeń | UTC');
  expect(acceptLanguages).toContainEqual(expect.stringMatching(/^pl-PL/));
});

it.concurrent('is light and in American English when neither is given', async () => {
  const { words } = await drawWebScene(browser, { scene: SCENE, target: 'desktop', address });
  expect(words![0]).toBe('light | en-US | en-US | 1,234,567.5 | January | UTC');
  expect(acceptLanguages).toContainEqual(expect.stringMatching(/^en-US/));
});

it.concurrent.each<[WebTheme, WebTheme]>([
  ['dark', 'light'],
  ['light', 'dark'],
])('saves a page drawn %s so that it opens the same on a %s computer', async (theme, viewer) => {
  const { savedPage } = await drawWebScene(browser, {
    scene: SCENE,
    target: 'desktop',
    theme,
    savePage: true,
    siteDir,
  });
  const context = await browser.newContext({ colorScheme: viewer });
  try {
    const page = await context.newPage();
    await page.setContent(savedPage!);
    const shown = await page.evaluate(() => {
      const [body, light, div] = ['body', '#light', 'div'].map((each) =>
        getComputedStyle(document.querySelector(each)!)
      );
      const canvasText = document.body.appendChild(document.createElement('b'));
      canvasText.style.color = 'CanvasText';
      return {
        background: body.backgroundColor,
        light: light.display,
        color: div.color,
        narrow: div.width === '77px',
        canvasText: getComputedStyle(canvasText).color,
      };
    });
    expect(shown).toEqual(
      theme === 'dark'
        ? {
            background: 'rgb(10, 10, 10)',
            light: 'none',
            color: 'rgb(200, 200, 200)',
            narrow: true,
            canvasText: 'rgb(255, 255, 255)',
          }
        : {
            background: 'rgb(250, 250, 250)',
            light: 'block',
            color: 'rgb(1, 1, 1)',
            narrow: false,
            canvasText: 'rgb(0, 0, 0)',
          }
    );
  } finally {
    await context.close();
  }
});

it('names the theme and the locale in the device only when they were given', () => {
  expect(deviceOf(browser, 'desktop', { theme: 'dark', locale: 'pl_PL' })).toMatchObject({
    theme: 'dark',
    locale: 'pl_PL',
  });
  expect(Object.keys(deviceOf(browser, 'desktop', {}))).toEqual([
    'browser',
    'browserVersion',
    'screenWidth',
    'screenHeight',
    'scale',
  ]);
});
