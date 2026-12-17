'use strict';

/**
 * Regression coverage for what-the-bundle-tells-the-server-about-itself
 * (SHERLO-1894/1919 Diff Scope). A story newly taken into the Storybook glob
 * (e.g. a `.rnstorybook/main.ts` pattern widened to cover a folder that
 * already existed on disk) was reported by the server as "reused from the
 * previous build" - a build that never held it. The server's own union rule
 * (sherlo-api#388, traced by hand) only fails to notice a new story when that
 * story's OWN FILE is missing from `moduleHashes`, or its key is missing from
 * `storyClosures`, or both - the manifest is the one place either could go
 * wrong on this repository's side.
 *
 * This pins the manifest's half of the contract directly: a story require.
 * context newly matches a file the graph never carried before, and the
 * emitted manifest must carry that file's OWN hash and OWN closure - the
 * server cannot mark anything "changed" for a story it was never told about.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

const applySherloTransforms = require('../../metro/applySherloTransforms');

type FakeModule = { output: { data: { code: string } }[]; dependencies: Map<string, unknown> };
type FakeGraph = { dependencies: Map<string, FakeModule> };

function fakeModule(code: string, deps: Map<string, unknown>): FakeModule {
  return { output: [{ data: { code } }], dependencies: deps };
}

/**
 * A require.context-based Storybook graph rooted at `root`, matching exactly
 * one story file, modeled the same way `.rnstorybook/main.ts`'s glob resolves
 * into `storybook.requires.ts`'s generated require.context.
 */
function buildStorybookGraph(
  root: string,
  storyRelPaths: string[],
  contextDirRelPath = 'src'
): FakeGraph {
  const requiresPath = path.join(root, '.rnstorybook', 'storybook.requires.ts');
  // Metro names a require.context module `<directory>?ctx=<hash>`, and that
  // suffix is the only place the gathered directory is recorded - the manifest
  // reads the story titles' base directory back out of it.
  const ctxPath = `${path.join(root, contextDirRelPath)}?ctx=0123456789abcdef`;

  const dependencies = new Map<string, FakeModule>();
  const ctxDeps = new Map<string, unknown>();

  storyRelPaths.forEach((storyRelPath, index) => {
    const storyAbsPath = path.join(root, storyRelPath);
    const componentAbsPath = storyAbsPath.replace(/\.stories\.tsx$/, '.tsx');
    ctxDeps.set(`story${index}`, { absolutePath: storyAbsPath, data: { data: {} } });
    dependencies.set(
      storyAbsPath,
      fakeModule(
        `STORY_CODE_${index}`,
        new Map([['component', { absolutePath: componentAbsPath, data: { data: {} } }]])
      )
    );
    dependencies.set(componentAbsPath, fakeModule(`COMPONENT_CODE_${index}`, new Map()));
  });

  dependencies.set(
    requiresPath,
    fakeModule(
      'REQUIRES_CODE',
      new Map([['ctx', { absolutePath: ctxPath, data: { data: { contextParams: {} } } }]])
    )
  );
  dependencies.set(ctxPath, fakeModule('CTX_CODE', ctxDeps));

  return { dependencies };
}

/** Emits the manifest sidecar for `graph` and returns it parsed. */
function emitManifest(
  root: string,
  graph: FakeGraph
): {
  moduleHashes: Record<string, string>;
  storyClosures: Record<string, string[]>;
  imports: Record<string, string[]>;
  storyTitles: Record<string, string>;
  storyCounts: Record<string, number>;
  sceneIds: string[];
} {
  const result = applySherloTransforms(
    { projectRoot: root, resolver: {}, serializer: { customSerializer: () => 'BYTES' } },
    { enabled: true }
  );
  result.serializer.customSerializer('index.js', [], graph, { projectRoot: root });
  const manifestPath = path.join(root, 'node_modules', '.cache', 'sherlo', 'module-manifest.json');
  return JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
}

