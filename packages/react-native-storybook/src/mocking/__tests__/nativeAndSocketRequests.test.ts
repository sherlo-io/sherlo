/**
 * The requests fetch does not make: those a native library sends itself, which native code answers
 * with the rules it was handed, and the WebSockets a screen opens.
 *
 * The phone is a fake: its Sherlo native module, React Native's WebSocketModule, and a WebSocket
 * class cut to what a client touches, which connects through that module as React Native's does.
 */
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import {
  __emitMessageFromTheConnection,
  __resetConnection,
  __resetPhone,
  __setPhone,
} from '../../__tests__/__mocks__/react-native';
import { storyRunsOf } from '../../__tests__/mocking/storyRuns';
import type { NetworkMockDeclaration } from '../../interface';

/** The close code a refused socket's screen is told: the WebSocket "policy violation" code. */
const SOCKET_REFUSED_CODE = 1008;

const realFetch = globalThis.fetch;

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  globalThis.fetch = realFetch;
  delete (globalThis as any).__sherloStillReal;
  __resetPhone();
  __resetConnection();
});

type PhoneOptions = {
  mode?: string;
  /** A native build from before request rules were handed to native code. */
  older?: boolean;
  /** A capture run, as the bundler's watcher reports one. */
  capture?: boolean;
  /** The address the JavaScript was loaded from. */
  bundle?: string;
};

async function phoneStarting({ mode = 'testing', older, capture, bundle }: PhoneOptions = {}) {
  const handed: Array<{ unmatched: string; bundlerOrigin: string; rules: any[] }> = [];
  __setPhone({
    constants: { mode },
    methods: {
      addListener: () => {},
      ...(!older && {
        setNativeRequestAnswers: (json: string) => handed.push(JSON.parse(json)) > 0,
      }),
    },
  });
  vi.resetModules();
  (globalThis as any).__sherloStillReal = capture && {
    isTesting: true,
    isCapture: () => true,
    startStory: () => {},
    readStory: () => [],
  };

  const rn: any = await import('react-native');
  vi.spyOn(rn.TurboModuleRegistry, 'getEnforcing').mockImplementation(
    () => rn.NativeModules.SherloModule
  );
  const scriptURL = bundle ?? 'http://localhost:8082/index.bundle?platform=ios';
  rn.NativeModules.SourceCode = { scriptURL };

  const connected: string[] = [];
  const socketModule = {
    connect: (url: string, _protocols: unknown, _options: unknown, _id: number) => {
      connected.push(url);
    },
    close: (_code: number, _reason: string, _id: number) => {},
  };
  const { connect, close } = socketModule;
  rn.NativeModules.WebSocketModule = socketModule;

  let nextId = 0;
  class Socket {
    static CONNECTING = 0;
    static OPEN = 1;
    static CLOSING = 2;
    static CLOSED = 3;

    readyState = 0;
    onopen: ((event: any) => void) | null = null;
    onerror: ((event: any) => void) | null = null;
    onclose: ((event: any) => void) | null = null;
    onmessage: ((event: any) => void) | null = null;
    private readonly id = nextId++;

    constructor(readonly url: string) {
      rn.DeviceEventEmitter.addListener('websocketClosed', (event: any) => {
        if (event.id !== this.id) return;
        this.readyState = Socket.CLOSED;
        this.onclose?.(event);
      });
      socketModule.connect(url, null, { headers: {} }, this.id);
    }

    close(code = 1000, reason = ''): void {
      this.readyState = Socket.CLOSING;
      socketModule.close(code, reason, this.id);
    }
  }
  /** An app's own class, bound to React Native's before the SDK was in. */
  class AppSocket extends Socket {}
  vi.stubGlobal('WebSocket', Socket);

  const network = vi.fn(async () => new Response('from the network'));
  globalThis.fetch = network;

  const app = await import('..');
  const refusals: Error[] = [];

  return {
    app,
    handed,
    connected,
    refusals,
    Socket,
    AppSocket,
    socketModuleUntouched: () => socketModule.connect === connect && socketModule.close === close,
    activate(...rules: NetworkMockDeclaration[]) {
      storyRunsOf(app).activate(rules, {
        recordError: (refusal) => refusals.push(refusal as Error),
      });
    },
    /** A socket, and every event it fires: `open`, `close:<code>` and so on. */
    open(url: string, Class: typeof Socket = Socket) {
      const socket = new Class(url);
      const events: string[] = [];
      socket.onopen = () => events.push('open');
      socket.onerror = () => events.push('error');
      socket.onmessage = () => events.push('message');
      socket.onclose = (event) => events.push(`close:${event.code}`);
      return { socket, events };
    },
  };
}

