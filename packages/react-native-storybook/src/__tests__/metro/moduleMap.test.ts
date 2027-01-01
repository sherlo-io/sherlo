/**
 * The module map: the record a test bundle leaves of its files, their hashes and what each story
 * and scene reaches. The service compares two maps to decide what to capture again.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vm from 'vm';

const Module = require('module');
const { transformSync } = require('esbuild');
const { isExportStory } = require('storybook/internal/csf');
const { userOrAutoTitleFromSpecifier } = require('storybook/internal/preview-api');
const applySherloTransforms = require('../../../metro/applySherloTransforms');
const { readTitlesByImportPath } = require('../../../metro/storyTitleReader');

const MAP_PATH = path.join('node_modules', '.cache', 'sherlo', 'module-manifest.json');
const SCENE_LIST = 'node_modules/.cache/sherlo/bundled-scenes.js';
const REQUIRES = '.rnstorybook/storybook.requires.ts';
const STORIES_FOLDER = 'src?ctx=0123456789abcdef';
const HASH = /^[0-9a-f]{64}$/;

/** An import is the file it resolves to, or that file and the specifier it was written as. */
type Import = string | [string, string];
type FakeModule = { code?: string; imports?: Import[] };

const roots: string[] = [];

beforeEach(() => {
  process.env.SHERLO_MODULE_MANIFEST = '1';
});

afterEach(() => {
  delete process.env.SHERLO_MODULE_MANIFEST;
  delete process.env.EXPO_PUBLIC_PROJECT_ROOT;
  delete process.env.EXPO_PUBLIC_API_URL;
  vi.restoreAllMocks();
  roots.splice(0).forEach((root) => fs.rmSync(root, { recursive: true, force: true }));
});

function project(files: Record<string, string> = {}): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-module-map-'));
  roots.push(root);
  Object.entries(files).forEach(([file, source]) => write(root, file, source));
  return root;
}

function write(root: string, file: string, source: string): void {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), source);
}

/** Metro's graph of the given modules, each under its path from the project root. */
function graphOf(root: string, modules: Record<string, FakeModule>, platform?: string) {
  const absolute = (file: string) => (file.startsWith('\0') ? file : path.resolve(root, file));
  return {
    transformOptions: platform ? { platform } : undefined,
    dependencies: new Map(
      Object.entries(modules).map(([file, { code = `code of ${file}`, imports = [] }]) => [
        absolute(file),
        {
          output: [{ data: { code } }],
          dependencies: new Map(
            imports.map((entry) => {
              const [target, name] = typeof entry === 'string' ? [entry, entry] : entry;
              const context = target.includes('?ctx') ? { contextParams: {} } : {};
              return [name, { absolutePath: absolute(target), data: { name, data: context } }];
            })
          ),
        },
      ])
    ),
  };
}

/** The requires file Storybook generates, gathering the given stories from src. */
function storybookModules(stories: string[]): Record<string, FakeModule> {
  return { [REQUIRES]: { imports: [STORIES_FOLDER] }, [STORIES_FOLDER]: { imports: stories } };
}

function serializerOf(root: string, serializer: object | undefined, options = { enabled: true }) {
  return applySherloTransforms({ projectRoot: root, resolver: {}, serializer }, options).serializer
    .customSerializer;
}

/** Bundles the graph and returns the written map's exact text, or null when none was written. */
function bundle(root: string, graph: object): string | null {
  serializerOf(root, { customSerializer: () => 'BYTES' })('index.js', [], graph, {
    projectRoot: root,
  });
  const map = path.join(root, MAP_PATH);
  return fs.existsSync(map) ? fs.readFileSync(map, 'utf8') : null;
}

function mapOf(root: string, modules: Record<string, FakeModule>) {
  return JSON.parse(bundle(root, graphOf(root, modules)) as string);
}

// A screen's file as Metro transforms it for a test bundle: comments and blank lines stay.
const ORIGINAL = `__d(function (global, _require, module, exports, _map) {
  "use strict";

  var _theme = _require(_map[0], "./theme");
  function SharedButton(props) {
    return (0, _theme.styled)("Press me", props.label);
  }
},"./src/SharedButton.tsx",[]);`;