describe('module manifest - a story newly taken into the Storybook glob', () => {
  const ENV_FLAG = 'SHERLO_MODULE_MANIFEST';

  beforeEach(() => {
    process.env[ENV_FLAG] = '1';
  });
  afterEach(() => {
    delete process.env[ENV_FLAG];
  });

  it('a story file the previous bundle never carried is emitted with its own hash and its own closure', () => {
    // The ancestor build's glob matched only Button - Typography's folder
    // existed on disk but the glob never reached it, so the ancestor's graph
    // (and therefore its manifest) never carried Typography at all.
    const ancestorRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-manifest-ancestor-'));
    const ancestorGraph = buildStorybookGraph(ancestorRoot, ['src/Button.stories.tsx']);
    const ancestorManifest = emitManifest(ancestorRoot, ancestorGraph);
    fs.rmSync(ancestorRoot, { recursive: true, force: true });

    // The current build's glob was widened to also match Typography - a
    // second require.context target the ancestor's manifest has no key for.
    const currentRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-manifest-current-'));
    const currentGraph = buildStorybookGraph(currentRoot, [
      'src/Button.stories.tsx',
      'src/Typography/Typography.stories.tsx',
    ]);
    const currentManifest = emitManifest(currentRoot, currentGraph);
    fs.rmSync(currentRoot, { recursive: true, force: true });

    const newStoryPath = './src/Typography/Typography.stories.tsx';
    const newComponentPath = './src/Typography/Typography.tsx';

    // The new story's file is a key the ancestor manifest never had...
    expect(ancestorManifest.moduleHashes[newStoryPath]).toBeUndefined();
    expect(ancestorManifest.storyClosures[newStoryPath]).toBeUndefined();

    // ...and the current manifest carries it with its own hash...
    expect(currentManifest.moduleHashes[newStoryPath]).toMatch(/^[0-9a-f]{64}$/);
    // ...and its own closure, reaching the component the story renders.
    expect(currentManifest.storyClosures[newStoryPath]).toContain(newComponentPath);

    // The pre-existing story is unaffected - the widened glob did not touch it.
    expect(currentManifest.storyClosures['./src/Button.stories.tsx']).toEqual(
      ancestorManifest.storyClosures['./src/Button.stories.tsx']
    );
  });

  it('the module map lists, for each file, the files it imports', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-manifest-imports-'));
    const graph = buildStorybookGraph(root, ['src/Button.stories.tsx']);
    const manifest = emitManifest(root, graph);
    fs.rmSync(root, { recursive: true, force: true });

    expect(manifest.imports['./src/Button.stories.tsx']).toEqual(['./src/Button.tsx']);
    expect(manifest.imports['./src/Button.tsx']).toEqual([]);
    expect(Object.keys(manifest.imports).sort()).toEqual(Object.keys(manifest.moduleHashes).sort());
  });

  it('a file that imports a folder scan or a file outside the project lists them by specifier and by path from the root', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-manifest-imports-outside-'));
    const graph = buildStorybookGraph(root, ['src/Button.stories.tsx']);
    const buttonPath = path.join(root, 'src', 'Button.tsx');
    const outsidePath = path.join(path.dirname(root), 'shared-ui', 'x.ts');
    graph.dependencies.set(
      buttonPath,
      fakeModule(
        'COMPONENT_CODE_0',
        new Map<string, unknown>([
          ['outside', { absolutePath: outsidePath, data: { data: {} } }],
          [
            'icons',
            {
              absolutePath: `${path.join(root, 'src', 'icons')}?ctx=abc`,
              data: { name: './icons', data: { contextParams: {} } },
            },
          ],
        ])
      )
    );
    const manifest = emitManifest(root, graph);
    fs.rmSync(root, { recursive: true, force: true });

    expect(manifest.imports['./src/Button.tsx']).toEqual([`../shared-ui/x.ts`, 'context:./icons']);
  });

  it('an import outside the project under node_modules is left out of the imports list', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-manifest-imports-deps-'));
    const graph = buildStorybookGraph(root, ['src/Button.stories.tsx']);
    const buttonPath = path.join(root, 'src', 'Button.tsx');
    const dependencyPath = path.join(path.dirname(root), 'node_modules', 'lib', 'index.js');
    graph.dependencies.set(
      buttonPath,
      fakeModule(
        'COMPONENT_CODE_0',
        new Map<string, unknown>([
          ['dependency', { absolutePath: dependencyPath, data: { data: {} } }],
        ])
      )
    );
    const manifest = emitManifest(root, graph);
    fs.rmSync(root, { recursive: true, force: true });

    expect(manifest.imports['./src/Button.tsx']).toEqual([]);
  });

  it('the manifest carries scene ids beside story ids', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-manifest-scenes-'));
    const graph = buildStorybookGraph(root, ['src/Button.stories.tsx']);
    fs.mkdirSync(path.join(root, 'src'), { recursive: true });
    fs.writeFileSync(
      path.join(root, 'src', 'Inbox.scenes.tsx'),
      `import { scenes } from '@sherlo/react-native-storybook/scenes';
export default scenes({ scenes: { Full: {}, 'Empty Inbox': {} } });`
    );
    const manifest = emitManifest(root, graph);
    fs.rmSync(root, { recursive: true, force: true });

    expect(Object.keys(manifest.storyClosures)).toEqual(['./src/Button.stories.tsx']);
    expect(manifest.sceneIds).toEqual(['inbox--full', 'inbox--empty-inbox']);
  });
});

