/**
 * A mocked module as the app meets it: the stand-in the bundler puts over a module answers the
 * fake for what a story names and the real module for everything else.
 */
import { __resetPhone, __setPhone } from '../../__tests__/__mocks__/react-native';
import { storyRunsOf } from '../../__tests__/mocking/storyRuns';

type Exports = Record<string, any>;

/** The SDK as an app starting on a phone in `mode` loads it. */
async function mockingOn(mode: 'default' | 'storybook' | 'testing' = 'testing') {
  __setPhone({ constants: { mode } });
  vi.resetModules();
  const sdk = await import('..');
  return { ...sdk, ...storyRunsOf(sdk) };
}

afterEach(__resetPhone);

it('a mocked part is replaced and every other export stays real', async () => {
  const { standIn, activate, clearMocks } = await mockingOn();

  class RealClient {
    name = 'real';
  }
  class FakeClient {
    name = 'fake';
  }
  const esModule = <T extends Exports>(exports: T) => ({ __esModule: true, ...exports });
  const rows: Array<{
    what: string;
    real: any;
    mock: any;
    read: (shim: any) => unknown;
    fake: unknown;
    unmocked: unknown;
  }> = [
    {
      what: 'function',
      real: esModule({ greet: () => 'real greet', PI: 3 }),
      mock: { greet: () => 'fake greet' },
      read: (shim) => [shim.greet(), shim.PI, Object.keys(shim).sort()],
      fake: ['fake greet', 3, ['PI', '__esModule', 'greet']],
      unmocked: ['real greet', 3, ['PI', '__esModule', 'greet']],
    },
    {
      what: 'constant, with a name the real module has not',
      real: esModule({ MAX: 10, MIN: 1 }),
      mock: { MAX: undefined, EXTRA: 'only faked' },
      read: (shim) => [shim.MAX, shim.MIN, shim.EXTRA, 'EXTRA' in shim, 'MIN' in shim],
      fake: [undefined, 1, 'only faked', true, true],
      unmocked: [10, 1, undefined, false, true],
    },
    {
      what: 'nested object',
      real: esModule({
        client: { users: { get: () => 'real get', list: () => 'real list' }, version: 3 },
      }),
      mock: { client: { users: { get: () => 'fake get' } } },
      read: (shim) => [shim.client.users.get(), shim.client.users.list(), shim.client.version],
      fake: ['fake get', 'real list', 3],
      unmocked: ['real get', 'real list', 3],
    },
    {
      what: 'default export of an ES module',
      real: esModule({ default: () => 'real default', helper: () => 'real helper' }),
      mock: { default: () => 'fake default' },
      read: (shim) => [shim.default(), shim.helper(), shim.__esModule],
      fake: ['fake default', 'real helper', true],
      unmocked: ['real default', 'real helper', true],
    },
    {
      what: 'CommonJS module',
      real: { helper: () => 'real helper', other: 'real other' },
      mock: { helper: () => 'fake helper' },
      read: (shim) => [shim.helper(), shim.other, '__esModule' in shim],
      fake: ['fake helper', 'real other', false],
      unmocked: ['real helper', 'real other', false],
    },
    {
      // `module.exports = fn`: a fake of the whole export is a factory answering the callable.
      what: 'callable export',
      real: Object.assign((a: number, b: number) => a + b, { flavor: 'real' }),
      mock: () => (a: number, b: number) => a * b,
      read: (shim) => [shim(2, 3), shim.flavor],
      fake: [6, 'real'],
      unmocked: [5, 'real'],
    },
    {
      what: 'callable export with one property faked',
      real: Object.assign((a: number, b: number) => a + b, { extra: () => 'real extra' }),
      mock: { extra: () => 'fake extra' },
      read: (shim) => [shim(4, 5), shim.extra()],
      fake: [9, 'fake extra'],
      unmocked: [9, 'real extra'],
    },
    {
      what: 'constructed class export',
      real: RealClient,
      mock: () => FakeClient,
      read: (shim) => new shim().name,
      fake: 'fake',
      unmocked: 'real',
    },
  ];

  for (const { what, real, mock, read, fake, unmocked } of rows) {
    const shim = standIn(what, real) as any;
    expect(read(shim), what).toEqual(unmocked);

    activate({ [what]: mock });
    expect(read(shim), what).toEqual(fake);

    clearMocks();
    expect(read(shim), what).toEqual(unmocked);
  }

  // An import keeps what it read first: a default taken before the mock went on still follows it.
  const shim = standIn('early', {
    __esModule: true,
    default: { getItem: () => 'real', setItem: () => 'real set' },
  }) as any;
  const imported = shim.default;
  activate({ early: { default: { getItem: () => 'fake' } } });
  expect([shim.default === imported, imported.getItem(), imported.setItem()]).toEqual([
    true,
    'fake',
    'real set',
  ]);
  clearMocks();
  expect(imported.getItem()).toBe('real');
});

