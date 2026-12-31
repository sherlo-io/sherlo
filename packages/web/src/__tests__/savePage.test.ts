import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Browser, chromium } from 'playwright-core';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { BROWSER_SETTINGS, drawWebScene, WEB_DEVICES } from '../drawWebScene.js';
import { pictureDifference } from '../pictureDifference.js';
import { pageSaver } from '../savePage.js';

const DOT =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const PAGE = `<!doctype html><html lang="en"><head>
<meta name="csrf-token" content="s3cr3t">
<link rel="stylesheet" href="/look.css"></head><body>
<h1 onclick="alert(1)">Cart</h1>
<a href="javascript:alert(2)">run</a> <a href="/next">next</a>
<img src="/dot.png" width="40" height="40">
<input id="who"><input type="checkbox" id="agree"><textarea id="note"></textarea>
<input type="password" id="pin" style="display:none">
<canvas id="chart" width="60" height="30"></canvas>
<div id="host"></div>
<div id="list" style="height: 40px; overflow: auto"><p>one</p><p>two</p><p>three</p></div>
<script>
list.scrollTop = 30;
who.value = 'Ada'; agree.checked = true; note.value = 'two\\nlines'; pin.value = 's3cr3t';
chart.getContext('2d').fillRect(5, 5, 40, 20);
host.attachShadow({ mode: 'open' }).innerHTML = '<style>p { color: green }</style><p>inside</p>';
const sheet = new CSSStyleSheet();
sheet.replaceSync('h1 { letter-spacing: 6px }');
document.adoptedStyleSheets = [sheet];
document.querySelector('h1').dataset.testid = 'done';
</script></body></html>`;

let siteDir: string;
let browser: Browser;

beforeAll(async () => {
  siteDir = await mkdtemp(join(tmpdir(), 'save-page-'));
  await writeFile(join(siteDir, 'index.html'), PAGE);
  await writeFile(
    join(siteDir, 'look.css'),
    'body { background: #eef url("/dot.png") no-repeat } a:link { border: 3px solid red }'
  );
  await writeFile(join(siteDir, 'dot.png'), Buffer.from(DOT, 'base64'));
  browser = await chromium.launch();
});

afterAll(async () => {
  await browser.close();
  await rm(siteDir, { recursive: true, force: true });
});

const scene = { id: 'cart', name: 'Cart/Full', open: '/', given: [], play: [], ready: 'done' };

it('keeps the page as in the picture, in one file that runs and asks for nothing', async () => {
  const { png, savedPage, error } = await drawWebScene(browser, {
    siteDir,
    scene,
    target: 'desktop',
    savePage: true,
  });
  expect(error).toBeUndefined();
  expect(savedPage).not.toMatch(/<script|onclick|javascript:|s3cr3t|\/next|look\.css|dot\.png/);

  const context = await browser.newContext({
    ...WEB_DEVICES.desktop,
    ...BROWSER_SETTINGS,
    javaScriptEnabled: false,
  });
  const asked: string[] = [];
  await context.route('**/*', (route) => {
    const url = route.request().url();
    if (url === 'https://saved.test/') {
      return route.fulfill({ body: savedPage, contentType: 'text/html' });
    }
    asked.push(url);
    return route.abort();
  });
  const page = await context.newPage();
  await page.goto('https://saved.test/');
  const again = await page.screenshot({ animations: 'disabled', caret: 'hide' });
  await context.close();
  expect(asked).toEqual([]);
  expect(pictureDifference(png, again)).toBeUndefined();
});

it('keeps a picture that was redirected to', async () => {
  const server = createServer((request, response) => {
    if (request.url === '/moved.png') response.writeHead(302, { location: '/dot.png' }).end();
    else if (request.url === '/dot.png') {
      response.setHeader('content-type', 'image/png').end(Buffer.from(DOT, 'base64'));
    } else response.setHeader('content-type', 'text/html').end('<img src="/moved.png">');
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const context = await browser.newContext();
  try {
    const save = pageSaver(context);
    const page = await context.newPage();
    await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
    expect(await save(page)).toContain(`src="data:image/png;base64,${DOT}"`);
  } finally {
    await context.close();
    server.close().closeAllConnections();
  }
});

it('keeps no page when none is asked for', async () => {
  const drawn = await drawWebScene(browser, { siteDir, scene, target: 'desktop' });
  expect(drawn).not.toHaveProperty('savedPage');
});