/**
 * On Storybook's default setup the app starts Storybook from an entry file
 * (`.rnstorybook/index.tsx`) beside the generated requires file. No story
 * imports it, yet an edit to it - or to a provider it imports - changes every
 * story. The trap: the entry also imports the requires file, which reaches every
 * story, so walking it without a stop would put each story into every other's
 * closure.
 */
describe('module manifest - the Storybook entry file', () => {
  const ENV_FLAG = 'SHERLO_MODULE_MANIFEST';

  beforeEach(() => {
    process.env[ENV_FLAG] = '1';
  });
  afterEach(() => {
    delete process.env[ENV_FLAG];
  });

  const BUTTON_STORY = './src/Button.stories.tsx';
  const TYPOGRAPHY_STORY = './src/Typography/Typography.stories.tsx';
  const PROVIDER = './src/Provider.tsx';
  const ENTRY = './.rnstorybook/index.tsx';

  /** Two stories, plus an entry that imports the requires file and a provider. */
  function emitClosuresWithEntry(entryFileName = 'index.tsx'): Record<string, string[]> {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-manifest-entry-'));
    const graph = buildStorybookGraph(root, [
      'src/Button.stories.tsx',
      'src/Typography/Typography.stories.tsx',
    ]);
    const providerAbsPath = path.join(root, 'src', 'Provider.tsx');
    const requiresAbsPath = path.join(root, '.rnstorybook', 'storybook.requires.ts');
    graph.dependencies.set(providerAbsPath, fakeModule('PROVIDER_CODE', new Map()));
    graph.dependencies.set(
      path.join(root, '.rnstorybook', entryFileName),
      fakeModule(
        'ENTRY_CODE',
        new Map([
          ['requires', { absolutePath: requiresAbsPath, data: { data: {} } }],
          ['provider', { absolutePath: providerAbsPath, data: { data: {} } }],
        ])
      )
    );
    const manifest = emitManifest(root, graph);
    fs.rmSync(root, { recursive: true, force: true });
    return manifest.storyClosures;
  }

  it("the Storybook entry file's own imports join every story's closure", () => {
    const storyClosures = emitClosuresWithEntry();

    [BUTTON_STORY, TYPOGRAPHY_STORY].forEach((story) => {
      expect(storyClosures[story]).toContain(ENTRY);
      expect(storyClosures[story]).toContain(PROVIDER);
    });
  });

  it('an index file with an extension that is not a source extension is not the entry', () => {
    const storyClosures = emitClosuresWithEntry('index.mjs');

    expect(storyClosures[BUTTON_STORY]).not.toContain('./.rnstorybook/index.mjs');
    expect(storyClosures[BUTTON_STORY]).not.toContain(PROVIDER);
  });

  it("CONTROL: the Storybook entry file's stories do not join every story's closure", () => {
    const storyClosures = emitClosuresWithEntry();

    expect(storyClosures[BUTTON_STORY]).not.toContain(TYPOGRAPHY_STORY);
    expect(storyClosures[BUTTON_STORY]).not.toContain('./src/Typography/Typography.tsx');
    expect(storyClosures[TYPOGRAPHY_STORY]).not.toContain(BUTTON_STORY);
    expect(storyClosures[TYPOGRAPHY_STORY]).not.toContain('./src/Button.tsx');
  });
});

