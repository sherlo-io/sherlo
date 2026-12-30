/**
 * metro/polyfill.js, the earliest code in an app's bundle: what it reports to native code when the
 * app's JavaScript fails, and that it never breaks the app it runs in. It runs here over a fake
 * global holding what a phone gives it: ErrorUtils, the native module proxies, __d and __r.
 */
import * as fs from 'fs';
import * as path from 'path';
import { normalizeStack } from '../normalizeStack';

const polyfillSource = fs.readFileSync(path.join(__dirname, '../../metro/polyfill.js'), 'utf8');

type Handler = (error: Error, isFatal: boolean) => void;
type Factory = (...factoryArgs: any[]) => unknown;

function runPolyfill(fakeGlobal: Record<string, any>) {
  // eslint-disable-next-line no-new-func
  new Function('global', `"use strict";\n${polyfillSource}`)(fakeGlobal);
}

/** A phone: React Native's error handler and Metro's module definer, plus what a case lays on it. */
function aPhone(over: Record<string, any> = {}) {
  let handler: Handler | undefined;
  const defined: Factory[] = [];
  const phone: Record<string, any> = {
    ErrorUtils: {
      getGlobalHandler: () => handler,
      setGlobalHandler: (next: Handler) => {
        handler = next;
      },
      reportFatalError: vi.fn(),
    },
    __d: (factory: Factory) => {
      defined.push(factory);
    },
    ...over,
  };

  /** Define a module as the bundle does, and hand back the call Metro's require makes to run it. */
  function defineModule(factory: Factory) {
    phone.__d(factory, defined.length, []);
    const wrapped = defined[defined.length - 1];
    const noop = () => {};
    return (exports: object = {}) => wrapped(phone, noop, noop, noop, {}, exports, []);
  }

  return {
    phone,
    defineModule,
    raise: (error: Error, isFatal = false) => handler?.(error, isFatal),
  };
}

const throughTurboModules = (nativeModule: object) => ({
  __turboModuleProxy: (name: string) => (name === 'SherloModule' ? nativeModule : null),
});

/** Run the polyfill on a phone, and let the bundle's first microtask install its error handler. */
async function start(over: Record<string, any> = {}) {
  const phone = aPhone(over);
  runPolyfill(phone.phone);
  await Promise.resolve();
  return phone;
}

/**
 * Register an app once React and React Native's AppRegistry have loaded, and hand back the error
 * boundary the polyfill put around the app's root.
 */