const API = 'https://api.sherlo.invalid';
const SUBSCRIPTIONS = 'wss://subscriptions.sherlo.invalid/graphql';
const OTHER_RULE = { url: `${API}/*` };
/** Made before the app rendered, with no fake that matched it. */
const unmatched = { scope: 'background', rule: 'no-fake-matched', stack: expect.any(String) };

it('the rules go to the native side, GraphQL stays in JavaScript, a shipped app gets nothing', async () => {
  const phone = await phoneStarting({ mode: 'storybook' });
  const { mockRequest } = phone.app;
  const bytesOf = (rule: { bodyBase64: string }) =>
    Buffer.from(rule.bodyBase64, 'base64').toString('utf8');

  phone.activate(
    mockRequest({ method: 'POST', url: `${API}/save` }, { status: 201, body: { name: 'Ada' } }),
    mockRequest(
      { url: 'https://pictures.example/*' },
      { headers: { 'content-type': 'image/png' }, bodyBase64: 'iVBORw0KGgo=' }
    ),
    mockRequest({ url: /\/photos\/\d+$/i }, { body: 'zażółć' }),
    mockRequest({ operationName: 'GetUser' }, { body: { data: {} } })
  );

  expect(phone.handed.at(-1)).toMatchObject({
    unmatched: 'refusal',
    bundlerOrigin: 'http://localhost:8082',
    rules: [
      // Last declared first: native code takes the first match, JavaScript the last.
      { url: { kind: 'regex', value: '\\/photos\\/\\d+$', ignoreCase: true }, status: 200 },
      { url: { kind: 'regex' } },
      { method: 'POST', url: { kind: 'regex' }, status: 201 },
    ],
  });
  const [text, picture, json] = phone.handed.at(-1)!.rules;
  // The site of an address is matched in any case, its path as written.
  const answers = (rule: typeof json, url: string) => new RegExp(rule.url.value).test(url);
  expect(answers(picture, 'https://PICTURES.example/a.png')).toBe(true);
  expect(answers(picture, 'https://pictures.example.org/a.png')).toBe(false);
  expect(answers(json, `${API}/save`)).toBe(true);
  expect(answers(json, `${API}/save/2`)).toBe(false);
  expect(answers(json, `${API}/Save`)).toBe(false);
  expect(phone.handed.at(-1)!.rules).toHaveLength(3);
  expect(picture).toMatchObject({
    headers: { 'content-type': 'image/png' },
    bodyBase64: 'iVBORw0KGgo=',
  });
  expect(bytesOf(text)).toBe('zażółć');
  expect(json.headers).toMatchObject({ 'content-type': 'application/json' });
  expect(bytesOf(json)).toBe('{"name":"Ada"}');

  // A request no native rule matches gets what fetch would give it.
  const unmatchedOnes = () => phone.handed.at(-1)!.unmatched;
  phone.activate(mockRequest(OTHER_RULE, { body: 'a' }), mockRequest.passthrough());
  expect(unmatchedOnes()).toBe('passthrough');

  phone.app.setDiscover(true);
  phone.activate(mockRequest(OTHER_RULE, { body: 'a' }));
  expect(unmatchedOnes()).toBe('held');
  phone.app.setDiscover(false);

  phone.activate();
  expect(phone.handed.at(-1)).toMatchObject({ unmatched: 'passthrough', rules: [] });
  phone.activate(mockRequest(OTHER_RULE, { body: 'a' }));
  phone.app.clearMocks();
  expect(phone.handed.at(-1)).toMatchObject({ unmatched: 'passthrough', rules: [] });

  // A capture story with no network mock lets every native request through.
  const capture = await phoneStarting({ capture: true });
  capture.activate();
  expect(capture.handed).toHaveLength(1);
  expect(capture.handed[0]).toMatchObject({ unmatched: 'passthrough', rules: [] });

  // Native code starts answering once it is first handed rules, so a shipped app hands it none.
  const shipped = await phoneStarting({ mode: 'default' });
  shipped.activate(shipped.app.mockRequest(OTHER_RULE, { body: 'a' }));
  shipped.app.clearMocks();
  expect(shipped.handed).toEqual([]);
});