/**
 * The manifest's story set is keyed by SOURCE FILE PATH, and the server narrows
 * a build's capture scope by matching that key against the project's configured
 * include/exclude lists. The runner on the device narrows by a different string
 * entirely: a snapshot's display name, `"<title> - <story name>"`, whose first
 * half is the Storybook TITLE of the story's file. The two only coincide by
 * accident - the fixture app's `Sanity/Hello` lives at
 * `src/components/Sanity/Hello.stories.tsx`, which would DERIVE the title
 * `components/Sanity/Hello`. A server that matched paths could therefore drop a
 * story the runner photographs, an under-capture.
 *
 * So the manifest carries the title beside the path. A title that cannot be
 * read without evaluating the story file is OMITTED rather than guessed: the
 * server reads an absent title as "cannot rule this story out" and captures it,
 * while a guessed one would be the same defect wearing a different hat.
 *
 * A title is the first half of a display name and no more, so these tests pin
 * what the manifest SAYS, never a narrowing decision made from it - a per-file
 * title cannot make a certain drop at all. See the header of
 * metro/storyTitleReader.js for why.
 */
describe('module manifest - the title the runner matches a story by', () => {
  const ENV_FLAG = 'SHERLO_MODULE_MANIFEST';

  beforeEach(() => {
    process.env[ENV_FLAG] = '1';
  });
  afterEach(() => {
    delete process.env[ENV_FLAG];
  });

  /** A story file that declares its title straight on the default export. */
  const DECLARED_TITLE_STORY = `import Hello from './Hello';

export default { title: 'Sanity/Hello', component: Hello };
export const Default = {};
`;

  /** The other ordinary CSF form: a named meta constant, exported as default. */
  const CONST_META_STORY = `import type { Meta } from '@storybook/react';
import PriceTag from './PriceTag';

const meta = { title: 'Storefront/PriceTag', component: PriceTag } satisfies Meta<typeof PriceTag>;
export default meta;
export const Default = {};
`;

  /** No title at all - Storybook derives one from the file's path. */
  const AUTO_TITLED_STORY = `import Typography from './Typography';

export default { component: Typography };
export const Default = {};
`;

  /** A title only evaluation could resolve - the manifest must stay silent. */
  const COMPUTED_TITLE_STORY = `import { buildTitle } from '../../titles';
import Mystery from './Mystery';

export default { title: buildTitle('Mystery'), component: Mystery };
export const Default = {};
`;

  const STORY_FILES = [
    { relPath: 'src/components/Sanity/Hello.stories.tsx', source: DECLARED_TITLE_STORY },
    { relPath: 'src/components/Storefront/PriceTag.stories.tsx', source: CONST_META_STORY },
    { relPath: 'src/components/Typography/Typography.stories.tsx', source: AUTO_TITLED_STORY },
    { relPath: 'src/components/Mystery/Mystery.stories.tsx', source: COMPUTED_TITLE_STORY },
  ];

  /**
   * The loader file @storybook/react-native's generator writes, in its own
   * shape: one entry per `stories` glob, carrying the two fields Storybook
   * titles with (titlePrefix, directory) beside the require.context that
   * gathers the files.
   */
  function requiresFileSource(titlePrefix: string): string {
    return `/* do not change this file, it is auto generated by storybook. */
import { start, updateView, View } from '@storybook/react-native';

const normalizedStories = [
  {
    titlePrefix: "${titlePrefix}",
    directory: "./src",
    files: "**/*.stories.tsx",
    importPathMatcher: /\\.stories\\.tsx$/,
    // @ts-ignore
    req: require.context('../src', true, /\\.stories\\.tsx$/),
  },
];

global.STORIES = normalizedStories;

export const view: View = global.view;
`;
  }

  function writeProjectFile(root: string, relPath: string, source: string): void {
    const absPath = path.join(root, relPath);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, source, 'utf8');
  }

  /**
   * A project on disk whose story files and generated loader are the real
   * sources the manifest reads - the graph alone carries neither titles nor the
   * loader's titlePrefix.
   */
  function createProject(options: { titlePrefix: string; withLoaderFile: boolean }): string {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-manifest-titles-'));
    STORY_FILES.forEach((story) => writeProjectFile(root, story.relPath, story.source));
    if (options.withLoaderFile) {
      writeProjectFile(
        root,
        path.join('.rnstorybook', 'storybook.requires.ts'),
        requiresFileSource(options.titlePrefix)
      );
    }
    return root;
  }

  function emitStoryTitles(options: {
    titlePrefix: string;
    withLoaderFile: boolean;
  }): Record<string, string> {
    const root = createProject(options);
    const graph = buildStorybookGraph(
      root,
      STORY_FILES.map((story) => story.relPath)
    );
    const manifest = emitManifest(root, graph);
    fs.rmSync(root, { recursive: true, force: true });
    return manifest.storyTitles;
  }

  it('each story in the manifest carries the display name the runner would match it by', () => {
    const storyTitles = emitStoryTitles({ titlePrefix: '', withLoaderFile: true });

    // Declared on the default export, and NOT the `components/Sanity/Hello`
    // its path would derive - the very mismatch this field removes.
    expect(storyTitles['./src/components/Sanity/Hello.stories.tsx']).toBe('Sanity/Hello');
    // Declared on a named meta constant that is exported as default.
    expect(storyTitles['./src/components/Storefront/PriceTag.stories.tsx']).toBe(
      'Storefront/PriceTag'
    );
    // Declared nowhere, so Storybook derives it from the path relative to the
    // loader's directory - and says the repeated folder name only once.
    expect(storyTitles['./src/components/Typography/Typography.stories.tsx']).toBe(
      'components/Typography'
    );
  });

  it('a story whose title only evaluation could resolve carries no title at all', () => {
    const storyTitles = emitStoryTitles({ titlePrefix: '', withLoaderFile: true });

    expect(storyTitles['./src/components/Mystery/Mystery.stories.tsx']).toBeUndefined();
    // Absent, never empty: an empty string is a title the server could match on.
    expect(Object.values(storyTitles)).not.toContain('');
    // One uncertain story costs its own title and no other's.
    expect(Object.keys(storyTitles)).toHaveLength(STORY_FILES.length - 1);
  });

  it("the loader's titlePrefix is carried into every title, declared or derived", () => {
    const storyTitles = emitStoryTitles({ titlePrefix: 'UI', withLoaderFile: true });

    expect(storyTitles['./src/components/Sanity/Hello.stories.tsx']).toBe('UI/Sanity/Hello');
    expect(storyTitles['./src/components/Typography/Typography.stories.tsx']).toBe(
      'UI/components/Typography'
    );
  });

  it('no readable loader leaves every story untitled rather than titled by its path', () => {
    const storyTitles = emitStoryTitles({ titlePrefix: '', withLoaderFile: false });

    // A title cannot be trusted without the loader's titlePrefix - not even a
    // declared one, which Storybook also prefixes. The map is still emitted, so
    // a consumer can tell this SDK from one that predates titles entirely.
    expect(storyTitles).toEqual({});
  });
});

