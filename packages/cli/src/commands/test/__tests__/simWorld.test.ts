/**
 * A SIM WORLD: the hand-written tree of files `sherlo test` takes in place of an app, when the
 * config's `simulation` field names one. How it is written, how it is refused, what the service is
 * sent and which stories an edit of it touches. Two branches merging one: ./simWorldMerge.test.ts.
 */
import path from 'path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { openOutsideWorld, type OutsideWorld } from '../../../__tests__/outsideWorld';
import { writeFiles } from '../../../__tests__/outsideWorld/project';
import { validateModuleManifestBuffer } from '../../../seams/readModuleManifest';
import {
  composeSimWorldFile,
  deriveSimManifest,
  formatSimModuleFile,
  formatSimWorldConfig,
  readSimWorld,
  resolveSimulationWorldPath,
  type SimModule,
  type SimStory,
  type SimWorld,
} from '..';

let world: OutsideWorld;

beforeEach(async () => {
  world = await openOutsideWorld();
});
afterEach(() => world.close());

const BUTTON = 'src/Button.tsx';
const CARD = 'src/Card.tsx';
const HOME = 'src/Home.tsx';
const STORY = 'src/Card.stories.tsx';

const BASIC: SimStory = {
  id: 'card--basic',
  title: 'Shop/Card',
  name: 'Basic',
  render: { text: 'Card', bg: '#ffffff' },
};

/** A story file that imports a card, the card imports a button, and one screen stands apart. */
const shop = (): SimModule[] => [
  moduleOf(BUTTON, 'button v1'),
  moduleOf(STORY, 'shell', [CARD], [structuredClone(BASIC)]),
  moduleOf(CARD, 'card v1', [BUTTON]),
  moduleOf(HOME, 'home v1'),
];

it('a world has one exact written form', () => {
  const story = moduleOf(
    STORY,
    'shell',
    [BUTTON, CARD],
    [
      { id: 'card--bare', render: { text: 'Bare', bg: '#000000' } },
      { ...BASIC, error: true },
    ]
  );
  const config = formatSimWorldConfig({ simVersion: 1, run: { outcome: 'ok' } });

  expect(config).toBe('{\n  "simVersion": 1,\n\n  "run": {\n    "outcome": "ok"\n  }\n}\n');
  // Empty `imports` and `stories` are left out.
  expect(formatSimModuleFile(moduleOf(BUTTON, 'button v1'))).toBe(
    '{\n  "content": "button v1"\n}\n'
  );
  // One value on a line, a blank line between neighbours, keys in this order.
  expect(formatSimModuleFile(story)).toBe(`{
  "content": "shell",

  "imports": [
    "src/Button.tsx",

    "src/Card.tsx"
  ],

  "stories": [
    {
      "id": "card--bare",

      "render": {
        "text": "Bare",

        "bg": "#000000"
      }
    },

    {
      "id": "card--basic",

      "title": "Shop/Card",

      "name": "Basic",

      "error": true,

      "render": {
        "text": "Card",

        "bg": "#ffffff"
      }
    }
  ]
}
`);

  const modules = [moduleOf(BUTTON, 'button v1'), story, moduleOf(CARD, 'card v1')];
  for (const outcome of ['ok', 'crash-on-launch', 'system-error'] as const) {
    const dirPath = writeWorld(`worlds/${outcome}`, {
      'world.json': formatSimWorldConfig({ simVersion: 1, run: { outcome } }),
      ...filesOf(modules),
    });

    expect(readSimWorld(dirPath).parsed).toEqual({
      simVersion: 1,
      // In the order of their paths, whatever order the files were written in.
      modules,
      run: { outcome },
    });
  }
});

