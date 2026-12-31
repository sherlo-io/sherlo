// What a scene's mocks answer in a real browser, each given list read back from JSON first, as a
// packed scene's is. The cases are those the mocking package runs on its fake page and its phone.
import type { Browser } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyWebMocks } from '../../mocking-engine/web.js';
import { ownPage } from '../drawWebScene.js';
import { packPart, splitStorage, unpackPart, type PagePart } from '../packedParts.js';
import { browserStorage, mockClock, mockRandom, mockRequest } from '../scenes.js';
import { closeBrowser, launchBrowser } from '../webScreen.js';

const SITE = 'https://site.test';
const API = 'https://api.test';
const LIVE = 'wss://api.test/live';

type Asked = { url: string; method?: string; body?: string };
/** The body is one character per byte. */
type Got = { status: number; type: string | null; total: string | null; body: string } | 'refused';

type MockCase = {
  name: string;
  given: PagePart[];
  requests?: [ask: Asked, gets: Partial<Exclude<Got, string>> | 'refused'][];
  sockets?: [url: string, gets: 'connecting' | 'closed 1008'][];
  told?: string[];
};

const requestRefused = (request: string): string =>
  `no mock rule matches ${request}. Add a mockRequest for it to the scene.`;
const socketRefused = (url: string): string =>
  `no mock rule matches WS ${url}. Add a mockRequest.socket for it to the scene.`;
const graphql = (body: object): Asked => ({
  url: `${API}/graphql`,
  method: 'POST',
  body: JSON.stringify(body),
});

const MOCK_CASES: MockCase[] = [
  {
    name: 'an address matches exactly, by its start or by a regular expression',
    given: [
      mockRequest({ url: `${API}/me` }, { body: 'exact' }),
      mockRequest({ url: `${API}/files/*` }, { body: 'start' }),
      mockRequest({ url: /ORDERS/gi }, { body: 'expression' }),
    ],
    requests: [
      [{ url: `${API}/me` }, { body: 'exact' }],
      [{ url: `${API}/me/more` }, 'refused'],
      [{ url: `${API}/files/1` }, { body: 'start' }],
      [{ url: `${API}/orders` }, { body: 'expression' }],
      [{ url: `${API}/orders` }, { body: 'expression' }],
    ],
    told: [requestRefused(`GET ${API}/me/more`)],
  },
  {
    name: 'an address matches however the browser spells it',
    given: [
      mockRequest({ url: 'https://one.test' }, { body: 'one' }),
      mockRequest({ url: 'https://API.test:443/find me?q={ż}' }, { body: 'spelled' }),
    ],
    requests: [
      [{ url: 'https://one.test/' }, { body: 'one' }],
      [{ url: 'https://one.test' }, { body: 'one' }],
      [{ url: `${API}/find%20me?q=%7B%C5%BC%7D` }, { body: 'spelled' }],
      [{ url: 'https://API.test:443/find me?q={ż}' }, { body: 'spelled' }],
    ],
  },
  {
    name: 'a path is of the site itself',
    given: [mockRequest({ url: '/api/me' }, { body: 'me' })],
    requests: [
      [{ url: '/api/me' }, { body: 'me' }],
      [{ url: `${API}/api/me` }, 'refused'],
    ],
    told: [requestRefused(`GET ${API}/api/me`)],
  },
  {
    name: 'a method is part of the match, and the last rule wins',
    given: [
      mockRequest({ url: `${API}/*` }, { body: 'first' }),
      mockRequest({ url: `${API}/*` }, { body: 'last' }),
      mockRequest({ url: `${API}/*`, method: 'POST' }, { body: 'posted' }),
    ],
    requests: [
      [{ url: `${API}/me` }, { body: 'last' }],
      [{ url: `${API}/me`, method: 'POST', body: 'x' }, { body: 'posted' }],
    ],
  },
  {
    name: 'a GraphQL operation is read from the address, the body and the query text',
    given: [mockRequest({ operationName: 'Me' }, { body: 'me' })],
    requests: [
      [{ url: `${API}/graphql?operationName=Me` }, { body: 'me' }],
      [graphql({ operationName: 'Me' }), { body: 'me' }],
      [graphql({ query: 'query Me { me { id } }' }), { body: 'me' }],
      [graphql({ operationName: 'Other' }), 'refused'],
    ],
    told: [requestRefused(`POST ${API}/graphql Other`)],
  },
  {
    name: 'an answer carries its status, headers and body',
    given: [
      mockRequest({ url: `${API}/json` }, { status: 201, body: { name: 'Ada' } }),
      mockRequest({ url: `${API}/text` }, { headers: { 'x-total': '7' }, body: 'all' }),
      mockRequest({ url: `${API}/bytes` }, { bodyBase64: 'iVBORw==' }),
    ],
    requests: [
      [{ url: `${API}/json` }, { status: 201, type: 'application/json', body: '{"name":"Ada"}' }],
      [{ url: `${API}/text` }, { status: 200, total: '7', body: 'all' }],
      [{ url: `${API}/bytes` }, { status: 200, body: '\x89PNG' }],
    ],
  },
  {
    name: 'a socket a rule answers is not told, and one no rule matches is',
    given: [
      mockRequest.socket({ url: `${LIVE}/wait` }, 'pending'),
      mockRequest.socket({ url: `${LIVE}/no` }, 'refuse'),
    ],
    sockets: [
      [`${LIVE}/wait`, 'connecting'],
      [`${LIVE}/no`, 'closed 1008'],
      [`${LIVE}/other`, 'closed 1008'],
    ],
    told: [socketRefused(`${LIVE}/other`)],
  },
  {
    name: 'with no mock nothing leaves the page',
    given: [],
    requests: [[{ url: `${API}/me` }, 'refused']],
    sockets: [[LIVE, 'closed 1008']],
    told: [requestRefused(`GET ${API}/me`), socketRefused(LIVE)],
  },
  {
    name: 'a passthrough never lets a socket out',
    given: [mockRequest.passthrough()],
    sockets: [[LIVE, 'closed 1008']],
    told: [socketRefused(LIVE)],
  },
];

