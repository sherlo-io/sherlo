/**
 * A story's mocks, installed by Sherlo's decorator as Storybook composes and renders the story, in
 * a person's Storybook and in a capture alike. No story-changed event is listened to.
 */
import { spawnSync } from 'child_process';
import * as fs from 'fs';
import { FiberProvider } from 'its-fine';
import * as os from 'os';
import * as path from 'path';
import React from 'react';
import { act, create } from 'react-test-renderer';
import { composeConfigs, composeStory } from 'storybook/internal/preview-api';

import { __resetPhone, __setPhone } from '../../__tests__/__mocks__/react-native';
import {
  loadStartWrapper,
  storyFolder,
  writtenStartWrapper,
} from '../../__tests__/sherlosStartWrapper';
import type { StoryFileOfTheStorybook } from '../../__tests__/mocking/storybookHolding';
import { storyRunsOf } from '../../__tests__/mocking/storyRuns';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Storybook's theming requires the real react-native, which does not load here.
vi.mock('@storybook/react-native-theming', () => ({ theme: {}, darkTheme: {} }));

/** The SDK as an app starting on a phone in `mode` loads it. */
async function appStarting(mode: 'testing' | 'storybook') {
  __setPhone({ constants: { mode } });
  vi.resetModules();
  const mocking = await import('../../mocking');
  return {
    ...mocking,
    ...storyRunsOf(mocking),
    ...(await import('../../storyMocks')),
    ...(await import('../../storybook')),
    ...(await import('../../componentNames')),
    ...(await import('../../__tests__/mocking/storybookHolding')),
    ...(await import('../../__tests__/mocking/storyComposedByStorybook')),
    sherloAnnotation: (await import('..')).sherloAnnotation,
  };
}

/** One story file titled `title`, showing each of `stories` under its export name. */
function storyFile(
  title: string,
  stories: Record<string, unknown>
): { file: StoryFileOfTheStorybook; idOf: (exportName: string) => string } {
  const idOf = (exportName: string) =>
    `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}--${exportName.toLowerCase()}`;
  return {
    file: {
      importPath: `./src/${title}.stories.tsx`,
      title,
      fileExports: {
        default: { title },
        ...Object.fromEntries(
          Object.entries(stories).map(([name, mocks]) => [
            name,
            mocks ? { parameters: { sherlo: { mocks } } } : {},
          ])
        ),
      },
      stories: Object.keys(stories).map((name) => ({ id: idOf(name), name })),
    },
    idOf,
  };
}

/** An import that finishes when the test says. */
function lateImport() {
  let finish: (module: unknown) => void = () => {};
  const promise = new Promise<any>((resolve) => {
    finish = resolve;
  });
  return { importIt: () => promise, finish };
}

const mounted: ReturnType<typeof create>[] = [];

/** What Sherlo's wrapper of the app's root gives every story: access to React's own tree. */
const inTheApp = (element: unknown) => (
  <FiberProvider>{element as React.ReactElement}</FiberProvider>
);

/** Storybook renders the story: what composing it answered is mounted at once, no loader first. */
async function mount(element: unknown) {
  let renderer!: ReturnType<typeof create>;
  await act(async () => {
    renderer = create(inTheApp(element));
  });
  mounted.push(renderer);
  return renderer;
}

afterEach(() => {
  act(() => mounted.splice(0).forEach((renderer) => renderer.unmount()));
  __resetPhone();
  vi.restoreAllMocks();
});