it('a bad world is refused with every problem listed', () => {
  const twice = [BASIC];
  const dirPath = writeWorld('bad', {
    'world.json': '{ "simVersion": 2, "run": { "outcome": "explode" } }',
    'README.md': 'notes',
    'src\\win.tsx.json': '{}',
    'src/broken.tsx.json': '{ not json',
    'src/list.tsx.json': '[]',
    'src/empty.tsx.json': '{ "content": 42, "imports": [], "stories": [] }',
    'src/story.tsx.json': JSON.stringify({
      content: 'c',
      stories: [
        { id: '', error: false, render: {} },
        { id: 'a', title: '', render: { text: 'A', bg: 'white' } },
      ],
    }),
    'src/unsorted.tsx.json': formatSimModuleFile(moduleOf('', 'c', ['src/z', 'src/a'])),
    'src/loose.tsx.json': '{ "content": "c" }',
    'src/ghost.tsx.json': formatSimModuleFile(moduleOf('', 'c', ['src/nowhere.tsx'])),
    'src/one.tsx.json': formatSimModuleFile(moduleOf('', 'c', [], twice)),
    'src/two.tsx.json': formatSimModuleFile(moduleOf('', 'c', [], twice)),
  });

  const problems = refusalOf(() => readSimWorld(dirPath))
    .split('\n  - ')
    .slice(1);

  expect(problems).toEqual(
    [
      'world.json `simVersion` must be the number 1 (got 2)',
      'world.json `run.outcome` "explode" is not recognized',
      'README.md is not a module file',
      'src/broken.tsx.json is not valid JSON',
      'src/empty.tsx.json must have string `content`',
      'src/empty.tsx.json `imports` must be a non-empty array',
      'src/empty.tsx.json `stories` must be a non-empty array',
      'src/list.tsx.json must contain a JSON object',
      'src/loose.tsx.json is not in canonical form',
      'src/story.tsx.json stories[0] must have a non-empty string `id`',
      'src/story.tsx.json stories[0] `error` must be `true` when present',
      'src/story.tsx.json stories[0] must have a `render` object with string `text`',
      'src/story.tsx.json stories[1] `title` must be a non-empty string',
      'src/story.tsx.json stories[1] `render.bg` must be a `#rrggbb` colour',
      'src/unsorted.tsx.json `imports` must be sorted',
      'src\\win.tsx.json names a module path that contains a backslash',
      'src/ghost.tsx.json imports "src/nowhere.tsx", which no file declares',
      'story id "card--basic" is declared by both src/one.tsx and src/two.tsx',
    ].map((problem) => expect.stringContaining(problem))
  );

  expect(() => readSimWorld(writeWorld('headless', { 'a.json': '{}' }))).toThrow(
    'the world has no world.json'
  );
  expect(() => readSimWorld(path.join(dirPath, 'README.md'))).toThrow('is not a directory');
});

it('a config without a simulation is a normal run', () => {
  const projectRoot = world.project({
    'sherlo.config.json': { token: 'tok' },
    'sim-world/world.json': '{}',
    'ci/sherlo.config.json': { simulation: '../worlds/shop' },
    'worlds/shop/world.json': '{}',
  });
  const configPath = path.join(projectRoot, 'sherlo.config.json');

  // A tree lying around is not asked for.
  expect(resolveSimulationWorldPath({ projectRoot })).toBeUndefined();
  // The path starts from the folder of the config, also one named with --config.
  expect(resolveSimulationWorldPath({ projectRoot, config: 'ci/sherlo.config.json' })).toBe(
    path.join(projectRoot, 'worlds/shop')
  );

  writeFiles(projectRoot, { 'sherlo.config.json': { simulation: 'worlds/missing' } });
  const missing = refusalOf(() => resolveSimulationWorldPath({ projectRoot }));
  expect(missing).toContain(`\`simulation\` in ${configPath} names a sim world tree that does not`);
  expect(missing).toContain(path.join(projectRoot, 'worlds/missing'));

  for (const simulation of [7, '', '   ', { path: 'w' }, null]) {
    writeFiles(projectRoot, { 'sherlo.config.json': { simulation } });

    expect(() => resolveSimulationWorldPath({ projectRoot })).toThrow(
      `\`simulation\` in ${configPath} must be a non-empty string`
    );
  }
});

it('a composed world is one the API takes', () => {
  const modules = shop();
  modules[1].stories.push({ id: 'card--bare', error: true, render: { text: 'B', bg: '#000000' } });

  const sent = composeSimWorldFile(simWorld(modules)).toString();

  // One document with sorted keys: each story names its file, an error is listed under `run`,
  // and the import edges stay behind.
  expect(sent).toBe(
    '{"modules":{"src/Button.tsx":"button v1","src/Card.stories.tsx":"shell",' +
      '"src/Card.tsx":"card v1","src/Home.tsx":"home v1"},' +
      '"run":{"outcome":"ok","storyErrors":["card--bare"]},"simVersion":1,"stories":[' +
      '{"file":"src/Card.stories.tsx","id":"card--basic","name":"Basic",' +
      '"render":{"bg":"#ffffff","text":"Card"},"title":"Shop/Card"},' +
      '{"file":"src/Card.stories.tsx","id":"card--bare",' +
      '"render":{"bg":"#000000","text":"B"}}]}'
  );
});

