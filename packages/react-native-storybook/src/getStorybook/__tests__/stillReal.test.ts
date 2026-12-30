/**
 * Which of the app's own modules a captured screen ran as real code, so the ones worth mocking are
 * known. The bundler lists the app's modules; the script that runs before them watches what is
 * read of each, in a capture and nowhere else.
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { __resetPhone, __setPhone } from '../../__tests__/__mocks__/react-native';
import { storyRunsOf } from '../../__tests__/mocking/storyRuns';
import { runSource } from '../../__tests__/runSource';

const applySherloTransforms = require('../../../metro/applySherloTransforms');

/** What the bundler runs before the app's first module, in its order. */
const earlyScripts = earlyScriptsOfABundle();

function earlyScriptsOfABundle(): string[] {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-early-scripts-'));
  try {
    const { serializer } = applySherloTransforms(
      { projectRoot: project, resolver: {} },
      { enabled: true }
    );
    return serializer.getPolyfills({}).map((file: string) => fs.readFileSync(file, 'utf8'));
  } finally {
    fs.rmSync(project, { recursive: true, force: true });
  }
}

afterEach(() => {
  delete (globalThis as any).__sherloStillReal;
  __resetPhone();
});

/**
 * The app's JavaScript starting in `mode` with the bundler's list of modules, then the SDK. `load`
 * runs one module's factory and gives the exports the app's other modules get.
 */
async function appStarting(paths: Record<string, string>, mode = 'testing') {
  const define = vi.fn();
  const bundle: Record<string, any> = {
    __turboModuleProxy: () => ({ getSherloConstants: () => ({ mode, recorder: true }) }),
    __d: define,
    __sherloStillRealPaths: paths,
  };
  earlyScripts.forEach((source) =>
    runSource(`"use strict";\n${source}`, { global: bundle, globalThis: bundle })
  );
  (globalThis as any).__sherloStillReal = bundle.__sherloStillReal;

  __setPhone({ constants: { mode } });
  vi.resetModules();
  const mocking = await import('../../mocking');
  const { activateMocksForStory } = await import('../../storyMocks');

  return {
    ...mocking,
    ...storyRunsOf(mocking),
    activateMocksForStory,
    watching: bundle.__sherloStillReal,
    load(id: number, moduleExports: any): any {
      // Nothing took over `__d`: the module runs as it would in any app.
      if (bundle.__d === define) return moduleExports;
      const factory = (...args: any[]) => (args[4].exports = moduleExports);
      bundle.__d(factory, id, []);
      const module = { exports: {} as any };
      define.mock.lastCall![0].call(undefined, bundle, null, null, null, module, {}, []);
      return module.exports;
    },
  };
}

it('a captured story lists each app module it called once, never a mocked one', async () => {
  const app = await appStarting({
    '1': 'src/chat/client.ts',
    '2': 'src/profile.ts',
    '3': 'src/format.ts',
    '4': 'src/unused.ts',
    '5': 'src/api.ts',
  });
  const client = app.load(1, { send: () => 'sent', other: () => 2 });
  const profile = app.load(2, { name: 'Ada' });
  const format = app.load(
    3,
    Object.assign(() => 'called', { extra: 1 })
  );
  app.load(4, { never: 1 });
  const api = app.load(5, { get: () => 'real' });
  const unlisted = { a: 1 };
  expect(app.load(9, unlisted)).toBe(unlisted);

  app.activate({ './src/api': { get: () => 'faked' } });
  client.send();
  client.send();
  client.other();
  expect(profile.name).toBe('Ada');
  expect(format()).toBe('called');
  api.get();

  expect(app.stillRealModulesOfStory()).toEqual([
    'src/chat/client.ts',
    'src/format.ts',
    'src/profile.ts',
  ]);
  expect(app.watching.readStory()).toEqual(
    expect.arrayContaining([
      { module: 'src/chat/client.ts', exports: ['other', 'send'] },
      { module: 'src/format.ts', exports: ['(call)'] },
    ])
  );
});

it('the list starts empty for each story, and for the same story again', async () => {
  const app = await appStarting({ '1': 'src/chat.ts' });
  const real = { send: () => 'sent' };
  const chat = app.load(1, real);
  // Read while the app starts, before any story: not the story's doing.
  expect(chat.send).toBe(real.send);
  app.activate({});
  expect(app.stillRealModulesOfStory()).toEqual([]);

  await app.activateMocksForStory('chat--default');
  chat.send();
  expect(app.stillRealModulesOfStory()).toEqual(['src/chat.ts']);

  await app.activateMocksForStory('chat--default');
  expect(app.stillRealModulesOfStory()).toEqual([]);
});

it('nothing is watched in an ordinary launch or a cloud run', async () => {
  for (const mode of ['storybook', 'default']) {
    const ordinary = await appStarting({ '1': 'src/chat.ts' }, mode);
    const real = { send: () => 'sent' };
    expect(ordinary.load(1, real)).toBe(real);
    ordinary.activate({});
    expect(ordinary.watching).toBeUndefined();
    expect(ordinary.stillRealModulesOfStory()).toEqual([]);
  }

  // A cloud run's bundle is built for the device and served by no bundler. Build it as the bundler
  // would, run what comes before the modules, and start in the testing mode such a run reports.
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-cloud-run-'));
  const beforeTheModules: any[] = [];
  try {
    const config = applySherloTransforms(
      {
        projectRoot: project,
        resolver: {},
        serializer: {
          customSerializer: (_entry: string, preModules: any[]) => {
            beforeTheModules.push(...preModules);
            return 'bundle';
          },
        },
      },
      { enabled: true }
    );
    const graph = { dependencies: new Map([[path.join(project, 'src/chat.ts'), {}]]) };
    config.serializer.customSerializer('index.js', [], graph, {
      createModuleId: () => 1,
      projectRoot: project,
    });
  } finally {
    fs.rmSync(project, { recursive: true, force: true });
  }
  const bundleGlobals: Record<string, any> = {};
  beforeTheModules.forEach((script) =>
    runSource(script.output[0].data.code, { globalThis: bundleGlobals })
  );

  const cloud = await appStarting(bundleGlobals.__sherloStillRealPaths);
  const chat = { send: () => 'sent' };
  expect(cloud.load(1, chat)).toBe(chat);
  cloud.activate({});
  chat.send();
  expect(cloud.stillRealModulesOfStory()).toEqual([]);
});

it('the list comes with Sherlo’s bundler settings, and not at all when Sherlo is off', () => {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-still-real-'));
  try {
    const configFor = (enabled: boolean) =>
      applySherloTransforms({ projectRoot: project, resolver: {} }, { enabled });
    expect(configFor(true).serializer.customSerializer).toBeTypeOf('function');
    expect(configFor(false).serializer?.customSerializer).toBeUndefined();
  } finally {
    fs.rmSync(project, { recursive: true, force: true });
  }
});
