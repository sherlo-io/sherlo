/**
 * The requests a captured screen made that no rule answered, listed so the missing rules can be
 * written. The record says what was asked for and never carries a value from a request body.
 */
import { __resetPhone, __setPhone } from '../../__tests__/__mocks__/react-native';
import { storyRunsOf } from '../../__tests__/mocking/storyRuns';
import type { NetworkMockDeclaration } from '../../interface';

const BASE = 'https://mocking.sherlo.invalid';

const realFetch = globalThis.fetch;

afterEach(() => {
  vi.unstubAllGlobals();
  globalThis.fetch = realFetch;
  delete (globalThis as any).__sherloStillReal;
  __resetPhone();
});

/** A capture run, or an app merely showing its stories when `mode` is 'storybook'. */
async function appStarting(mode = 'testing') {
  __setPhone({ constants: { mode } });
  vi.resetModules();
  // As the bundler's watcher reports it: every testing run of this bundle is a capture.
  (globalThis as any).__sherloStillReal = {
    isTesting: true,
    isCapture: () => mode === 'testing',
    startStory: () => {},
    readStory: () => [],
  };
  const network = vi.fn(async () => new Response('from the network'));
  globalThis.fetch = network;
  const rn: any = await import('react-native');
  const sockets = { connect: vi.fn(), close: vi.fn() };
  rn.NativeModules.WebSocketModule = sockets;
  const app = await import('../../mocking');
  const { rememberAppMetadataCollector } = await import('../../appMetadata');
  const refusals: string[] = [];

  return {
    app,
    network,
    refusals,
    /** What React Native's WebSocket does for a socket the screen opens. */
    openSocket: (url: string) => sockets.connect(url, null, {}, 1),
    /** The screen draws for the first time. */
    firstRender: () =>
      rememberAppMetadataCollector(() => ({ viewProps: {}, texts: [], generations: [] })),
    screen(...rules: NetworkMockDeclaration[]) {
      storyRunsOf(app).activate(rules, {
        recordError: (refusal) => refusals.push((refusal as Error).message),
      });
    },
  };
}

const ask = (url: string, init?: RequestInit) => fetch(url, init).catch(() => {});

function post(contentType: string, body: string): RequestInit {
  return { method: 'POST', headers: { 'Content-Type': contentType }, body };
}

const refused = { rule: 'no-fake-matched', stack: expect.any(String) };

it('a capture lists unmatched and passed requests in order, per story, naming the rule', async () => {
  const { app, screen, firstRender, refusals, openSocket } = await appStarting();
  const known = app.mockRequest({ url: `${BASE}/known` }, { body: 'known' });
  screen(known, app.mockRequest.socket({ url: 'wss://live.sherlo.invalid/*' }, 'refuse'));

  // A service the app starts at launch asks before the screen is drawn.
  await ask('https://sdk.vendor.invalid/config');
  firstRender();
  await ask(`${BASE}/known`);
  await ask(`${BASE}/orders`);
  await ask(`${BASE}/profile`, { method: 'POST' });
  await ask(`${BASE}/orders`);
  openSocket('wss://live.sherlo.invalid/feed');

  expect(app.unansweredRequests()).toEqual([
    { method: 'GET', url: 'https://sdk.vendor.invalid/config', scope: 'background', ...refused },
    { method: 'GET', url: `${BASE}/orders`, scope: 'screen', ...refused },
    { method: 'POST', url: `${BASE}/profile`, scope: 'screen', ...refused },
    { method: 'GET', url: `${BASE}/orders`, scope: 'screen', ...refused },
    {
      method: 'WS',
      url: 'wss://live.sherlo.invalid/feed',
      scope: 'screen',
      rule: 'fake-refused',
      stack: expect.any(String),
      // The fake's own line, so the report can say where it was declared.
      fakeAt: expect.stringContaining('unansweredRequests.test'),
    },
  ]);
  expect(refusals.at(-1)).toBe(
    `no mock rule matches GET ${BASE}/orders. Add a rule for it, or let it through.`
  );

  screen(app.mockRequest.passthrough());
  expect(app.unansweredRequests()).toEqual([]);
  await ask(`${BASE}/flags`);
  expect(app.unansweredRequests()).toEqual([{ method: 'GET', url: `${BASE}/flags` }]);

  // A screen with no network rule at all is listed too.
  screen();
  await expect((await fetch(`${BASE}/flags`)).text()).resolves.toBe('from the network');
  await ask(`${BASE}/orders`);
  expect(app.unansweredRequests()).toEqual([
    { method: 'GET', url: `${BASE}/flags` },
    { method: 'GET', url: `${BASE}/orders` },
  ]);

  const outside = await appStarting('storybook');
  outside.screen();
  await ask(`${BASE}/flags`);
  expect(globalThis.fetch).toBe(outside.network);
  expect(outside.app.unansweredRequests()).toEqual([]);
});