it('an older native build still runs', async () => {
  const phone = await phoneStarting({ older: true });

  phone.activate(phone.app.mockRequest(OTHER_RULE, { body: 'faked' }));

  await expect((await fetch(`${API}/a`)).text()).resolves.toBe('faked');
  expect(() => phone.app.clearMocks()).not.toThrow();
});

it('a request seen by native and JavaScript is listed once, and native refusals and downloads are listed', async () => {
  vi.useFakeTimers();
  // React Native's fetch opens and sends a global XMLHttpRequest, which is wrapped as well.
  class Xhr {
    open(_method: string, _url: string): void {}
    send(): void {}
    setRequestHeader(): void {}
  }
  vi.stubGlobal('XMLHttpRequest', Xhr);
  const phone = await phoneStarting();
  const { app } = phone;
  globalThis.fetch = async (url) => {
    const xhr = new (globalThis as any).XMLHttpRequest();
    xhr.open('GET', url);
    xhr.send();
    return new Response('ok');
  };
  const nativeMeets = (request: object, event = 'SherloUnansweredRequest') =>
    __emitMessageFromTheConnection({ ...request }, event);
  const listed = () => app.unansweredRequests().map(({ url, rule }) => [url, rule]);

  phone.activate(app.mockRequest.passthrough());
  await fetch(API);
  nativeMeets({ method: 'GET', url: `${API}/` });
  expect(app.unansweredRequests()).toEqual([{ method: 'GET', url: API }]);

  // The echo was used up, so the same request from native code is one of its own.
  nativeMeets({ method: 'GET', url: `${API}/` });
  expect(app.unansweredRequests()).toHaveLength(2);

  // A request the app makes over XMLHttpRequest itself is listed, once.
  const xhr = new (globalThis as any).XMLHttpRequest();
  xhr.open('GET', `${API}/xhr`);
  xhr.send();
  expect(app.unansweredRequests()).toHaveLength(3);

  // An echo is only waited for so long.
  await fetch(`${API}/late`);
  vi.advanceTimersByTime(5000);
  nativeMeets({ method: 'GET', url: `${API}/late` });
  expect(app.unansweredRequests()).toHaveLength(5);
  expect(phone.refusals).toEqual([]);

  // Native refusals and background downloads are refusals even where requests are let through.
  nativeMeets({ method: 'GET', url: 'https://cdn.example/big.zip', rule: 'native-ios' });
  nativeMeets({ method: 'POST', url: 'https://crash.example/report', rule: 'native-android' });
  expect(app.unansweredRequests().slice(5)).toEqual([
    { method: 'GET', url: 'https://cdn.example/big.zip', scope: 'background', rule: 'native-ios' },
    {
      method: 'POST',
      url: 'https://crash.example/report',
      scope: 'background',
      rule: 'native-android',
    },
  ]);
  expect(phone.refusals).toHaveLength(2);

  app.clearMocks();
  phone.refusals.length = 0;
  phone.activate(app.mockRequest(OTHER_RULE, { body: 'a' }));
  nativeMeets({ method: 'get', url: 'https://pictures.example/cat.png', contentType: 'image/png' });
  expect(app.unansweredRequests()).toEqual([
    {
      method: 'GET',
      url: 'https://pictures.example/cat.png',
      contentType: 'image/png',
      scope: 'background',
      rule: 'no-fake-matched',
    },
  ]);
  expect(phone.refusals[0].name).toBe('UnmockedRequestError');
  expect(phone.refusals[0].message).toBe(
    'no mock rule matches GET https://pictures.example/cat.png. Add a rule for it, or let it through.'
  );

  // A rule name Sherlo does not know is not taken over, and news of another kind lists nothing.
  nativeMeets({ method: 'GET', url: 'https://x.example/', rule: 'something-else' });
  nativeMeets({ method: 'GET' });
  nativeMeets({ method: 'GET', url: 'https://other.example/' }, 'SherloMessage');
  expect(listed().slice(1)).toEqual([['https://x.example/', 'no-fake-matched']]);

  const refusedByThen = phone.refusals.length;
  app.clearMocks();
  nativeMeets({ method: 'GET', url: 'https://after.example/' });
  expect(listed()).toEqual([]);
  expect(phone.refusals).toHaveLength(refusedByThen);
});