/**
 * The derived half of a title is pure arithmetic over a path, and Storybook's
 * own version of it has three quirks that are easy to lose in a refactor: the
 * repeated folder name, the meaningless file name, and the loader directory it
 * strips out of the key first. Every expectation below was produced by running
 * Storybook's own `sanitize` + `pathJoin` (autoTitle.ts, as bundled in
 * storybook@9) against the same input, so this table is upstream's answer and
 * not ours. Getting one wrong means inventing a title the runner never matches.
 */
describe('module manifest - the title Storybook derives from a story path', () => {
  const storyTitleReader = require('../../metro/storyTitleReader');

  const SRC_LOADER = { contextDirAbsPath: '/project/src', directory: './src', titlePrefix: '' };

  it('derives the title Storybook derives, quirk for quirk', () => {
    const derive = (contextKey: string): string =>
      storyTitleReader.deriveAutoTitle(SRC_LOADER, contextKey).replace('./', '');

    expect(derive('./Button.stories.tsx')).toBe('Button');
    expect(derive('./components/Sanity/Hello.stories.tsx')).toBe('components/Sanity/Hello');
    // A folder does not say its own name twice.
    expect(derive('./Button/Button.stories.tsx')).toBe('Button');
    // A file name that says nothing is dropped, not titled.
    expect(derive('./Button/index.stories.tsx')).toBe('Button');
    expect(derive('./Button/stories.tsx')).toBe('Button');
    // Only the story extension is stripped - a dot in the name survives.
    expect(derive('./Odd.Name.stories.tsx')).toBe('Odd.Name');
    // The loader's own directory is stripped out of the key first, which bites
    // a project whose src folder holds a second folder of the same name.
    expect(derive('./src/Nested.stories.tsx')).toBe('Nested');
  });

  it('reads a declared title only from the forms a human wrote literally', () => {
    const read = (source: string) => storyTitleReader.readDeclaredTitle(source);

    expect(read("export default { title: 'Sanity/Hello' };")).toEqual({
      isKnown: true,
      declaredTitle: 'Sanity/Hello',
    });
    expect(read("const meta = { title: 'A/B' };\nexport default meta;")).toEqual({
      isKnown: true,
      declaredTitle: 'A/B',
    });
    // No title declared: Storybook derives one from the path, and so do we.
    expect(read('export default { component: Hello };')).toEqual({
      isKnown: true,
      declaredTitle: null,
    });
    // A spread could carry a title, or overwrite the one written beside it.
    expect(read("export default { ...base, title: 'A/B' };")).toEqual({ isKnown: false });
    // Computed, imported, and absent default exports are all unknowable.
    expect(read("export default { title: buildTitle('A') };")).toEqual({ isKnown: false });
    expect(read('export default baseMeta;')).toEqual({ isKnown: false });
    expect(read('export const Default = {};')).toEqual({ isKnown: false });
  });
});