it('a story is held until its mocks are on, then renders', async () => {
  // The first story Storybook picks by itself, and a capture's story, both rendered with no loader
  // run and with a mock declared by an import that finishes only later.
  for (const mode of ['storybook', 'testing'] as const) {
    const app = await appStarting(mode);
    const mockable = app.standIn('pkg/late', { label: 'real' });
    const late = lateImport();
    const { file } = storyFile('Mocking/Late', {
      Default: [app.mock(late.importIt, { label: 'mocked' })],
    });
    app.startStorybookHolding([file]);
    const labelsRendered: string[] = [];
    const story = app.storyAsStorybookComposesIt(
      'Mocking/Late',
      'Default',
      mockable,
      labelsRendered
    );

    await mount(story());
    expect(labelsRendered, mode).toEqual([]);

    await act(async () => late.finish(mockable));
    expect(labelsRendered, mode).toEqual(['mocked']);
    app.clearMocks();
  }

  // The person picks another story: it is held until its own mocks are in, then mounts again.
  const app = await appStarting('storybook');
  const mockable = app.standIn('pkg/changing', { label: 'real' });
  const second = lateImport();
  const { file } = storyFile('Mocking/Changing', {
    First: { 'pkg/changing': { label: 'first' } },
    Second: [app.mock(second.importIt, { label: 'second' })],
  });
  app.startStorybookHolding([file]);
  const labelsRendered: string[] = [];
  const open = (exportName: string) =>
    app.storyAsStorybookComposesIt('Mocking/Changing', exportName, mockable, labelsRendered)();

  const screen = await mount(open('First'));
  expect(labelsRendered).toEqual(['first']);
  await act(async () => screen.update(inTheApp(open('Second'))));
  expect(labelsRendered).toEqual(['first']);
  await act(async () => second.finish(mockable));
  expect(labelsRendered).toEqual(['first', 'second']);

  // After a hot update: the project's Storybook, started and then updated through Sherlo's own
  // start wrapper, keeps the annotations it was last handed, which are all it renders a story with.
  const updated = await appStarting('storybook');
  const edited = updated.standIn('pkg/edited', { label: 'real' });
  const editedFile = (label: string) => ({
    default: { title: 'Mocking/Edited' },
    Default: { parameters: { sherlo: { mocks: { 'pkg/edited': { label } } } } },
  });
  let annotationsStorybookHas: unknown[] = [];
  const storybook = {
    start: ({ annotations }: { annotations: unknown[] }) => {
      annotationsStorybookHas = annotations;
      return { getStorybookUI: () => null };
    },
    updateView: (_view: unknown, annotations: unknown[]) => {
      annotationsStorybookHas = annotations;
    },
    prepareStories: () => ({
      index: {
        entries: {
          'mocking-edited--default': {
            id: 'mocking-edited--default',
            title: 'Mocking/Edited',
            name: 'Default',
            importPath: './src/Edited.stories.tsx',
          },
        },
      },
    }),
  };
  const wrapper = loadStartWrapper(writtenStartWrapper(), {
    '@storybook/react-native': storybook,
    '@sherlo/react-native-storybook/dist/getStorybook/index.js': {
      default: () => null,
      sherloAnnotation: updated.sherloAnnotation,
      recordWhatStartWasHanded: updated.recordWhatStartWasHanded,
      keepStartedStorybook: updated.keepStartedStorybook,
    },
    '@sherlo/react-native-storybook/dist/addStorybookToDevMenu.js': { default: () => {} },
  });
  const view = wrapper.exports.start({
    storyEntries: [storyFolder('./src', { './Edited.stories.tsx': editedFile('before') })],
    annotations: [],
  });
  // The developer edits the story's mocks, and the generated requires file updates the view.
  wrapper.exports.updateView(
    view,
    [],
    [storyFolder('./src', { './Edited.stories.tsx': editedFile('after') })]
  );
  const afterUpdate: string[] = [];
  const story = updated.storyComposedFrom(
    annotationsStorybookHas,
    'Mocking/Edited',
    'Default',
    edited,
    afterUpdate
  );

  await mount(story());
  expect(afterUpdate).toEqual(['after']);
});