it('an unmocked socket is refused or waits, and the bundler’s own are left alone', async () => {
  vi.useFakeTimers();
  const phone = await phoneStarting();
  const { app } = phone;
  const { mockRequest } = app;
  const tick = () => vi.advanceTimersByTimeAsync(0);
  const refused = `close:${SOCKET_REFUSED_CODE}`;

  // A rule for requests answers no socket, and letting requests through lets none through.
  phone.activate(
    mockRequest({ url: SUBSCRIPTIONS }, { body: 'for requests' }),
    mockRequest.passthrough()
  );
  const unmocked = phone.open(SUBSCRIPTIONS);
  expect(unmocked.events, 'nothing fires before the app can listen').toEqual([]);
  await tick();
  expect(unmocked.events).toEqual([refused]);
  expect(unmocked.socket.readyState).toBe(phone.Socket.CLOSED);
  expect(app.unansweredRequests()).toEqual([{ method: 'WS', url: SUBSCRIPTIONS, ...unmatched }]);
  expect(phone.refusals.map(({ message }) => message)).toEqual([
    `no mock rule matches WS ${SUBSCRIPTIONS}. Add a rule for it.`,
  ]);

  // The bundler's sockets and React DevTools are the developer's tools, never the screen's.
  phone.refusals.length = 0;
  const tools = [
    'ws://localhost:8082/hot',
    // React Native hands Fast Refresh's socket to the native module with an http address.
    'http://localhost:8082/hot',
    'ws://localhost:8082/message',
    'ws://127.0.0.1:8082/inspector/debug?device=1&page=1',
    'ws://[::1]:8082/hot',
    'ws://10.0.2.2:8082/hot',
    'ws://localhost:8097',
  ];
  tools.forEach((url) => phone.open(url));
  const strangers = [
    'ws://api.sherlo.invalid:8082/hot',
    'ws://localhost:9999/hot',
    'ws://localhost:8098',
  ].map((url) => phone.open(url));
  await tick();
  expect(phone.connected).toEqual(tools);
  expect(strangers.map(({ events }) => events)).toEqual([[refused], [refused], [refused]]);

  // The bundler may be spelled another way than the socket's address.
  for (const host of ['[::1]', '10.0.2.2']) {
    const elsewhere = await phoneStarting({ bundle: `http://${host}:8082/index.bundle` });
    elsewhere.activate(mockRequest(OTHER_RULE, { body: 'a' }));
    elsewhere.open('ws://localhost:8082/hot');
    expect(elsewhere.connected, host).toEqual(['ws://localhost:8082/hot']);
  }

  // A fake leaves the socket waiting or refuses it, matched by address, start or pattern.
  const faked = await phoneStarting();
  faked.activate(
    faked.app.mockRequest.socket({ url: /subscriptions/ }, 'pending'),
    faked.app.mockRequest.socket({ url: 'wss://subscriptions.sherlo.invalid/*' }, 'refuse'),
    faked.app.mockRequest.socket({ url: SUBSCRIPTIONS }, 'pending')
  );
  const waiting = faked.open(SUBSCRIPTIONS);
  const turnedAway = faked.open(`${SUBSCRIPTIONS}/other`);
  await vi.advanceTimersByTimeAsync(10 * 60_000);
  expect(waiting.events).toEqual([]);
  expect(waiting.socket.readyState).toBe(faked.Socket.CONNECTING);
  expect(turnedAway.events).toEqual([refused]);
  expect(faked.connected).toEqual([]);
  expect(faked.refusals).toEqual([]);
  expect(faked.app.unansweredRequests()).toEqual([
    expect.objectContaining({ url: `${SUBSCRIPTIONS}/other`, rule: 'fake-refused' }),
  ]);

  // A waiting socket the app closes ends with the app's own code, on the next tick.
  waiting.socket.close(4499, 'Terminated');
  await tick();
  expect(waiting.events).toEqual(['close:4499']);
  expect(waiting.socket.readyState).toBe(faked.Socket.CLOSED);

  // A screen's own socket fake wins over the shared one for the same address.
  const scene = await phoneStarting();
  const { activateSceneMocks } = await import('../../storyMocks');
  await activateSceneMocks(
    'scene--sockets',
    [
      // The shared setup runs first, the screen's own file last, as a screen loads them.
      {
        mocks: [scene.app.mockRequest.socket({ url: SUBSCRIPTIONS }, 'refuse')],
        origin: 'shared',
      },
      {
        mocks: [scene.app.mockRequest.socket({ url: SUBSCRIPTIONS }, 'pending')],
        origin: 'scene file',
      },
    ],
    './src/Scene.stories.tsx'
  );
  const own = scene.open(SUBSCRIPTIONS);
  await tick();
  expect(own.events).toEqual([]);
  expect(own.socket.readyState).toBe(scene.Socket.CONNECTING);
});

