/**
 * A mock that did not take effect fails its story, saying why, read the way a capture reads what a
 * story threw once the story has rendered. The app is bundled under inlineRequires: a stand-in is
 * made by the first thing that requires it, which may be the story's own render.
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vm from 'vm';

import { __resetPhone, __setPhone } from '../../__tests__/__mocks__/react-native';
import { runSource } from '../../__tests__/runSource';

const STORY_FILE = './src/stories/Chat.stories.tsx';
const STORY_ID = 'chat--default';
const PUSH = 'components/provider/Chat/push';
const RECEIPTS = 'components/provider/Chat/receipts';

const NOT_APPLIED = (name: string) => `the mock of ${name} did not apply:`;
const RESTART = 'the bundler had not seen this module when it started - restart the bundler';
const NOT_IMPORTED = 'nothing in the story imported it';
const THREW = `${PUSH} could not be mocked: its real import threw "push native module is not linked"`;

type DeclaredImport = { specifier: string; moduleKey: string | null };
type BundleGlobals = typeof globalThis & {
  __sherloDeclaredImports?: { storyFiles: Record<string, unknown>; mockedModules: string[] };
  __sherloPrivateCopies?: Record<string, string[]>;
};
const bundle = globalThis as BundleGlobals;

/** What the bundler's mock scan saw when it started. */
function bundlerStartedHaving(mockedModules: string[], storyFileImports: DeclaredImport[] = []) {
  bundle.__sherloDeclaredImports = {
    storyFiles: { [STORY_FILE]: storyFileImports },
    mockedModules,
  };
}

/** The SDK as an app starting on a testing phone loads it. */
async function testingApp() {
  __setPhone({ constants: { mode: 'testing' } });
  vi.resetModules();
  const mocking = await import('../../mocking');
  const storyMocks = await import('../../storyMocks');
  const { readStoryError } = await import('../../storyErrors');
  const { startStorybookHolding } = await import('../../__tests__/mocking/storybookHolding');

  // `mock(importModule, definition)` as the bundler's transform hands it over once the story file
  // is saved: with the module the import names, as the story wrote it.
  const mockAsTheBundlerMarksIt = mocking.mock as (
    importModule: () => Promise<unknown>,
    definition: Record<string, unknown>,
    specifierAsWritten: string
  ) => ReturnType<typeof mocking.mock>;

  /** A shim as inlineRequires leaves it: made by the first thing that requires it. */
  const inlineRequiredShim = <T extends Record<string, unknown>>(
    key: string,
    loadReal: () => T
  ) => {
    let standIn: T | undefined;
    return () => (standIn ??= mocking.createLazyMockable(key, loadReal));
  };

  /** The story, with `mocks` its own, under a preview file that declares `projectMocks`. */
  const storyWith = (mocks: unknown, projectMocks?: unknown): string => {
    startStorybookHolding(
      [
        {
          importPath: STORY_FILE,
          title: 'Chat',
          fileExports: {
            default: { title: 'Chat' },
            Default: { parameters: { sherlo: { mocks } } },
          },
          stories: [{ id: STORY_ID, name: 'Default' }],
        },
      ],
      projectMocks
    );
    return STORY_ID;
  };

  return {
    ...mocking,
    ...storyMocks,
    readStoryError,
    mockAsTheBundlerMarksIt,
    inlineRequiredShim,
    storyWith,
  };
}

afterEach(() => {
  delete bundle.__sherloDeclaredImports;
  delete bundle.__sherloPrivateCopies;
  __resetPhone();
  vi.restoreAllMocks();
});