it('project mocks are on at the first pass, and story mocks win over them', async () => {
  const app = await appStarting('testing');
  const config = app.standIn('pkg/config', { flag: 'real' });
  const label = app.standIn('pkg/switch', { label: 'real' });
  const { file, idOf } = storyFile('Mocking/Config', {
    Own: { 'pkg/switch': { label: 'story' } },
    Plain: null,
  });
  app.startStorybookHolding([file], {
    'pkg/config': { flag: 'project' },
    'pkg/switch': { label: 'project' },
  });

  app.activateMocksForStory(undefined);
  expect(config.flag).toBe('real');

  app.activateMocksForStory(idOf('Own'));
  expect([config.flag, label.label]).toEqual(['project', 'story']);

  // The next story keeps nothing of the last one's, and once the run ends the app is itself again.
  app.activateMocksForStory(idOf('Plain'));
  expect([config.flag, label.label]).toEqual(['project', 'project']);
  app.clearMocks();
  expect([config.flag, label.label]).toEqual(['real', 'real']);

  // What Storybook's generated requires file hands start(), the project's preview as an ES module:
  // read in the same turn start() runs, before any story renders.
  const started = await appStarting('testing');
  const flag = started.standIn('pkg/config', { flag: 'real' });
  started.recordWhatStartWasHanded(
    {
      storyEntries: [
        storyFolder('./src', {
          './Config.stories.tsx': { default: {}, Default: {} },
        }) as Parameters<typeof started.recordWhatStartWasHanded>[0]['storyEntries'][number],
      ],
      annotations: [
        { default: { parameters: { sherlo: { mocks: { 'pkg/config': { flag: 'preview' } } } } } },
      ],
    },
    () => ({
      index: {
        entries: {
          'config--default': {
            id: 'config--default',
            title: 'Config',
            name: 'Default',
            importPath: './src/Config.stories.tsx',
          },
        },
      },
    })
  );
  started.activateMocksForStory('config--default');
  expect(flag.flag).toBe('preview');
});

it('a slow mock import of a story already left does not overwrite the one on screen', async () => {
  const app = await appStarting('testing');
  const mockable = app.standIn('pkg/stale', { v: 'real' });
  const slow = lateImport();
  const { file, idOf } = storyFile('Mocking/Stale', {
    A: [app.mock(slow.importIt, { v: 'A' })],
    B: { 'pkg/stale': { v: 'B' } },
  });
  app.startStorybookHolding([file]);

  const installingA = app.activateMocksForStory(idOf('A'));
  expect(mockable.v).toBe('real');
  app.activateMocksForStory(idOf('B'));
  expect(mockable.v).toBe('B');
  slow.finish(mockable);
  await installingA;

  expect(mockable.v).toBe('B');
});

it('a story with nothing to wait for gets null and renders at once', async () => {
  for (const mode of ['storybook', 'testing'] as const) {
    const app = await appStarting(mode);
    const mockable = app.standIn('pkg/ready', { label: 'real' });
    const { file, idOf } = storyFile('Mocking/Ready', {
      Mocked: { 'pkg/ready': { label: 'mocked' } },
      Plain: null,
    });
    app.startStorybookHolding([file]);

    for (const [exportName, label] of [
      ['Mocked', 'mocked'],
      ['Plain', 'real'],
    ]) {
      expect(app.activateMocksForStory(idOf(exportName)), `${mode} ${exportName}`).toBeNull();
      expect(mockable.label).toBe(label);

      const labelsRendered: string[] = [];
      const story = app.storyAsStorybookComposesIt(
        'Mocking/Ready',
        exportName,
        mockable,
        labelsRendered
      );
      await mount(story());
      expect(labelsRendered, `${mode} ${exportName}`).toEqual([label]);
    }
    app.clearMocks();
  }
});

it('an overtaken install does not let its story render', async () => {
  const app = await appStarting('testing');
  const mockable = app.standIn('pkg/overtaken', { label: 'real' });
  const first = lateImport();
  const second = lateImport();
  const { file, idOf } = storyFile('Mocking/Overtaken', {
    First: [app.mock(first.importIt, { label: 'first' })],
    Second: [app.mock(second.importIt, { label: 'second' })],
  });
  app.startStorybookHolding([file]);
  const labelsRendered: string[] = [];
  const open = (exportName: string) =>
    app.storyAsStorybookComposesIt('Mocking/Overtaken', exportName, mockable, labelsRendered)();

  const screen = await mount(open('First'));
  // The capture turns the next story's mocks on while Storybook still shows the first story.
  app.activateMocksForStory(idOf('Second'));
  await act(async () => first.finish(mockable));
  expect(labelsRendered).toEqual([]);

  await act(async () => screen.update(inTheApp(open('Second'))));
  expect(labelsRendered).toEqual([]);
  await act(async () => second.finish(mockable));
  expect(labelsRendered).toEqual(['second']);
});