const SAME_BEHAVIOUR = {
  'a comment': ORIGINAL.replace(
    'function SharedButton',
    '// The one button.\n  function SharedButton'
  ),
  'a re-indent': ORIGINAL.replace(/\n {2}/g, '\n      ').replace(
    '("Press me", ',
    '(\n"Press me",\n'
  ),
  // The transform strips a type and keeps the blank lines it stood on.
  'a type hint': ORIGINAL.replace('function SharedButton', '\n\n\n  function SharedButton'),
};

const OTHER_BEHAVIOUR = {
  'a changed literal': ORIGINAL.replace('"Press me"', '"Tap me"'),
  'a changed call': ORIGINAL.replace('_theme.styled)', '_theme.plain)'),
  'a changed import': ORIGINAL.replace('"./theme"', '"./darkTheme"'),
};

it('a module hash changes with code or import targets only, in any project folder', () => {
  const theme = (target: string, name = './theme'): FakeModule => ({
    code: ORIGINAL,
    imports: [[target, name]],
  });
  const modules: Record<string, FakeModule> = {
    'src/original.tsx': theme('src/theme.ts'),
    'src/repointed.tsx': theme('src/darkTheme.ts'),
    // A folder scan is hashed by how it was written, not by the path Metro makes up for it.
    'src/scan.tsx': theme('src/x.ts?ctx=aaa', './icons'),
    'src/sameScan.tsx': theme('src/x.ts?ctx=bbb', './icons'),
    'src/otherScan.tsx': theme('src/x.ts?ctx=aaa', './logos'),
    'src/unreadable.tsx': { code: 'not { javascript' },
    'src/otherUnreadable.tsx': { code: 'not {  javascript' },
    'src/empty.tsx': { code: '' },
  };
  Object.entries({ ...SAME_BEHAVIOUR, ...OTHER_BEHAVIOUR }).forEach(([change, code]) => {
    modules[`src/${change}.tsx`] = { ...theme('src/theme.ts'), code };
  });

  const { moduleHashes } = mapOf(project(), modules);
  const hashOf = (name: string) => moduleHashes[`./src/${name}.tsx`];

  expect(hashOf('original')).toMatch(HASH);
  Object.keys(SAME_BEHAVIOUR).forEach((change) => {
    expect([change, hashOf(change)]).toEqual([change, hashOf('original')]);
  });
  Object.keys(OTHER_BEHAVIOUR).forEach((change) => {
    expect(hashOf(change)).toMatch(HASH);
    expect([change, hashOf(change)]).not.toEqual([change, hashOf('original')]);
  });
  expect(hashOf('repointed')).not.toBe(hashOf('original'));
  expect(hashOf('sameScan')).toBe(hashOf('scan'));
  expect(hashOf('otherScan')).not.toBe(hashOf('scan'));
  expect(hashOf('unreadable')).toMatch(HASH);
  expect(hashOf('otherUnreadable')).not.toBe(hashOf('unreadable'));
  expect(mapOf(project(), modules).moduleHashes).toEqual(moduleHashes);
});

it('keys are portable, leaked paths are flagged and the header changes only with the environment', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const root = project();
  const map = mapOf(root, {
    ...storybookModules(['src/Button.stories.tsx']),
    'src/Button.stories.tsx': { imports: ['src/Button.tsx'] },
    'src/Button.tsx': {
      imports: [
        '../workspace-ui/Badge.ts',
        '../node_modules/lib/index.js',
        ['src/icons?ctx=abc', './icons'],
      ],
    },
    '../workspace-ui/Badge.ts': {},
    '../node_modules/lib/index.js': {},
    '..dotted.ts': {},
    '\0virtual': {},
    'src/leaky.ts': { code: `var asset = "${root}/src/asset.png";` },
  });

  const keys = [
    './..dotted.ts',
    './.rnstorybook/storybook.requires.ts',
    '../workspace-ui/Badge.ts',
    './src/Button.stories.tsx',
    './src/Button.tsx',
    './src/leaky.ts',
  ].sort();
  expect(Object.keys(map.moduleHashes).sort()).toEqual(keys);
  expect(Object.keys(map.imports).sort()).toEqual(keys);
  expect(map.imports['./src/Button.stories.tsx']).toEqual(['./src/Button.tsx']);
  expect(map.imports['./src/Button.tsx']).toEqual(['../workspace-ui/Badge.ts', 'context:./icons']);
  expect(map.storyClosures['./src/Button.stories.tsx']).toEqual([
    '../workspace-ui/Badge.ts',
    './src/Button.tsx',
  ]);
  expect(map.header.absolutePathLeaks).toEqual(['./src/leaky.ts']);
  expect(map.moduleHashes['./src/leaky.ts']).toMatch(HASH);
  expect(warn).toHaveBeenCalled();

  const headerOf = (folder: string) => {
    // Expo's bundler sets this to the project's own folder.
    process.env.EXPO_PUBLIC_PROJECT_ROOT = folder;
    return mapOf(folder, { 'src/a.ts': {} }).header;
  };
  process.env.EXPO_PUBLIC_API_URL = 'https://one.example.com';
  const header = headerOf(project());
  const second = project();

  expect(headerOf(second)).toEqual(header);
  process.env.EXPO_PUBLIC_API_URL = 'https://two.example.com';
  expect(headerOf(second)).not.toEqual(header);
  expect(header).toMatchObject({ moduleHashFormat: 2, absolutePathLeaks: [] });
  expect(Object.keys(header)).toEqual(expect.arrayContaining(['metroVersion', 'envDigest']));
  expect(header.envKeys).toEqual(expect.arrayContaining(['EXPO_PUBLIC_API_URL']));
  expect(map.version).toBe(1);
});