it('a JSON or form body reaches the record masked, and other plain text only cut short', async () => {
  const { app, screen } = await appStarting();
  screen(app.mockRequest({ url: `${BASE}/known` }, { body: 'known' }));
  const sent = async (contentType: string, body: string) => {
    await ask(`${BASE}/login`, post(contentType, body));
    return app.unansweredRequests().at(-1)!.bodyExcerpt;
  };

  await expect(
    sent(
      'application/json',
      JSON.stringify({
        operationName: 'Orders',
        query: '{ o }',
        first: 5,
        ok: false,
        tags: ['secret-tag'],
        user: { password: 'secret-json', query: 'secret-query' },
      })
    )
  ).resolves.toBe(
    '{"operationName":"Orders","query":"{ o }","first":5,"ok":false,"tags":["<text>"],"user":{"password":"<text>","query":"<t'
  );
  await expect(
    sent('application/x-www-form-urlencoded', 'password=secret+form&page=2&query=%7Bx%7D')
  ).resolves.toBe('password=<text>&page=2&query=%7Bx%7D');

  // A string sent by fetch with no Content-Type is plain text, so an app's JSON arrives as such.
  await expect(
    sent('text/plain;charset=UTF-8', JSON.stringify({ password: 'secret-plain' }))
  ).resolves.toBe('{"password":"<text>"}');
  await expect(sent('text/plain', JSON.stringify(['secret-listed']))).resolves.toBe('["<text>"]');

  // What cannot be read key by key is left out altogether.
  await expect(sent('application/json', '{"token": secret-broken')).resolves.toBeUndefined();
  await expect(sent('application/octet-stream', 'secret-binary')).resolves.toBeUndefined();
  await expect(sent('text/html', '<p>secret-page</p>')).resolves.toBeUndefined();
  expect(JSON.stringify(app.unansweredRequests())).not.toContain('secret-');

  // A body sent as plain text has no keys to mask by: its first 120 characters are kept.
  await expect(sent('text/plain', 'a'.repeat(300))).resolves.toBe('a'.repeat(120));
});

it('the record keeps content type, query parameters, query hash and at most 20 stack lines', async () => {
  /** A request a library sends itself over XMLHttpRequest, cut to what it calls. */
  class Xhr {
    open(_method: string, _url: string): void {}
    setRequestHeader(_name: string, _value: string): void {}
    send(_body?: string): void {}
  }
  vi.stubGlobal('XMLHttpRequest', Xhr);
  const { app, screen } = await appStarting();
  screen(app.mockRequest({ url: `${BASE}/known` }, { body: 'known' }));

  const extensions = encodeURIComponent(
    JSON.stringify({ persistedQuery: { sha256Hash: 'abcdef0123456789abcdef' } })
  );
  const persisted = `${BASE}/graphql?page=2&extensions=${extensions}`;
  await ask(persisted);
  await ask(`${BASE}/graphql`, post('application/json', '{"operationName":"Orders"}'));

  const limit = Error.stackTraceLimit;
  Error.stackTraceLimit = 80;
  const deep = async (depth: number): Promise<void> => {
    if (depth > 0) await deep(depth - 1);
    else await ask(`${BASE}/deep`);
  };
  await deep(40);
  Error.stackTraceLimit = limit;

  const xhr = new (globalThis as any).XMLHttpRequest();
  xhr.open('PUT', `${BASE}/avatar`);
  xhr.setRequestHeader('Content-Type', 'application/json');
  xhr.send('{"size":3}');
  expect(app.unansweredRequests().at(-1)).toMatchObject({
    method: 'PUT',
    contentType: 'application/json',
    bodyExcerpt: '{"size":3}',
  });

  const [get, named, fromDeep] = app.unansweredRequests();
  expect(get).toMatchObject({ url: persisted, operation: 'persisted abcdef012345' });
  expect(named).toMatchObject({ contentType: 'application/json', operation: 'Orders' });
  const lines = fromDeep.stack!.split('\n');
  expect(lines.length).toBeGreaterThan(15);
  expect(lines.length).toBeLessThanOrEqual(20);
});