it('a story installed twice with lazy bundles has its mock on at the first call', async () => {
  const app = await appStarting('testing');
  const storage = app.standIn('fake-storage', {
    default: { getItem: async (_key: string): Promise<string | null> => null },
  });
  // On a dev server every import() of a stand-in fetches its own lazy bundle. Each fetch here is
  // answered when the test says.
  const lazyBundles: Array<() => void> = [];
  const fetchBundle = () =>
    new Promise<typeof storage>((resolve) => lazyBundles.push(() => resolve(storage)));
  const { file, idOf } = storyFile('Mocking', {
    Library: [
      app.mock(fetchBundle, (original: typeof storage) => ({
        default: { ...original.default, getItem: async () => 'Hello from the mock' },
      })),
    ],
  });
  app.startStorybookHolding([file]);

  // Storybook's loader starts installing the story's mocks, and the capture turns them on again
  // before the first bundle is in.
  const loaderInstall = app.activateMocksForStory(idOf('Library'));
  app.activateMocksForStory(idOf('Library'));
  // The component calls the library as soon as the loader's promise settles.
  const read = loaderInstall!.then(() => storage.default.getItem('greeting'));

  await act(async () => lazyBundles[0]());
  await act(async () => lazyBundles[1]());

  expect(await read).toBe('Hello from the mock');
});

it('an import that hands the module back as its default export is mocked all the same', async () => {
  const app = await appStarting('testing');
  const shim = app.standIn('pkg/interop', { whoAmI: () => 'real' });
  // What `import()` of a CommonJS module yields under Babel: a namespace keeping it as `default`.
  // Its type also names the module's own export, which a story's fake is written against.
  const namespace: { default: typeof shim; whoAmI?: () => string } = { default: shim };
  const { file, idOf } = storyFile('Mocking/Interop', {
    Default: [app.mock(() => Promise.resolve(namespace), { whoAmI: () => 'mocked' })],
  });
  app.startStorybookHolding([file]);

  await app.activateMocksForStory(idOf('Default'));

  expect(shim.whoAmI()).toBe('mocked');
});

it('a fake or a start state naming what the module lacks fails the type check', () => {
  // What the editor says about a story file sitting next to the module it mocks. An error that is
  // expected and not raised is an error itself, so every line below is checked in one run.
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-typed-mocks-'));
  const mockingEntry = path.resolve(__dirname, '../../mocking');
  fs.writeFileSync(
    path.join(root, 'module.ts'),
    [
      "export const whoAmI = (): string => 'real';",
      "export default { label: 'real' };",
      'export const api = { users: { get: (id: string): string => id, count: 0 } };',
    ].join('\n')
  );
  const declaring = (definition: string) => `mock(() => import('./module'), ${definition});`;
  const refused = (line: string) => ['// @ts-expect-error', line].join('\n');
  fs.writeFileSync(
    path.join(root, 'story.ts'),
    [
      `import { mock, startState, type StoryMocks } from '${mockingEntry}';`,
      declaring("{ whoAmI: () => 'Ada' }"),
      declaring("{ api: { users: { get: (id) => id + '!' } } }"),
      declaring("{ default: { label: 'Ada' } }"),
      declaring("(original) => ({ whoAmI: () => original.whoAmI() + '!' })"),
      // The object form, keyed by module name, is untyped.
      "export const untyped: StoryMocks = { 'a-module-nobody-declared': { anything: 1 } };",
      'declare const client: { token: string | null; user: { id: string } };',
      "startState(client, { token: 'abc', user: { id: 'ada' } });",
      refused(declaring("{ whoAmIi: () => 'Ada' }")),
      refused(declaring('{ whoAmI: 42 }')),
      refused(declaring('{ api: { users: { remove: () => 1 } } }')),
      refused(declaring('{ default: { label: 42 } }')),
      refused(declaring('(original) => ({ whoAmI: () => original.whoIsIt() })')),
      refused("startState(client, { tokn: 'abc' });"),
      refused("startState(client, { user: { nick: 'ada' } });"),
      // One error nobody expects: its report proves the check reached this file.
      'export const control: number = whoAmIsUndeclared;',
    ].join('\n')
  );
  fs.writeFileSync(
    path.join(root, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        noEmit: true,
        strict: true,
        target: 'ES2018',
        module: 'ESNext',
        moduleResolution: 'bundler',
        skipLibCheck: true,
        types: [],
      },
      files: ['story.ts'],
    })
  );
  const tsc = path.join(path.dirname(require.resolve('typescript/package.json')), 'bin', 'tsc');

  const run = spawnSync(process.execPath, [tsc, '-p', root, '--pretty', 'false'], {
    encoding: 'utf8',
  });
  fs.rmSync(root, { recursive: true, force: true });

  // Only what is said about the story: the package's own files are type-checked by its build.
  expect(run.stdout.split('\n').filter((line) => line.includes('story.ts('))).toEqual([
    expect.stringContaining("Cannot find name 'whoAmIsUndeclared'"),
  ]);
});