/**
 * Which loader entry gathered a story decides its titlePrefix, and Metro's graph
 * names only the DIRECTORY a require.context reads - not the file-name matcher
 * Storybook picks between two entries over the same directory with. Two such
 * entries that disagree therefore leave the choice unknowable.
 */
describe('module manifest - which loader entry a story belongs to', () => {
  const storyTitleReader = require('../../metro/storyTitleReader');

  const stories = { contextDirAbsPath: '/project/src', directory: './src' };

  it('two entries over one directory decide the title only when they agree', () => {
    const agreeing = [
      { ...stories, titlePrefix: 'UI' },
      { ...stories, titlePrefix: 'UI' },
    ];
    expect(storyTitleReader.findLoaderEntry(agreeing, '/project/src')).toEqual(agreeing[0]);

    const disagreeing = [
      { ...stories, titlePrefix: 'UI' },
      { ...stories, titlePrefix: 'Docs' },
    ];
    expect(storyTitleReader.findLoaderEntry(disagreeing, '/project/src')).toBeNull();
  });

  it('a directory no entry claims has no loader entry at all', () => {
    const entries = [{ ...stories, titlePrefix: '' }];

    expect(storyTitleReader.findLoaderEntry(entries, '/project/packages/ui')).toBeNull();
    // Metro writes `<directory>?ctx=<hash>`; a path without that marker is not a
    // context module, so there is no directory to match on.
    expect(storyTitleReader.findLoaderEntry(entries, null)).toBeNull();
  });
});

/**
 * A scene file is reached through the generated scene list, which the Storybook entry reaches
 * through the SDK, never through Storybook's require.context. The manifest gives it a closure
 * all the same, so an edit that reaches a scene is a change the service can see.
 */