it('a mock that did nothing fails its story with the advice for why', async () => {
  type App = Awaited<ReturnType<typeof testingApp>>;
  const rows: { why: string; message: string; capture: (app: App) => unknown }[] = [
    {
      why: 'the bundler never saw the module',
      message: `${NOT_APPLIED(RECEIPTS)} ${RESTART}`,
      capture: (app) => {
        bundlerStartedHaving([], [{ specifier: RECEIPTS, moduleKey: null }]);
        // The import reaches the real module.
        const declared = app.mockAsTheBundlerMarksIt(
          () => Promise.resolve({ markRead: () => 'real' }),
          { markRead: () => 'mocked' },
          RECEIPTS
        );
        return app.activateMocksForStory(app.storyWith([declared]));
      },
    },
    {
      why: 'nothing in the story imported it',
      message: `${NOT_APPLIED('pkg/never-used')} ${NOT_IMPORTED}`,
      capture: (app) => {
        bundlerStartedHaving(['pkg/never-used']);
        app.inlineRequiredShim('pkg/never-used', () => ({ label: 'real' }));
        app.activateMocksForStory(app.storyWith({ 'pkg/never-used': { label: 'mocked' } }));
        app.markStorySettled();
      },
    },
    {
      why: 'the real import threw',
      message: THREW,
      capture: (app) => {
        bundlerStartedHaving([PUSH]);
        const push = app.inlineRequiredShim<Record<string, unknown>>(PUSH, () => {
          throw new Error('push native module is not linked');
        });
        app.activateMocksForStory(app.storyWith({ [PUSH]: { send: () => 'mocked' } }));
        // The story reads an export the mock does not answer, so the real module loads.
        expect(() => push().register).toThrow(THREW);
      },
    },
    {
      why: 'another copy of the package is installed',
      message: `${NOT_APPLIED('pkg/analytics')} amp-lib has its own copy of it in its node_modules, and a mock reaches only the app's copy`,
      capture: (app) => {
        bundlerStartedHaving(['pkg/analytics']);
        app.inlineRequiredShim('pkg/analytics', () => ({ track: () => 'real' }));
        bundle.__sherloPrivateCopies = { 'pkg/analytics': ['amp-lib'] };
        app.activateMocksForStory(app.storyWith({ 'pkg/analytics': { track: () => 'mocked' } }));
        app.markStorySettled();
      },
    },
    {
      why: 'the module was read before the mock was on',
      message: `${NOT_APPLIED('pkg/storage')} the module was built before the mock was on - an instance made as the module loads keeps the real one`,
      capture: (app) => {
        bundlerStartedHaving(['pkg/storage']);
        const storage = app.inlineRequiredShim('pkg/storage', () => ({ label: 'real' }));
        expect(storage().label).toBe('real');
        app.activateMocksForStory(app.storyWith({ 'pkg/storage': { label: 'mocked' } }));
        app.markStorySettled();
      },
    },
  ];

  for (const { why, message, capture } of rows) {
    const app = await testingApp();
    await capture(app);

    expect(app.readStoryError(STORY_ID), why).toEqual({
      name: 'MockedModuleError',
      message,
      stack: '',
      componentStack: '',
    });
    app.clearMocks();
    delete bundle.__sherloPrivateCopies;
  }
});

it('a mock that applies never fails its story, captured twice in a row', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const app = await testingApp();
  bundlerStartedHaving(['pkg/chat']);
  const chat = app.inlineRequiredShim('pkg/chat', () => ({ label: 'real' }));
  const storyId = app.storyWith({ 'pkg/chat': { label: 'mocked' } });

  app.activateMocksForStory(storyId);
  // The stand-in is not made yet, and nothing says the mock will not apply.
  expect(warn).not.toHaveBeenCalled();
  expect(chat().label).toBe('mocked');
  expect(app.readStoryError(storyId)).toBeUndefined();
  app.clearMocks();

  // The second capture selects the story already on screen: Storybook does not render it again, so
  // nothing reads the mock this time.
  app.activateMocksForStory(storyId);

  expect(app.readStoryError(storyId)).toBeUndefined();
});

it('a mock that only looks unreached before the screen settles does not fail the story', async () => {
  const app = await testingApp();
  bundlerStartedHaving(['pkg/late']);
  const late = app.inlineRequiredShim('pkg/late', () => ({ label: 'real' }));
  const storyId = app.storyWith({ 'pkg/late': { label: 'mocked' } });
  app.activateMocksForStory(storyId);

  // The story's screen has not required the module yet.
  expect(app.readStoryError(storyId)).toBeUndefined();

  expect(late().label).toBe('mocked');
  app.markStorySettled();
  expect(app.readStoryError(storyId)).toBeUndefined();
});