it('sockets stay held when React Native alone keeps its socket module, weakly', async () => {
  setFlagsFromString('--expose_gc');
  const collectGarbage: () => void = runInNewContext('gc');
  const phone = await phoneStarting();
  const rn: any = await import('react-native');
  const connected: string[] = [];
  let kept: WeakRef<object> | null = null;
  // As TurboModuleBinding does: the same object while it lives, a fresh one afterwards. No spy: a
  // spy remembers what it returned, which would keep the object alive.
  rn.TurboModuleRegistry.get = () => {
    const living = kept?.deref();
    if (living) return living;
    const fresh = { connect: (url: string) => connected.push(url), close: () => {} };
    kept = new WeakRef(fresh);
    return fresh;
  };

  phone.activate(phone.app.mockRequest.socket({ url: SUBSCRIPTIONS }, 'pending'));
  // A WeakRef keeps its object until the running job ends.
  await new Promise(setImmediate);
  collectGarbage();
  rn.TurboModuleRegistry.get('WebSocketModule').connect(SUBSCRIPTIONS, null, {}, 1);

  expect(connected).toEqual([]);
});

it('classes deriving WebSocket still work, and an ordinary app’s sockets are untouched', async () => {
  vi.useFakeTimers();
  const phone = await phoneStarting();
  phone.activate(phone.app.mockRequest(OTHER_RULE, { body: 'a' }));
  class Later extends phone.Socket {}

  const sockets = [phone.AppSocket, Later].map((Class) => phone.open(SUBSCRIPTIONS, Class));
  await vi.advanceTimersByTimeAsync(0);

  expect(phone.connected).toEqual([]);
  expect(sockets[0].socket).toBeInstanceOf(phone.AppSocket);
  expect(sockets[1].socket).toBeInstanceOf(Later);
  const closedByRefusal = [`close:${SOCKET_REFUSED_CODE}`];
  expect(sockets.map(({ events }) => events)).toEqual([closedByRefusal, closedByRefusal]);

  // With no network fake a capture lets the socket through and lists it by its address alone.
  const capture = await phoneStarting({ capture: true });
  capture.activate();
  capture.open(SUBSCRIPTIONS);
  expect(capture.connected).toEqual([SUBSCRIPTIONS]);
  expect(capture.app.unansweredRequests()).toEqual([{ method: 'WS', url: SUBSCRIPTIONS }]);

  // Outside a capture it is the app's own socket.
  const storybook = await phoneStarting({ mode: 'storybook' });
  storybook.activate();
  storybook.open(SUBSCRIPTIONS, storybook.AppSocket);
  expect(storybook.connected).toEqual([SUBSCRIPTIONS]);
  expect(storybook.app.unansweredRequests()).toEqual([]);

  const shipped = await phoneStarting({ mode: 'default' });
  shipped.activate(shipped.app.mockRequest.socket({ url: SUBSCRIPTIONS }, 'pending'));
  shipped.open(SUBSCRIPTIONS);
  expect(shipped.socketModuleUntouched()).toBe(true);
  expect(shipped.connected).toEqual([SUBSCRIPTIONS]);
});