describe('module manifest - scene files', () => {
  const ENV_FLAG = 'SHERLO_MODULE_MANIFEST';

  beforeEach(() => {
    process.env[ENV_FLAG] = '1';
  });
  afterEach(() => {
    delete process.env[ENV_FLAG];
  });

  const BUTTON = './src/Button.stories.tsx';
  const INBOX_SCENES = './src/Inbox.scenes.tsx';
  const PROFILE_SCENES = './src/Profile.scenes.tsx';

  function emitManifestWithScenes() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-manifest-scene-files-'));
    const graph = buildStorybookGraph(root, ['src/Button.stories.tsx']);
    fs.mkdirSync(path.join(root, 'src'), { recursive: true });
    const sceneSource = (names: string) =>
      `import { scenes } from '@sherlo/react-native-storybook/scenes';
export default scenes({ scenes: { ${names} } });`;
    fs.writeFileSync(
      path.join(root, 'src', 'Inbox.scenes.tsx'),
      sceneSource('Full: {}, Empty: {}')
    );
    fs.writeFileSync(path.join(root, 'src', 'Profile.scenes.tsx'), sceneSource('Main: {}'));

    const edge = (absolutePath: string) => ({ absolutePath, data: { data: {} } });
    const inboxPath = path.join(root, 'src', 'Inbox.scenes.tsx');
    const profilePath = path.join(root, 'src', 'Profile.scenes.tsx');
    const listPath = path.join(root, 'node_modules', '.cache', 'sherlo', 'bundled-scenes.js');
    const inboxViewPath = path.join(root, 'src', 'InboxView.tsx');
    const profileViewPath = path.join(root, 'src', 'ProfileView.tsx');
    // A scene file imports only its mocks; the app entry reaches the screens.
    const mocksPath = path.join(root, 'src', 'app.mocks.ts');
    graph.dependencies.set(mocksPath, fakeModule('MOCKS_CODE', new Map()));
    graph.dependencies.set(
      inboxPath,
      fakeModule('INBOX_SCENES_CODE', new Map([['mocks', edge(mocksPath)]]))
    );
    graph.dependencies.set(
      profilePath,
      fakeModule('PROFILE_SCENES_CODE', new Map([['mocks', edge(mocksPath)]]))
    );
    const appPath = path.join(root, 'src', 'App.tsx');
    const themePath = path.join(root, 'src', 'ThemeProvider.tsx');
    graph.dependencies.set(
      appPath,
      fakeModule(
        'APP_CODE',
        new Map([
          ['inbox', edge(inboxViewPath)],
          ['profile', edge(profileViewPath)],
          ['theme', edge(themePath)],
        ])
      )
    );
    graph.dependencies.set(themePath, fakeModule('THEME_CODE', new Map()));
    graph.dependencies.set(
      path.join(root, 'index.js'),
      fakeModule('APP_ENTRY_CODE', new Map([['app', edge(appPath)]]))
    );
    // The entry, the preview and a scene's view each reach the SDK, which reaches the list.
    const sdkPath = path.join(root, 'sdk', 'index.ts');
    const previewPath = path.join(root, '.rnstorybook', 'preview.tsx');
    graph.dependencies.set(sdkPath, fakeModule('SDK_CODE', new Map([['list', edge(listPath)]])));
    graph.dependencies.set(
      previewPath,
      fakeModule('PREVIEW_CODE', new Map([['sdk', edge(sdkPath)]]))
    );
    graph.dependencies
      .get(path.join(root, '.rnstorybook', 'storybook.requires.ts'))
      ?.dependencies.set('preview', edge(previewPath));
    graph.dependencies.set(
      inboxViewPath,
      fakeModule('INBOX_VIEW_CODE', new Map([['sdk', edge(sdkPath)]]))
    );
    graph.dependencies.set(profileViewPath, fakeModule('PROFILE_VIEW_CODE', new Map()));
    graph.dependencies.set(
      listPath,
      fakeModule(
        'LIST_CODE',
        new Map([
          ['inbox', edge(inboxPath)],
          ['profile', edge(profilePath)],
        ])
      )
    );
    graph.dependencies.set(
      path.join(root, '.rnstorybook', 'index.tsx'),
      fakeModule(
        'ENTRY_CODE',
        new Map([
          ['requires', edge(path.join(root, '.rnstorybook', 'storybook.requires.ts'))],
          ['sdk', edge(sdkPath)],
        ])
      )
    );
    const manifest = emitManifest(root, graph);
    fs.rmSync(root, { recursive: true, force: true });
    return manifest;
  }

  it("each scene file's closure holds its own screen view, and the story's closure holds no scene file", () => {
    const manifest = emitManifestWithScenes();

    expect(manifest.storyClosures[INBOX_SCENES]).toContain('./src/InboxView.tsx');
    expect(manifest.storyClosures[PROFILE_SCENES]).toContain('./src/ProfileView.tsx');
    expect(manifest.storyClosures[INBOX_SCENES]).toContain('./.rnstorybook/index.tsx');
    expect(manifest.storyCounts[INBOX_SCENES]).toBe(2);
    expect(manifest.storyCounts[PROFILE_SCENES]).toBe(1);
    expect(manifest.storyTitles[INBOX_SCENES]).toBeUndefined();
    expect(manifest.storyClosures['./src/Button.stories.tsx']).not.toContain(INBOX_SCENES);
  });

  it("a scene's closure holds the app it boots, even code no scene file imports", () => {
    const manifest = emitManifestWithScenes();

    [INBOX_SCENES, PROFILE_SCENES].forEach((sceneFile) => {
      expect(manifest.storyClosures[sceneFile]).toContain('./src/ThemeProvider.tsx');
      expect(manifest.storyClosures[sceneFile]).toContain('./src/InboxView.tsx');
      expect(manifest.storyClosures[sceneFile]).toContain('./src/ProfileView.tsx');
    });
    expect(manifest.storyClosures[BUTTON]).not.toContain('./src/ThemeProvider.tsx');
    expect(manifest.storyClosures[BUTTON]).not.toContain('./src/InboxView.tsx');
  });

  it('the generated scene list makes no scene file reach every other scene', () => {
    const manifest = emitManifestWithScenes();

    const LIST = './node_modules/.cache/sherlo/bundled-scenes.js';
    Object.values(manifest.storyClosures).forEach((closure) => {
      expect(closure).not.toContain(LIST);
      expect(closure).toContain('./sdk/index.ts');
    });
    [BUTTON, INBOX_SCENES, PROFILE_SCENES].forEach((file) => {
      expect(manifest.storyClosures[file]).not.toContain(
        file === PROFILE_SCENES ? INBOX_SCENES : PROFILE_SCENES
      );
    });
    expect(manifest.storyClosures[PROFILE_SCENES]).not.toContain(INBOX_SCENES);
    expect(manifest.storyClosures['./src/Button.stories.tsx']).not.toContain(PROFILE_SCENES);
  });
});