it('each story, preview, entry and scene file has its own closure of modules', () => {
  const scenes = (names: string) =>
    `import { scenes } from '@sherlo/react-native-storybook/scenes';\nexport default scenes({ scenes: { ${names} } });`;
  const root = project({
    'src/Inbox.scenes.tsx': scenes("Full: { ready: 'a' }, EmptyInbox: { ready: 'a' }"),
    'src/Profile.scenes.tsx': scenes("Main: { ready: 'a' }"),
    '.rnstorybook/main.ts': 'export default { stories: [] };',
    '.rnstorybook/index.tsx': 'export {};',
    [REQUIRES]: '// generated',
    '.rnstorybook/nested/ignored.ts': '// no input of the generated file',
  });
  const modules: Record<string, FakeModule> = {
    ...storybookModules(['src/Button.stories.tsx', 'src/Text.stories.tsx']),
    [REQUIRES]: { imports: [STORIES_FOLDER, '.rnstorybook/preview.tsx'] },
    '.rnstorybook/preview.tsx': { imports: ['src/theme.ts'] },
    'src/theme.ts': {},
    '.rnstorybook/index.tsx': { imports: [REQUIRES, 'src/Provider.tsx'] },
    'src/Provider.tsx': { imports: ['sdk/index.ts'] },
    'sdk/index.ts': { imports: [SCENE_LIST] },
    [SCENE_LIST]: { imports: ['src/Inbox.scenes.tsx', 'src/Profile.scenes.tsx'] },
    'src/Inbox.scenes.tsx': { imports: ['src/inbox.mocks.ts'] },
    'src/inbox.mocks.ts': {},
    'src/Profile.scenes.tsx': {},
    'src/Button.stories.tsx': { imports: ['src/Button.tsx'] },
    'src/Button.tsx': { imports: ['src/Label.tsx'] },
    'src/Label.tsx': {},
    'src/Text.stories.tsx': { imports: ['src/Text.tsx'] },
    'src/Text.tsx': {},
    'index.js': { imports: ['src/App.tsx'] },
    'src/App.tsx': { imports: ['src/Badge.tsx'] },
    // The app gathers its own icons with a folder scan.
    'src/Badge.tsx': { imports: ['src/Badge.tsx?ctx=1'] },
    'src/Badge.tsx?ctx=1': { imports: ['src/truck.ts'] },
    'src/truck.ts': {},
    'src/Orphan.ts': {},
  };

  const map = mapOf(root, modules);

  const everyStory = [
    './.rnstorybook/index.tsx',
    './.rnstorybook/preview.tsx',
    './sdk/index.ts',
    './src/Provider.tsx',
    './src/theme.ts',
  ];
  const app = ['./index.js', './src/App.tsx', './src/Badge.tsx', './src/truck.ts'];
  expect(map.storyClosures).toEqual({
    './src/Button.stories.tsx': [...everyStory, './src/Button.tsx', './src/Label.tsx'].sort(),
    './src/Text.stories.tsx': [...everyStory, './src/Text.tsx'].sort(),
    './src/Inbox.scenes.tsx': [...everyStory, ...app, './src/inbox.mocks.ts'].sort(),
    './src/Profile.scenes.tsx': [...everyStory, ...app].sort(),
  });
  expect(map.moduleHashes['./src/Orphan.ts']).toMatch(HASH);
  expect(map.sceneIds).toEqual(['inbox--full', 'inbox--empty-inbox', 'profile--main']);
  expect(map.storyCounts).toMatchObject({
    './src/Inbox.scenes.tsx': 2,
    './src/Profile.scenes.tsx': 1,
  });
  expect(map.header.generatedFiles).toEqual({
    './.rnstorybook/storybook.requires.ts': {
      generatedBy: 'storybook-requires',
      inputs: ['./.rnstorybook/index.tsx', './.rnstorybook/main.ts'],
    },
  });

  write(root, '.rnstorybook/notes.ts', 'export const unused = 1;');
  const after = mapOf(root, modules);
  expect(after.moduleHashes).toEqual(map.moduleHashes);
  expect(after.storyClosures).toEqual(map.storyClosures);

  // A file named like the entry but of no source extension is no entry.
  const { '.rnstorybook/index.tsx': entry, ...withoutEntry } = modules;
  const other = mapOf(root, { ...withoutEntry, '.rnstorybook/index.mjs': entry });
  expect(other.storyClosures['./src/Text.stories.tsx']).toEqual(
    ['./.rnstorybook/preview.tsx', './src/Text.tsx', './src/theme.ts'].sort()
  );
});