it("a held story's capture names the app's components, not the holder", async () => {
  const app = await appStarting('testing');
  const late = lateImport();
  const mockable = app.standIn('pkg/names', { label: 'real' });
  const { file } = storyFile('Mocking/Names', {
    Default: [app.mock(late.importIt, { label: 'mocked' })],
  });
  app.startStorybookHolding([file]);
  function WhoAmI() {
    return null;
  }
  const story = composeStory(
    {},
    { title: 'Mocking/Names' },
    composeConfigs([{ render: () => <WhoAmI /> }, app.sherloAnnotation] as never[]),
    {},
    'Default'
  ) as unknown as () => React.ReactElement;

  await mount(story());
  await act(async () => late.finish(mockable));

  // What a capture's walk reads: the names of the components under the published fiber.
  const names: string[] = [];
  const walk = (fiber: any) => {
    if (!fiber) return;
    names.push(typeof fiber.type === 'string' ? fiber.type : String(fiber.type?.name));
    walk(fiber.child);
    walk(fiber.sibling);
  };
  walk(app.storyOfTheAppFiber()?.child);
  expect(names).toContain('WhoAmI');
  expect(names).not.toContain('HoldStoryForItsMocks');
});

it('a story whose file is missing gets project mocks only, and an unlisted one none', async () => {
  const app = await appStarting('testing');
  const [a, b, c] = ['a', 'b', 'c'].map((name) => app.standIn(`pkg/${name}`, { value: 'real' }));
  const values = () => [a.value, b.value, c.value];
  const mocks = (name: string, value: string) => ({
    parameters: { sherlo: { mocks: { [`pkg/${name}`]: { value } } } },
  });
  const project = { 'pkg/a': { value: 'project' } };

  // Before Storybook has started there is nothing to read.
  app.activateMocksForStory('autotitled--basic');
  expect(values()).toEqual(['real', 'real', 'real']);

  app.startStorybookHolding(
    [
      // No title of its own: Storybook names the file by its path.
      {
        importPath: './src/AutoTitled.stories.tsx',
        fileExports: { default: mocks('b', 'file'), Basic: mocks('c', 'story') },
        stories: [{ id: 'autotitled--basic', name: 'Basic' }],
      },
      // A story written as a function, with its settings under `.story`.
      {
        importPath: './src/Button.stories.tsx',
        fileExports: {
          default: { title: 'Button' },
          Primary: Object.assign(() => null, { story: mocks('c', 'function') }),
        },
        stories: [{ id: 'button--primary', name: 'Primary' }],
      },
      // Listed in the index, but its file is not among the story files.
      {
        importPath: './src/Missing.stories.tsx',
        stories: [{ id: 'missing--default', name: 'Default' }],
      },
    ],
    project
  );

  const found = [
    ['autotitled--basic', ['project', 'file', 'story']],
    ['button--primary', ['project', 'real', 'function']],
    ['missing--default', ['project', 'real', 'real']],
    ['nobody--listed', ['real', 'real', 'real']],
  ] as const;
  for (const [storyId, expected] of found) {
    app.activateMocksForStory(storyId);
    expect(values(), storyId).toEqual(expected);
  }
});