/**
 * One bundler run can serialize more than the phone's graph: `expo export:embed` for an app with
 * web output "server" also bundles for web in the same process, through the same serializer. The
 * module map is one file, so it holds only the graph of the platform the CLI asked for.
 */
describe('module manifest - the platform being bundled', () => {
  const ENV_FLAG = 'SHERLO_MODULE_MANIFEST';
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-manifest-platform-'));
  });
  afterEach(() => {
    delete process.env[ENV_FLAG];
    fs.rmSync(root, { recursive: true, force: true });
  });

  function graphFor(platform: string | undefined, storyRelPaths: string[]) {
    const graph = buildStorybookGraph(root, storyRelPaths);
    return platform ? { ...graph, transformOptions: { platform } } : graph;
  }

  /**
   * Serializes each graph in turn through one serializer, as one bundler process does, and returns
   * the module map file as it reads after each graph (null while there is none).
   */
  function mapAfterEachGraph(graphs: object[]): Array<string | null> {
    const result = applySherloTransforms(
      { projectRoot: root, resolver: {}, serializer: { customSerializer: () => 'BYTES' } },
      { enabled: true }
    );
    const manifestPath = path.join(
      root,
      'node_modules',
      '.cache',
      'sherlo',
      'module-manifest.json'
    );
    return graphs.map((graph) => {
      result.serializer.customSerializer('index.js', [], graph, { projectRoot: root });
      return fs.existsSync(manifestPath) ? fs.readFileSync(manifestPath, 'utf8') : null;
    });
  }

  function storiesIn(map: string | null): string[] {
    return Object.keys(JSON.parse(map as string).storyClosures);
  }

  const PHONE_STORY = 'src/Button.stories.tsx';
  const WEB_STORY = 'src/Button.web.stories.tsx';

  it("a web graph serialized after the phone's graph leaves the module map of the phone's bundle as it was", () => {
    process.env[ENV_FLAG] = 'android';
    const [afterPhone, afterWeb] = mapAfterEachGraph([
      graphFor('android', [PHONE_STORY]),
      graphFor('web', [WEB_STORY]),
    ]);

    expect(storiesIn(afterPhone)).toEqual([`./${PHONE_STORY}`]);
    expect(afterWeb).toBe(afterPhone);
  });

  it("a web graph serialized before the phone's graph does not reach the module map", () => {
    process.env[ENV_FLAG] = 'ios';
    const [afterWeb, afterPhone] = mapAfterEachGraph([
      graphFor('web', [WEB_STORY]),
      graphFor('ios', [PHONE_STORY]),
    ]);

    expect(afterWeb).toBeNull();
    expect(storiesIn(afterPhone)).toEqual([`./${PHONE_STORY}`]);
  });

  it('a graph of the platform being bundled writes the module map as before', () => {
    process.env[ENV_FLAG] = '1';
    const [before] = mapAfterEachGraph([graphFor(undefined, [PHONE_STORY])]);
    fs.rmSync(path.join(root, 'node_modules'), { recursive: true, force: true });
    process.env[ENV_FLAG] = 'android';
    const [now] = mapAfterEachGraph([graphFor('android', [PHONE_STORY])]);

    expect(now).not.toBeNull();
    expect(JSON.parse(now as string)).toEqual(JSON.parse(before as string));
  });

  it("a graph of the other phone, or of no platform, writes nothing while a phone's bundle is asked for", () => {
    process.env[ENV_FLAG] = 'android';

    expect(
      mapAfterEachGraph([graphFor('ios', [PHONE_STORY]), graphFor(undefined, [PHONE_STORY])])
    ).toEqual([null, null]);
  });

  it('a web graph writes nothing when no platform is named, as on Expo cloud', () => {
    process.env[ENV_FLAG] = '1';

    expect(mapAfterEachGraph([graphFor('web', [WEB_STORY])])).toEqual([null]);
  });
});