it('a faked class keeps its real statics, and an arrow fake is called, never constructed', async () => {
  const { standIn, activate } = await mockingOn();

  class Client {
    static kind = 'real kind';
    static create() {
      return new Client();
    }
    send() {
      return 'real';
    }
    ping() {
      return 'pong';
    }
  }
  const shim = standIn('app/client', { __esModule: true, Client }) as Exports;

  activate({
    'app/client': {
      Client: class FakeClient {
        send() {
          return 'fake';
        }
      },
    },
  });
  const made = new shim.Client();
  expect([made.send(), made.ping(), shim.Client.kind]).toEqual(['fake', 'pong', 'real kind']);
  expect(shim.Client.create()).toBeInstanceOf(Client);

  // React constructs what has a prototype marked as a component; an arrow has none.
  activate({ 'app/client': { Client: () => 'drawn' } });
  expect(shim.Client.prototype).toBeUndefined();
  expect(shim.Client()).toBe('drawn');
  expect(shim.Client.kind).toBe('real kind');
});

it('the same export read twice is the same value', async () => {
  const { standIn, activate } = await mockingOn();
  const Button = () => 'real';
  const FakeButton = () => 'fake';
  const shim = standIn('app/ui', {
    __esModule: true,
    Button,
    theme: { colors: { text: 'black', back: 'white' } },
    default: { open: () => 'real' },
  }) as Exports;

  activate({
    'app/ui': { Button: FakeButton, theme: { colors: { text: 'red' } } },
  });

  expect(shim.Button).toBe(shim.Button);
  expect(shim.Button()).toBe('fake');
  expect(shim.theme).toBe(shim.theme);
  expect(shim.theme.colors).toBe(shim.theme.colors);
  expect(shim.default).toBe(shim.default);
});

it('a frozen or sealed module can still be mocked', async () => {
  const { standIn, activate, clearMocks } = await mockingOn();
  const rows = {
    frozen: Object.freeze({ a: 1, b: 2 }),
    sealed: Object.seal({ a: 1, b: 2 }),
    'closed to new names': Object.preventExtensions({ a: 1, b: 2 }),
  };

  for (const [what, real] of Object.entries(rows)) {
    const shim = standIn(what, real) as Exports;
    activate({ [what]: { a: 100, extra: 'faked' } });

    expect({ ...shim }, what).toEqual({ a: 100, b: 2, extra: 'faked' });
    expect(Object.keys(shim).sort(), what).toEqual(['a', 'b', 'extra']);
    expect(Object.prototype.hasOwnProperty.call(shim, 'b'), what).toBe(true);

    clearMocks();
    expect({ ...shim }, what).toEqual({ a: 1, b: 2 });
  }
});

it('a write during a story is undone after it', async () => {
  const { standIn, createLazyMockable, activate, clearMocks } = await mockingOn();
  const real: Exports = { __esModule: true, flag: 'real', other: 'real' };
  const singleton: Exports = { connected: false };
  const shim = standIn('app/flags', real) as Exports;
  const service = standIn('app/service', { __esModule: true, default: singleton });

  activate({ 'app/flags': { flag: 'mock' } });
  shim.flag = 'story';
  shim.extra = 2;
  Object.defineProperty(shim, 'defined', { value: 5, configurable: true });
  service.default.connected = true;
  service.default.added = 1;

  expect([shim.flag, shim.extra, shim.defined, 'extra' in shim]).toEqual(['story', 2, 5, true]);
  expect(singleton).toEqual({ connected: true, added: 1 });
  expect(Object.keys(service.default)).toContain('added');
  // The real module is never written to.
  expect(real).toEqual({ __esModule: true, flag: 'real', other: 'real' });

  // A delete drops the story's own write, so the mock shows through again.
  delete shim.flag;
  expect(shim.flag).toBe('mock');
  shim.flag = 'story';

  clearMocks();
  expect([shim.flag, 'extra' in shim, 'defined' in shim]).toEqual(['real', false, false]);
  expect(singleton).toEqual({ connected: false });

  // With no story on, a write lands on the real module, as it would with no stand-in.
  shim.flag = 'changed';
  expect(real.flag).toBe('changed');
  const lazy = createLazyMockable('app/lazy', () => real) as Exports;
  lazy.other = 'changed';
  expect(real.other).toBe('changed');
});