let browser: Browser;
beforeAll(async () => {
  browser = await launchBrowser();
}, 60_000);
afterAll(closeBrowser);

/** A page of the site on the given parts, and what its mocks refused. */
async function openPage(given: PagePart[]) {
  const packed = JSON.stringify(given.map(packPart));
  const { declarations, storage } = splitStorage(
    (JSON.parse(packed) as PagePart[]).map(unpackPart)
  );
  const context = await browser.newContext({ proxy: { server: 'http://127.0.0.1:1' } });
  const page = await context.newPage();
  const told: string[] = [];
  await applyWebMocks(context, () => declarations, {
    siteOrigin: () => SITE,
    siteFile: async (path) => (path === '/' ? ownPage('<p>Site</p>') : undefined),
    onUnmocked: ({ message }) => told.push(message),
    storage: () => storage,
    passthroughAllowed: true,
  });
  await page.goto(SITE);
  return { page, told, close: () => context.close() };
}

/** Runs in the page. */
const askFor = async ({ url, ...init }: Asked): Promise<Got> => {
  try {
    const answer = await fetch(url, init);
    const bytes = new Uint8Array(await answer.arrayBuffer());
    return {
      status: answer.status,
      type: answer.headers.get('content-type'),
      total: answer.headers.get('x-total'),
      body: String.fromCharCode(...bytes),
    };
  } catch {
    return 'refused';
  }
};

/** Runs in the page: opens the sockets, and looks at each once all that must close have. */
const openSockets = async (sockets: NonNullable<MockCase['sockets']>): Promise<string[]> => {
  const closed = new Map<string, string>();
  const closing = sockets.map(([url, gets]) => {
    const socket = new WebSocket(url);
    const close = new Promise<void>((resolve) => {
      socket.onclose = ({ code }) => {
        closed.set(url, `closed ${code}`);
        resolve();
      };
    });
    return gets === 'connecting' ? undefined : close;
  });
  await Promise.all(closing);
  return sockets.map(([url]) => closed.get(url) ?? 'connecting');
};

describe.concurrent('what a scene is given, in a browser', () => {
  it.each(MOCK_CASES)('$name', async ({ given, requests = [], sockets = [], told = [] }) => {
    const opened = await openPage(given);
    for (const [asked, gets] of requests) {
      const got = await opened.page.evaluate(askFor, asked);
      if (gets === 'refused') expect(got).toBe('refused');
      else expect(got).toMatchObject(gets);
    }
    expect(await opened.page.evaluate(openSockets, sockets)).toEqual(
      sockets.map(([, gets]) => gets)
    );
    expect(opened.told).toEqual(told);
    await opened.close();
  });

  it('has the last clock and seed given, and a fixed one of each with none', async () => {
    const seenWith = async (given: PagePart[]) => {
      const { page, close } = await openPage(given);
      const seen = await page.evaluate(() => ({
        now: new Date().toISOString(),
        random: [Math.random(), Math.random()],
      }));
      await close();
      return seen;
    };
    const [last, first, only, none, noneAgain] = await Promise.all([
      seenWith([
        mockClock('2029-01-01T00:00:00Z'),
        mockRandom(1),
        mockClock('2030-01-01T00:00:00Z'),
        mockRandom(42),
      ]),
      seenWith([mockRandom(7)]),
      seenWith([mockRandom(42)]),
      seenWith([]),
      seenWith([]),
    ]);
    expect(last).toEqual({ now: '2030-01-01T00:00:00.000Z', random: only.random });
    expect(first.random).not.toEqual(only.random);
    expect(none.now).toBe('2026-01-15T12:00:00.000Z');
    expect(noneAgain).toEqual(none);
  });

  it('starts from every storage given, a later value over an earlier one', async () => {
    const { page, close } = await openPage([
      browserStorage({ local: { token: 'old', theme: 'dark' }, session: { tab: '1' } }),
      browserStorage({ local: { token: 'new' }, cookies: [{ name: 'sid', value: '7' }] }),
    ]);
    const seen = await page.evaluate(() => [
      localStorage.getItem('token'),
      localStorage.getItem('theme'),
      sessionStorage.getItem('tab'),
      document.cookie,
    ]);
    expect(seen).toEqual(['new', 'dark', '1', 'sid=7']);
    await close();
  });
});