it('one failure names every mock that did not apply, as the story wrote it', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
  // A project whose story declares two mocks as a list: one module that exists, and one that did
  // not exist yet when the bundler started.
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-declared-imports-'));
  fs.mkdirSync(path.join(root, 'src', 'stories'), { recursive: true });
  fs.writeFileSync(path.join(root, 'src', 'whoAmI.js'), 'exports.whoAmI = () => "real";\n');
  fs.writeFileSync(
    path.join(root, 'src', 'stories', 'Chat.stories.tsx'),
    "import { mock } from '@sherlo/react-native-storybook/mocking';\n" +
      'export const Default = { parameters: { sherlo: { mocks: [\n' +
      "  mock(() => import('../whoAmI'), { whoAmI: () => 'mocked' }),\n" +
      "  mock(() => import('../receipts'), { markRead: () => 'mocked' }),\n" +
      '] } } };\n'
  );

  // The bundle runs the bundler's record of its scan as it starts: here, in this global scope.
  const applySherloTransforms = require('../../../metro/applySherloTransforms');
  const polyfills: string[] = applySherloTransforms({ projectRoot: root }).serializer.getPolyfills(
    {}
  );
  const record = polyfills.find((file) => file.endsWith('declared-imports.js')) as string;
  vm.runInThisContext(fs.readFileSync(record, 'utf8'));
  fs.rmSync(root, { recursive: true, force: true });

  // The one module the bundler made a stand-in for is named by its path, not as the story wrote it.
  const { mockedModules } = bundle.__sherloDeclaredImports!;
  expect(mockedModules).toHaveLength(1);
  expect(path.isAbsolute(mockedModules[0])).toBe(true);

  const app = await testingApp();
  const whoAmI = app.createLazyMockable(mockedModules[0], () => ({ whoAmI: () => 'real' }));
  const storyId = app.storyWith([
    app.mock(() => Promise.resolve(whoAmI), { whoAmI: () => 'mocked' }),
    app.mockAsTheBundlerMarksIt(
      () => Promise.resolve({ markRead: () => 'real' }),
      { markRead: () => 'x' },
      '../receipts'
    ),
  ]);
  await app.activateMocksForStory(storyId);
  app.markStorySettled();

  expect(app.readStoryError(storyId)).toMatchObject({
    name: 'MockedModuleError',
    message:
      `${NOT_APPLIED('../whoAmI')} ${NOT_IMPORTED}\n` + `${NOT_APPLIED('../receipts')} ${RESTART}`,
  });
});

it('an unread project mock passes the story, an unread story mock fails it', async () => {
  const project = { 'pkg/analytics': { track: () => 'project' } };
  const story = { 'pkg/analytics': { track: () => 'story' } };
  const declare = () => ({ track: () => 'real' });

  let app = await testingApp();
  bundlerStartedHaving(['pkg/analytics']);
  app.inlineRequiredShim('pkg/analytics', declare);
  app.activateMocksForStory(app.storyWith({}, project));
  app.markStorySettled();
  expect(app.readStoryError(STORY_ID)).toBeUndefined();

  app = await testingApp();
  const analytics = app.inlineRequiredShim('pkg/analytics', declare);
  await app.activateMocksForStory(
    app.storyWith([], [app.mock(() => Promise.resolve(analytics()), project['pkg/analytics'])])
  );
  app.markStorySettled();
  expect(app.readStoryError(STORY_ID), 'declared as a list').toBeUndefined();

  app = await testingApp();
  app.inlineRequiredShim('pkg/analytics', declare);
  app.activateMocksForStory(app.storyWith(story, project));
  app.markStorySettled();
  expect(app.readStoryError(STORY_ID)).toMatchObject({
    name: 'MockedModuleError',
    message: `${NOT_APPLIED('pkg/analytics')} ${NOT_IMPORTED}`,
  });

  // A module the bundler never saw cannot be mocked by any story, so it fails from the project too.
  app = await testingApp();
  bundlerStartedHaving([]);
  app.activateMocksForStory(app.storyWith({}, project));
  expect(app.readStoryError(STORY_ID)).toMatchObject({
    name: 'MockedModuleError',
    message: `${NOT_APPLIED('pkg/analytics')} ${RESTART}`,
  });
});