it('listing the keys of a mocked module after a write never throws', async () => {
  const { standIn, activate } = await mockingOn();
  const shim = standIn('app/keys', {
    __esModule: true,
    a: 1,
    default: { b: 1 },
  }) as Exports;

  activate({ 'app/keys': { c: 3 } });
  shim.a = 5;
  shim.fresh = 1;
  Object.defineProperty(shim, 'd', { value: 4, configurable: true });

  expect(Object.keys(shim)).toEqual(expect.arrayContaining(['a', 'c', 'fresh', 'd']));
  expect({ ...shim }).toMatchObject({ a: 5, c: 3, fresh: 1 });
  expect(() => Object.keys(shim.default)).not.toThrow();
  // A property that cannot be promised is refused, naming the module and the key.
  expect(() => Object.defineProperty(shim, 'x', { value: 1, configurable: false })).toThrow(
    'Sherlo: cannot define x on the mocked module "app/keys" with configurable: false'
  );

  // A runtime whose bound functions carry a fixed key of their own must not break the listing.
  const bind = Function.prototype.bind;
  Function.prototype.bind = function (this: unknown, ...args: unknown[]) {
    const bound = (bind as any).apply(this, args);
    Object.defineProperty(bound, 'fixed', { value: 1, configurable: false });
    return bound;
  } as any;
  try {
    const fixed = standIn('app/fixed', { __esModule: true, a: 1 });
    expect(Reflect.ownKeys(fixed)).toContain('fixed');
  } finally {
    Function.prototype.bind = bind;
  }
});

it("the next story's mocks replace the last ones, and clearing gives the real module back", async () => {
  const { standIn, activate, clearMocks } = await mockingOn();
  const user = standIn('app/user', { name: 'real name' });
  const region = standIn('app/region', { code: 'real code' });

  activate({ 'app/user': { name: 'first' }, 'app/region': { code: 'first' } });
  expect([user.name, region.code]).toEqual(['first', 'first']);

  activate({ 'app/user': { name: 'second' } });
  expect([user.name, region.code]).toEqual(['second', 'real code']);

  clearMocks();
  expect([user.name, region.code]).toEqual(['real name', 'real code']);
});

it('a stand-in loads the real module on first read, and keeps throwing its error', async () => {
  const { createLazyMockable } = await mockingOn();
  const load = vi.fn(() => ({ a: 1, b: 2 }));
  const shim = createLazyMockable('app/lazy', load);

  expect(load).not.toHaveBeenCalled();
  expect([shim.a, shim.b, Object.keys(shim)]).toEqual([1, 2, ['a', 'b']]);
  expect(load).toHaveBeenCalledTimes(1);

  const thrown = new Error('native module is missing');
  const broken = createLazyMockable<Exports>('app/broken', () => {
    throw thrown;
  });
  expect(() => broken.a).toThrow(thrown);
  expect(() => broken.a).toThrow(thrown);
});

it("a mock from a shared file replaces that file's import, not the story's of the same name", async () => {
  const { standIn, mock, startStoryRun } = await mockingOn();
  const storyFile = './src/chat/Chat.stories.tsx';
  // What the bundler hands the app: each file's imports as written, and the modules they name.
  vi.stubGlobal('__sherloDeclaredImports', {
    storyFiles: {
      [storyFile]: [{ specifier: './api', moduleKey: 'src/chat/api' }],
      './src/shared/fakes.ts': [{ specifier: './api', moduleKey: 'src/shared/api' }],
    },
    mockedModules: ['src/chat/api', 'src/shared/api'],
  });
  const storysOwn = standIn('src/chat/api', { greet: () => 'real chat' });
  const shared = standIn('src/shared/api', { greet: () => 'real shared' });
  // As the bundler step rewrites the shared file's call (metro/mockSpecifierTransformer.js).
  const mockAsRewritten = mock as (...args: unknown[]) => ReturnType<typeof mock>;
  const fromShared = mockAsRewritten(
    () => Promise.resolve(shared),
    { greet: () => 'fake' },
    './api',
    './src/shared/fakes.ts'
  );

  try {
    await startStoryRun({
      storyId: 'chat--shared-fakes',
      declarations: [fromShared],
      own: [fromShared],
      filePath: storyFile,
      recordError: () => {},
    });

    expect([storysOwn.greet(), shared.greet()]).toEqual(['real chat', 'fake']);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('nothing is mocked in an ordinary launch', async () => {
  for (const [mode, answer] of [
    ['default', 'real'],
    ['testing', 'fake'],
    ['storybook', 'fake'],
  ] as const) {
    const { standIn, activate } = await mockingOn(mode);
    const shim = standIn('app/greeting', { greet: () => 'real' });

    expect(activate({ 'app/greeting': { greet: () => 'fake' } }), mode).toBeNull();
    expect(shim.greet(), mode).toBe(answer);
  }
});

it('two copies of the mock registry fail loudly', async () => {
  const host = globalThis as Record<string, unknown>;
  // After the reset, which takes the mark away for every test that loads the SDK again.
  vi.resetModules();
  // Only a running React Native app is judged, told by this global of the new architecture.
  host.__turboModuleProxy = () => null;
  host.__sherloMockRegistryLoaded = true;
  try {
    await expect(import('..')).rejects.toThrow(
      /mock registry twice.*unstable_enablePackageExports/
    );
  } finally {
    delete host.__sherloMockRegistryLoaded;
    delete host.__turboModuleProxy;
  }
});