const SDK = '@sherlo/react-native-storybook';
const MODE_IMPORT = `import { isStorybookMode } from '${SDK}';`;
const MODE_BRANCH = `if (isStorybookMode) {
  registerRootComponent(StorybookUIRoot);
} else {
  require('../index');
}`;

it.each([
  ['the branch setup writes', `${MODE_IMPORT}\n${MODE_BRANCH}`, false],
  [
    'the same branch in a file of requires',
    `const { isStorybookMode } = require('${SDK}');\n${MODE_BRANCH}`,
    false,
  ],
  ['a second require of the app', `${MODE_IMPORT}\nrequire('../index');\n${MODE_BRANCH}`, true],
  [
    'a second require of the app, as a template',
    `${MODE_IMPORT}\nrequire(\`../index\`);\n${MODE_BRANCH}`,
    true,
  ],
  [
    'a second import of the app, as a sum of strings',
    `${MODE_IMPORT}\nimport('../' + 'index');\n${MODE_BRANCH}`,
    true,
  ],
  ['a flag of the project itself', `const isStorybookMode = true;\n${MODE_BRANCH}`, true],
  [
    'the app required in Storybook mode',
    `${MODE_IMPORT}\nif (isStorybookMode) { require('../index'); } else {}`,
    true,
  ],
])('the app is in what a story reaches: %s', (_shape, entrySource, storyReachesApp) => {
  const root = project({
    '.rnstorybook/index.tsx': entrySource,
    'src/Inbox.scenes.tsx': `import { scenes } from '${SDK}/scenes';\nexport default scenes({ scenes: { Full: { ready: 'a' } } });`,
  });
  const map = mapOf(root, {
    ...storybookModules(['src/Text.stories.tsx']),
    '.rnstorybook/index.tsx': {
      imports: [REQUIRES, 'src/Provider.tsx', ['index.js', '../index']],
    },
    'src/Provider.tsx': { imports: ['src/theme.ts', SCENE_LIST] },
    [SCENE_LIST]: { imports: ['src/Inbox.scenes.tsx'] },
    'src/Inbox.scenes.tsx': {},
    'src/theme.ts': {},
    'src/Text.stories.tsx': {},
    'index.js': { imports: ['src/App.tsx'] },
    // The app also uses a file every story has around it: that file stays in every story's reach.
    'src/App.tsx': { imports: ['src/theme.ts'] },
  });

  const everyStory = ['./.rnstorybook/index.tsx', './src/Provider.tsx', './src/theme.ts'];
  const app = ['./index.js', './src/App.tsx'];
  expect(map.storyClosures).toEqual({
    './src/Text.stories.tsx': [...everyStory, ...(storyReachesApp ? app : [])].sort(),
    './src/Inbox.scenes.tsx': [...everyStory, ...app].sort(),
  });
});