it('a module added after the bundler started is told to restart it', async () => {
  // What the other stories in the same file mock: the bundler made each a stand-in when it started.
  const otherImports = [
    'components/provider/Chat/directory',
    'components/provider/Chat/client',
    '../store/inbox.state',
  ].map((specifier) => ({ specifier, moduleKey: `/app/src/${specifier}.ts` }));
  const otherStandIns = otherImports.map(({ moduleKey }) => moduleKey);
  const importReceipts = () => Promise.resolve({ receiptCount: () => 0 });
  const definition = { receiptCount: () => 5 };

  let app = await testingApp();
  bundlerStartedHaving(otherStandIns, otherImports);
  // Both the module and its mock are newer than the bundler's record of the story file.
  await app.activateMocksForStory(
    app.storyWith([app.mockAsTheBundlerMarksIt(importReceipts, definition, RECEIPTS)])
  );
  expect(app.readStoryError(STORY_ID)).toMatchObject({
    name: 'MockedModuleError',
    message: `${NOT_APPLIED(RECEIPTS)} ${RESTART}`,
  });

  // A declaration the bundler did not mark names no module of its own, and never another story's.
  app = await testingApp();
  await app.activateMocksForStory(app.storyWith([app.mock(importReceipts, definition)]));
  const { message } = app.readStoryError(STORY_ID)!;
  expect(message).toContain(`did not apply: ${RESTART}`);
  for (const { specifier } of otherImports) expect(message).not.toContain(specifier);

  // With no record of what the story file imports, each is named by what its definition declares.
  app = await testingApp();
  delete bundle.__sherloDeclaredImports;
  await app.activateMocksForStory(
    app.storyWith([
      app.mock(importReceipts, definition),
      app.mock(
        () => Promise.resolve({ getLocales: () => [] }),
        (original) => original
      ),
    ])
  );
  const unrecorded = app.readStoryError(STORY_ID)!.message;
  expect(unrecorded).toContain('declaring receiptCount did not apply');
  expect(unrecorded).toContain('declaring a factory did not apply');
  expect(unrecorded).toContain('restart the bundler');
});

it('each unused fake is one line that reads back', async () => {
  const app = await testingApp();
  bundlerStartedHaving(['pkg/read', 'pkg/shared-idle', 'pkg/scene-idle']);
  const read = app.inlineRequiredShim('pkg/read', () => ({ label: 'real' }));
  app.inlineRequiredShim('pkg/shared-idle', () => ({ label: 'real' }));
  app.inlineRequiredShim('pkg/scene-idle', () => ({ label: 'real' }));
  app.activateSceneMocks(
    'chat--conversation',
    [
      {
        mocks: { 'pkg/read': { label: 'shared' }, 'pkg/shared-idle': { label: 'shared' } },
        origin: 'shared',
      },
      { mocks: { 'pkg/scene-idle': { label: 'scene' } }, origin: 'scene file' },
    ],
    STORY_FILE
  );
  expect(read().label).toBe('shared');
  app.markStorySettled();
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {});

  app.logUnusedFakes();

  const lines = [
    'The fake of pkg/shared-idle was never used, declared in shared setup.',
    'The fake of pkg/scene-idle was never used, declared in scene.',
  ];
  expect(logged.mock.calls).toEqual(lines.map((line) => [line]));
  // Read back as a line about a fake, not as an error of the app's own.
  for (const line of lines) expect(app.isDiagnosticLine(line)).toBe(true);
  expect(app.isDiagnosticLine('The fake of pkg/scene-idle broke')).toBe(false);

  // A story's own fake that overrides the shared one was used: only the one nothing read is listed.
  const next = await testingApp();
  bundlerStartedHaving(['pkg/chat', 'pkg/analytics']);
  const chat = next.inlineRequiredShim('pkg/chat', () => ({ label: 'real' }));
  next.inlineRequiredShim('pkg/analytics', () => ({ track: () => 'real' }));
  next.activateMocksForStory(
    next.storyWith(
      { 'pkg/chat': { label: 'scene' } },
      { 'pkg/chat': { label: 'shared' }, 'pkg/analytics': { track: () => 'shared' } }
    )
  );
  expect(chat().label).toBe('scene');
  next.markStorySettled();
  logged.mockClear();

  next.logUnusedFakes();

  expect(logged.mock.calls).toEqual([
    ['The fake of pkg/analytics was never used, declared in shared setup.'],
  ]);
});