it.each<[string, (modules: Record<string, SimModule>) => void, string[], string[]]>([
  ['a module no story reaches', (at) => (at[HOME].content = 'home v2'), [HOME], []],
  ['a module two imports from a story', (at) => (at[BUTTON].content = 'v2'), [BUTTON], [STORY]],
  ["a story's render", (at) => (at[STORY].stories[0].render.text = 'v2'), [STORY], [STORY]],
  ['a story renamed', (at) => (at[STORY].stories[0].name = 'Default'), [STORY], [STORY]],
  ['a story set to fail', (at) => (at[STORY].stories[0].error = true), [STORY], [STORY]],
  ['an import added', (at) => (at[CARD].imports = [BUTTON, HOME]), [CARD], [STORY]],
])('an edit changes only what depends on it: %s', (_name, edit, changedFiles, retested) => {
  const before = deriveSimManifest(simWorld(shop())).parsed;
  const modules = shop();
  edit(Object.fromEntries(modules.map((module) => [module.path, module])));
  const manifest = deriveSimManifest(simWorld(modules));
  const after = manifest.parsed;

  const changed = Object.keys(after.moduleHashes).filter(
    (file) => after.moduleHashes[file] !== before.moduleHashes[file]
  );
  expect(changed).toEqual(changedFiles);
  // The service tests a story again when its file or anything in its closure changed.
  const touched = Object.entries(after.storyClosures)
    .filter(([file, closure]) => [file, ...closure].some((member) => changed.includes(member)))
    .map(([file]) => file);
  expect(touched).toEqual(retested);

  expect(validateModuleManifestBuffer(manifest.raw)!.parsed).toEqual(after);
  expect(after.header).toEqual(before.header);
});

it('a story depends on every file its imports reach, and no order of the tree matters', () => {
  const manifest = deriveSimManifest(simWorld(shop()));

  expect(manifest.parsed).toMatchObject({
    version: 1,
    storyClosures: { [STORY]: [CARD, BUTTON].sort() },
    imports: { [BUTTON]: [], [CARD]: [BUTTON], [HOME]: [], [STORY]: [CARD] },
    storyTitles: { [STORY]: 'Shop/Card' },
    storyCounts: { [STORY]: 1 },
  });
  expect(deriveSimManifest(simWorld(shop().reverse())).raw).toEqual(manifest.raw);

  const circle = [
    moduleOf('src/a', 'a', ['src/b'], [{ id: 'a', render: BASIC.render }]),
    moduleOf('src/b', 'b', ['src/c']),
    moduleOf(
      'src/c',
      'c',
      ['src/a'],
      [
        { id: 'c', title: 'C', render: BASIC.render },
        { id: 'd', title: 'D', render: BASIC.render },
      ]
    ),
  ];

  expect(deriveSimManifest(simWorld(circle)).parsed).toMatchObject({
    storyClosures: { 'src/a': ['src/b', 'src/c'], 'src/c': ['src/a', 'src/b'] },
    // A file whose stories declare no title, or two, is given none.
    storyTitles: {},
    storyCounts: { 'src/a': 1, 'src/c': 2 },
  });
});

/* ========================================================================== */

function moduleOf(
  modulePath: string,
  content: string,
  imports: string[] = [],
  stories: SimStory[] = []
): SimModule {
  return { path: modulePath, content, imports, stories };
}

const simWorld = (modules: SimModule[]): SimWorld => ({
  simVersion: 1,
  modules,
  run: { outcome: 'ok' },
});

const filesOf = (modules: SimModule[]) =>
  Object.fromEntries(modules.map((module) => [`${module.path}.json`, formatSimModuleFile(module)]));

function writeWorld(name: string, files: Record<string, string>): string {
  const dirPath = path.join(world.project({}), name);
  writeFiles(dirPath, files);
  return dirPath;
}

function refusalOf(read: () => unknown): string {
  try {
    read();
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error('Nothing was refused.');
}