const STORIES: Record<string, string> = {
  'src/Sanity/Hello.stories.tsx': `export default { title: 'Sanity/Hello' };
export const Empty = {};
export const Filled = { args: {} };`,
  // A folder does not say its own name twice.
  'src/Button/Button.stories.tsx': `export default { component: null };
export const Primary = {};
export const Secondary = () => null;
export function Tertiary() { return null; }`,
  // A file name that says nothing is dropped.
  'src/Card/stories.tsx': `const meta = { component: null };
export default meta;
export const A = {};`,
  'src/Chip/index.stories.tsx': `export default {};
export const A = {};`,
  'src/screens/Odd.Name.stories.tsx': `export default {};
export const Default = {};
export const Error = {};`,
  // The loader's own folder is stripped from the path first.
  'src/src/Nested.stories.tsx': `export default {};
export const A = {};`,
  'src/PriceTag.stories.tsx': `const meta = { title: 'Storefront/PriceTag' } satisfies object;
export default meta;
export const One = {};
export { One as Alias };`,
  'src/Checkout.stories.tsx': `export default { title: 'Storefront/Checkout' };
export const Basic = {
  decorators: [(Story: () => unknown) => [{ style: { padding: 12 } }, Story]],
};`,
  'src/Inc.stories.tsx': `export default { includeStories: /^Show/ };
export const ShowA = {};
export const ShowB = {};
export const Hidden = {};`,
  'src/Exc.stories.tsx': `export default { title: 'Exc', excludeStories: ['helper'] };
export const helper = () => 1;
export const S1 = {};`,
  // Storybook counts a truthy __namedExportsOrder as a story.
  'src/Order.stories.tsx': `export default { title: 'Order' };
export const A = {};
export const B = {};
export const __namedExportsOrder = ['B', 'A'];`,
  'src/Falsy.stories.tsx': `export default { title: 'Falsy' };
export const A = {};
export const Off = undefined;`,
  'src/Computed.stories.tsx': `const t = (s: string) => s;
export default { title: t('Computed') };
export const A = {};
export const B = {};`,
  'src/Spread.stories.tsx': `const base = {};
export default { ...base, title: 'A/B' };
export const A = {};`,
  'src/NoDefault.stories.tsx': `export const A = {};`,
  // What "export *" brings cannot be counted without running it.
  'src/Star.stories.tsx': `export * from './shared';
export default { title: 'Star' };
export const A = {};`,
};

const UNREADABLE_TITLES = [
  'src/Computed.stories.tsx',
  'src/NoDefault.stories.tsx',
  'src/Spread.stories.tsx',
];

/** The requires file, with one loader entry over src for each title prefix. */
function loaderSource(prefixes: string[]): string {
  const entries = prefixes.map(
    (prefix) =>
      `{ titlePrefix: "${prefix}", directory: "./src", files: "**/*.stories.tsx", req: require.context('../src', true, /(?:\\.|\\/)stories\\.tsx$/) }`
  );
  return `const normalizedStories = [${entries.join(', ')}];`;
}

function storyMap(prefixes: string[] | null) {
  const root = project({ ...STORIES, 'src/shared.ts': 'export const Shared = {};' });
  if (prefixes) write(root, REQUIRES, loaderSource(prefixes));
  const modules = storybookModules(Object.keys(STORIES));
  Object.keys(STORIES).forEach((story) => (modules[story] = {}));
  return { root, map: mapOf(root, modules) };
}

/** What Storybook's own code shows for a story file. */
function storybookShows(file: string, titlePrefix: string): { title: string; count: number } {
  const loaded: { exports: Record<string, any> } = { exports: {} };
  const code = transformSync(STORIES[file], { loader: 'tsx', format: 'cjs' }).code;
  vm.runInNewContext(`(function (module, exports, require) {${code}\n})`)(
    loaded,
    loaded.exports,
    () => ({ Shared: {} })
  );
  const meta = loaded.exports.default;
  if (!meta) return { title: '(file skipped)', count: 0 };
  const specifier = {
    titlePrefix,
    directory: './src',
    files: '**/*.stories.tsx',
    importPathMatcher: /(?:^|[./])stories\.tsx$/,
  };
  const title = userOrAutoTitleFromSpecifier(file.replace(/^src/, '.'), specifier, meta.title);
  const count = Object.keys(loaded.exports).filter(
    (name) => name !== 'default' && isExportStory(name, meta) && loaded.exports[name]
  ).length;
  return { title: title.replace('./', ''), count };
}