describe("in Metro's module runtime", () => {
  // On the phone, a module first required outside any other module's evaluation goes through Metro's
  // guardedLoadModule: what the module threw is handed to ErrorUtils.reportFatalError (LogBox's
  // "Uncaught Error"). Sherlo's polyfill wraps every module too, and tells native code of a module
  // that threw, as a crash of the app.
  const SHIM_ID = 0;
  const PUSH_ID = 1;

  type MetroGlobal = typeof globalThis & {
    __r: ((moduleId: number) => Record<string, unknown>) & {
      importAll: (moduleId: number) => Record<string, unknown>;
    };
    __d: (factory: (...args: never[]) => void, moduleId: number, dependencyMap: number[]) => void;
    ErrorUtils?: { reportFatalError: (error: unknown) => void };
  };
  const metro = globalThis as MetroGlobal;
  const metroRuntimeSource = fs.readFileSync(
    require.resolve('metro-runtime/src/polyfills/require.js'),
    'utf8'
  );
  const polyfillSource = fs.readFileSync(require.resolve('../../../metro/polyfill.js'), 'utf8');

  let app: Awaited<ReturnType<typeof testingApp>>;

  // A bundle holding the push module's shim and the push module itself, under Metro's runtime as a
  // release build runs it, with Sherlo's polyfill in testing mode. What the runtime hands ErrorUtils
  // is what LogBox would show as uncaught; what the polyfill hands native code ends the run.
  async function bundleWithAThrowingPushModule() {
    stopBundle();
    app = await testingApp();
    const reportedAsUncaught: unknown[] = [];
    const reportedToNative = vi.fn();
    const nativeModule = {
      getSherloConstants: () => ({ mode: 'testing' }),
      reportEarlyJsError: reportedToNative,
    };
    metro.ErrorUtils = { reportFatalError: (error) => reportedAsUncaught.push(error) };
    runSource(metroRuntimeSource, {
      global: metro,
      __DEV__: false,
      __METRO_GLOBAL_PREFIX__: '',
    });
    Object.assign(metro, {
      __turboModuleProxy: () => nativeModule,
      // Neither the "Storybook never appeared" timer nor the reportError hook is under test.
      __sherloStorybookNotDisplayedTimerInstalled: true,
      __sherloReportErrorInstalled: true,
    });
    runSource(polyfillSource, { global: metro });

    // The shim the bundler writes: a stand-in that requires the real module on first use.
    metro.__d(
      (_global: unknown, require: (id: number) => unknown, ...rest: unknown[]) => {
        const module = rest[2] as { exports: unknown };
        const dependencyMap = rest[4] as number[];
        module.exports = app.createLazyMockable(PUSH, () => require(dependencyMap[0]) as never);
      },
      SHIM_ID,
      [PUSH_ID]
    );
    // push.ts: a native module the build did not link, read at module scope.
    metro.__d(
      () => {
        throw new Error('push native module is not linked');
      },
      PUSH_ID,
      []
    );
    return { reportedAsUncaught, reportedToNative };
  }

  const importThatRejects = () => Promise.resolve().then(() => metro.__r.importAll(SHIM_ID));
  // What Expo's release build makes of import(): the module is read at the call, outside any promise.
  const importThatThrows = () => Promise.resolve(metro.__r.importAll(SHIM_ID));

  /** The fixture story: a factory mock over the push module, imported as Metro bundles import(). */
  function storyMockingPush(
    importPush: () => Promise<Record<string, unknown>> = importThatRejects
  ): string {
    bundlerStartedHaving([PUSH]);
    return app.storyWith([
      app.mock(importPush, (real: Record<string, unknown>) => ({
        ...real,
        registerPush: () => 'mocked push',
      })),
    ]);
  }

  /** The story renders: its component reads the push module, which the app catches if it throws. */
  function renderReadsPush(): unknown {
    try {
      return metro.__r(SHIM_ID).registerPush;
    } catch (error) {
      return error;
    }
  }

  /** Forget the bundle that is running: Metro's runtime and Sherlo's polyfill keep it in globals. */
  function stopBundle(): void {
    const bundleGlobals = ['__r', '__d', '__c', '__registerSegment', 'ErrorUtils'];
    const sherloGlobals = Object.keys(metro).filter((name) => name.startsWith('__sherlo'));
    [...bundleGlobals, '__turboModuleProxy', ...sherloGlobals].forEach((name) => {
      delete (metro as unknown as Record<string, unknown>)[name];
    });
  }

  afterEach(stopBundle);

  it('a lazy mock import that throws is a mock error, not an uncaught one', async () => {
    for (const importPush of [importThatRejects, importThatThrows]) {
      const { reportedAsUncaught } = await bundleWithAThrowingPushModule();
      const storyId = storyMockingPush(importPush);

      await app.activateMocksForStory(storyId);
      const thrown = renderReadsPush();

      expect(thrown).toMatchObject({
        name: 'MockedModuleError',
        message: THREW,
        cause: { message: 'push native module is not linked' },
      });
      expect(app.readStoryError(storyId)).toMatchObject({
        name: 'MockedModuleError',
        message: THREW,
      });
      expect(reportedAsUncaught).toEqual([]);
      app.clearMocks();
    }
  });

  it("a mocked module that throws while it loads is not reported as the app's crash", async () => {
    for (const hasErrorUtils of [true, false]) {
      const { reportedToNative } = await bundleWithAThrowingPushModule();
      if (!hasErrorUtils) delete metro.ErrorUtils;

      await app.activateMocksForStory(storyMockingPush());

      expect(renderReadsPush()).toMatchObject({ name: 'MockedModuleError' });
      expect(reportedToNative).not.toHaveBeenCalled();
      app.clearMocks();
    }

    // The real module of another stand-in reads push first, does without it, then fails on its own.
    const nested = await bundleWithAThrowingPushModule();
    const OUTER_SHIM_ID = 2;
    const OUTER_ID = 3;
    metro.__d(
      (_global: unknown, require: (id: number) => never, ...rest: unknown[]) => {
        (rest[2] as { exports: unknown }).exports = app.createLazyMockable('outer', () =>
          require(OUTER_ID)
        );
      },
      OUTER_SHIM_ID,
      []
    );
    metro.__d(
      (_global: unknown, require: (id: number) => Record<string, unknown>) => {
        try {
          Reflect.get(require(SHIM_ID), 'registerPush');
        } catch {
          // This module does without push.
        }
        throw new Error('outer is broken');
      },
      OUTER_ID,
      []
    );
    expect(() => metro.__r(OUTER_SHIM_ID).anything).toThrow('outer is broken');
    expect(nested.reportedToNative).not.toHaveBeenCalled();

    // With no mock on and nothing catching it, the same throw is the app's crash.
    const unmocked = await bundleWithAThrowingPushModule();
    const APP_ID = 2;
    metro.__d(
      (_global: unknown, require: (id: number) => Record<string, unknown>) => {
        Reflect.get(require(SHIM_ID), 'registerPush');
      },
      APP_ID,
      []
    );
    metro.__r(APP_ID);
    expect(unmocked.reportedToNative).toHaveBeenCalledWith(
      'Error',
      'push native module is not linked',
      expect.any(String)
    );
  });
});