function rootErrorBoundaryOfAnApp({ defineModule }: ReturnType<typeof aPhone>) {
  const react = {
    createElement: (type: unknown, props: unknown) => ({ type, props }),
    Component: function Component(this: { props: unknown }, props: unknown) {
      this.props = props;
    },
  };
  const registerComponent = vi.fn();
  const appRegistry = { registerComponent };

  defineModule(() => {})(react);
  defineModule((...factoryArgs) => {
    factoryArgs[5].AppRegistry = appRegistry;
  })();

  appRegistry.registerComponent('App', () => function App() {});
  const RootOfTheApp = registerComponent.mock.calls[0][1]();
  const ErrorBoundary = RootOfTheApp({}).type;
  return new ErrorBoundary({});
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

it('only the first uncaught error is sent, from either path, and the previous handler still runs', async () => {
  for (const firstPath of ['a module factory', 'the error handler']) {
    const reportEarlyJsError = vi.fn();
    const previousHandler = vi.fn();
    const phone = aPhone({
      // A mode JavaScript carries does not decide what is sent.
      __sherloRuntimeMode_v1: 'default',
      ...throughTurboModules({ reportEarlyJsError }),
    });
    runPolyfill(phone.phone);
    // React Native sets its own handler as the bundle's modules run, after the polyfill.
    phone.phone.ErrorUtils.setGlobalHandler(previousHandler);
    await Promise.resolve();

    const first = new TypeError('the first failure');
    const second = new Error('what followed from it');
    const throwFromAModule = (error: Error) => {
      const load = phone.defineModule(() => {
        throw error;
      });
      expect(() => load()).toThrow(error);
    };

    if (firstPath === 'a module factory') {
      throwFromAModule(first);
      phone.raise(second, true);
      expect(previousHandler.mock.calls).toEqual([[second, true]]);
    } else {
      phone.raise(first);
      throwFromAModule(second);
      expect(previousHandler.mock.calls).toEqual([[first, false]]);
    }

    expect(reportEarlyJsError.mock.calls).toEqual([
      ['TypeError', 'the first failure', first.stack],
    ]);
  }
});

it('a module factory that throws is reported and rethrown, and the root boundary reports render errors', async () => {
  const nativeModule = {
    getSherloConstants: () => ({ mode: 'testing' }),
    reportEarlyJsError: vi.fn(),
    sendMessage: vi.fn(),
    appendFile: vi.fn(),
  };
  const phone = await start(throughTurboModules(nativeModule));

  const moduleError = new RangeError('the module threw');
  const load = phone.defineModule(() => {
    throw moduleError;
  });
  expect(() => load()).toThrow(moduleError);
  expect(nativeModule.reportEarlyJsError.mock.calls).toEqual([
    ['RangeError', 'the module threw', moduleError.stack],
  ]);

  const boundary = rootErrorBoundaryOfAnApp(phone);
  nativeModule.sendMessage.mockClear();
  const renderError = new TypeError('the root threw');
  boundary.componentDidCatch(renderError, {});

  expect(nativeModule.sendMessage.mock.calls.map(([message]) => JSON.parse(message))).toEqual([
    {
      action: 'JS_ERROR',
      data: {
        name: 'TypeError',
        message: 'the root threw',
        stack: renderError.stack,
        componentStack: '',
      },
    },
  ]);
  expect(phone.phone.ErrorUtils.reportFatalError).toHaveBeenCalledWith(renderError);
  expect(nativeModule.appendFile).not.toHaveBeenCalled();
});

it('the polyfill never throws when native is missing or reporting fails', async () => {
  const report = vi.fn();
  const fail = () => {
    throw new Error('native failed');
  };
  const working = { reportEarlyJsError: report };
  const failing = {
    getSherloConstants: () => ({ mode: 'testing' }),
    reportEarlyJsError: fail,
    sendMessage: fail,
  };
  const phones: [string, Record<string, any>, number][] = [
    ['no native module', {}, 0],
    ['a send that throws', throughTurboModules(failing), 0],
    ['the TurboModule proxy', throughTurboModules(working), 1],
    ['the legacy proxy', { nativeModuleProxy: { SherloModule: working } }, 1],
    [
      'a TurboModule proxy that throws',
      { __turboModuleProxy: fail, nativeModuleProxy: { SherloModule: working } },
      1,
    ],
    ['no React Native at all', { ErrorUtils: undefined, __d: undefined }, 0],
  ];

  for (const [name, over, reports] of phones) {
    report.mockClear();
    const phone = await start(over);
    const appError = new Error('the app failed');

    expect(() => phone.raise(appError, true), name).not.toThrow();
    if (phone.phone.__d) {
      const load = phone.defineModule(() => {
        throw appError;
      });
      expect(() => load(), name).toThrow(appError);
    }
    if (name === 'a send that throws') {
      const boundary = rootErrorBoundaryOfAnApp(phone);
      expect(() => boundary.componentDidCatch(appError, {}), name).not.toThrow();
    }
    expect(() => vi.advanceTimersByTime(10000), name).not.toThrow();
    expect(report.mock.calls.length, name).toBe(reports);
  }
});

it('a release bundle with no linked module never calls global.__r and raises no fatal error', async () => {
  // In a release bundle Metro's require takes a module name for an id it does not know, and
  // reports that as fatal instead of throwing.
  const phone = aPhone({ nativeModuleProxy: {} });
  const metroRequire = vi.fn((moduleId: unknown) => {
    phone.phone.ErrorUtils.reportFatalError(new Error(`Requiring unknown module "${moduleId}".`));
  });
  phone.phone.__r = metroRequire;
  runPolyfill(phone.phone);
  await Promise.resolve();

  phone.raise(new Error('the app failed'), true);
  vi.advanceTimersByTime(10000);

  expect(metroRequire).not.toHaveBeenCalled();
  expect(phone.phone.ErrorUtils.reportFatalError).not.toHaveBeenCalled();
});

describe('the still-real watcher, left on a global by the script before the polyfill', () => {
  const appGlobal = globalThis as { __sherloInstallWatcher?: unknown };
  const inMode = (mode: string) => throughTurboModules({ getSherloConstants: () => ({ mode }) });

  afterEach(() => {
    delete appGlobal.__sherloInstallWatcher;
  });

  it('is taken off the global in every mode, and installed once, only in testing', async () => {
    for (const [mode, installs] of [
      ['testing', 1],
      ['default', 0],
      ['storybook', 0],
    ] as const) {
      const watchModuleExports = vi.fn();
      const installWatcher = vi.fn(() => watchModuleExports);
      appGlobal.__sherloInstallWatcher = installWatcher;

      const phone = await start(inMode(mode));

      expect('__sherloInstallWatcher' in appGlobal, mode).toBe(false);
      expect(installWatcher, mode).toHaveBeenCalledTimes(installs);
      if (installs) {
        expect(installWatcher).toHaveBeenCalledWith(mode, phone.phone, expect.any(Function));
      }

      phone.defineModule(() => {})();
      expect(watchModuleExports, mode).toHaveBeenCalledTimes(installs);
      if (installs) expect(watchModuleExports).toHaveBeenCalledWith(0, expect.any(Object));
    }
  });

  it('is not needed: without it a module still loads', async () => {
    const phone = await start(inMode('testing'));
    const factory = vi.fn();

    phone.defineModule(factory)();

    expect(factory).toHaveBeenCalledTimes(1);
  });
});

it("stack paths lose the machine's folders", () => {
  const simulatorApp =
    '/Users/jdoe/Library/Developer/CoreSimulator/Devices/DEV-UUID/data/Containers/Data/Application/APP-UUID/Library/Application Support/.expo-internal';
  const lines = [
    // An iOS development build.
    [
      `at CrashComponent (address at ${simulatorApp}/725082b41d5a6cfa0709c88b3206c4cf.bundle:1:792150)`,
      'at CrashComponent (725082b41d5a6cfa0709c88b3206c4cf.bundle:1:792150)',
    ],
    // An iOS preview build.
    [
      `at c (${simulatorApp}/bundle-91d66976-9a30-47d9-b752-57c97ac593c7.jsbundle:633:288)`,
      'at c (bundle-91d66976-9a30-47d9-b752-57c97ac593c7.jsbundle:633:288)',
    ],
    // Android.
    [
      'at CrashComponent (address at /data/user/0/com.example.app/files/.expo-internal/253b9a00862a433a3d431bac5000eb82:1:794571)',
      'at CrashComponent (253b9a00862a433a3d431bac5000eb82:1:794571)',
    ],
    ['at Object.foo (<anonymous>)', 'at Object.foo (<anonymous>)'],
    ['', ''],
  ];

  for (const [stack, expected] of lines) {
    expect(normalizeStack(stack)).toBe(expected);
  }
});

it('an app that never shows the Storybook wrapper in 10 seconds is reported in testing', async () => {
  for (const wrapperShown of [false, true]) {
    const sendNativeError = vi.fn();
    const { phone } = await start(
      throughTurboModules({
        getSherloConstants: () => ({ mode: 'testing' }),
        sendNativeError,
      })
    );
    if (wrapperShown) phone.__sherloStorybookRendered = true;

    vi.advanceTimersByTime(9999);
    expect(sendNativeError).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);

    expect(sendNativeError.mock.calls).toEqual(
      wrapperShown
        ? []
        : [
            [
              'ERROR_STORYBOOK_NOT_DISPLAYED',
              'Storybook did not appear within 10s of app launch',
              '',
            ],
          ]
    );
  }
});