it('titles are what Storybook derives, from literal titles only', () => {
  ['', 'UI'].forEach((prefix) => {
    const { map } = storyMap([prefix]);
    const readable = Object.keys(STORIES).filter((file) => !UNREADABLE_TITLES.includes(file));

    expect(map.storyTitles).toEqual(
      Object.fromEntries(readable.map((file) => [`./${file}`, storybookShows(file, prefix).title]))
    );
  });

  // Without a loader that says one title prefix for the folder, no title can be trusted.
  expect(storyMap(null).map.storyTitles).toEqual({});
  expect(storyMap(['UI', 'Docs']).map.storyTitles).toEqual({});
  const { root, map } = storyMap(['UI', 'UI']);
  expect(map.storyTitles['./src/Sanity/Hello.stories.tsx']).toBe('UI/Sanity/Hello');
  // The same titles, by import path, are how a story that does not load is named. A file called
  // just "stories.tsx" is not listed there.
  const { './src/Card/stories.tsx': unlisted, ...listed } = map.storyTitles;
  expect(unlisted).toBe('UI/Card');
  expect(readTitlesByImportPath(path.join(root, REQUIRES))).toEqual(listed);
});

it('story counts per file match what Storybook shows', () => {
  const { map } = storyMap(['']);
  // Neither can be counted without running the file: an "export *" and a spread default export.
  const uncountable = ['src/Spread.stories.tsx', 'src/Star.stories.tsx'];
  // Storybook skips a file with no default export.
  const countable = Object.keys(STORIES).filter(
    (file) => !uncountable.includes(file) && file !== 'src/NoDefault.stories.tsx'
  );

  expect(map.storyCounts).toMatchObject(
    Object.fromEntries(countable.map((file) => [`./${file}`, storybookShows(file, '').count]))
  );
  uncountable.forEach((file) => expect(map.storyCounts[`./${file}`]).toBeUndefined());
});

it('the module map is written only when asked for and never changes the bundle', () => {
  const modules = { 'src/a.ts': {} };
  const rows: [string, string | undefined, boolean, string, boolean][] = [
    ['not asked for', undefined, false, 'android', false],
    ['another value', 'true', false, 'android', false],
    ['asked for', '1', false, 'android', true],
    ["Sherlo's hand-over file, as on EAS", undefined, true, 'android', true],
    ["the web bundle beside the phone's", '1', false, 'web', false],
  ];
  rows.forEach(([row, value, handOver, platform, written]) => {
    delete process.env.SHERLO_MODULE_MANIFEST;
    if (value) process.env.SHERLO_MODULE_MANIFEST = value;
    const root = project(handOver ? { '.sherlo/data.json': '{}' } : {});

    expect([row, bundle(root, graphOf(root, modules, platform)) !== null]).toEqual([row, written]);
  });

  process.env.SHERLO_MODULE_MANIFEST = '1';
  const root = project();
  const graph = graphOf(root, modules);
  expect(bundle(root, graph)).toBe(bundle(root, graph));

  // The app's own serializer is handed what Metro handed, and its output is the bundle.
  const own = vi.fn(() => 'THE APP BUNDLE');
  const args = ['index.js', [], graph, { projectRoot: root }] as const;
  expect(serializerOf(root, { customSerializer: own })(...args)).toBe('THE APP BUNDLE');
  expect(own).toHaveBeenCalledWith(...args);
  delete process.env.SHERLO_MODULE_MANIFEST;
  expect(serializerOf(root, { customSerializer: own }, { enabled: false })).toBe(own);
  process.env.SHERLO_MODULE_MANIFEST = '1';

  // A bare React Native config names no serializer: the bundle is made by Metro's own.
  const bare = project();
  const bareBundle = serializerOf(bare, undefined)('index.js', [], graphOf(bare, {}), {
    projectRoot: bare,
    createModuleId: () => 0,
    processModuleFilter: () => true,
  });
  expect(typeof bareBundle).toBe('string');
  expect(fs.existsSync(path.join(bare, MAP_PATH))).toBe(true);

  // A graph of a shape Metro does not have today leaves no map and fails nothing.
  const unknown = project();
  expect(bundle(unknown, { dependencies: {} })).toBeNull();

  const load = Module._load;
  vi.spyOn(Module, '_load').mockImplementation(function (this: unknown, ...request: any[]) {
    if (/^metro\/(private|src)\//.test(request[0])) throw new Error('no such Metro file');
    return load.apply(this, request);
  });
  expect(serializerOf(project(), undefined)).toBeUndefined();
});
