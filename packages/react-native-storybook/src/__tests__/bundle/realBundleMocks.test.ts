// ---------------------------------------------------------------------------
// Mocks in a real bundle
// ---------------------------------------------------------------------------
//
// Builds fixture apps with REAL Metro. The first is an old-setup app, whose bundle entry stays the
// app's own: it calls a mocked package in its very first statement, builds a socket class at load,
// and imports the SDK only at its end, the way an app reaches the SDK from a late module. So a
// scene's mocks are on in time only when Metro runs the SDK's early-boot module (src/sceneBoot.ts)
// before the main module, and Metro runs one there only when the config's
// serializer.getModulesRunBeforeMainModule names it and it is in the graph.
//
// That fixture's copy of the SDK holds the real early-boot module and the real list of the bundle's
// scenes (src/bundledScenes.ts), transpiled, and small stand-ins for the rest.

import * as fs from 'fs';
import * as path from 'path';
import * as vm from 'vm';
import { transformSync } from 'esbuild';

import {
  SDK_FOLDER_IN_FIXTURE,
  createFixtureRoot,
  fixtureFileWriter,
  fixtureMetroConfig,
  sherloMetroConfig,
  writeSdkPackageJson,
  writeStandInPackage,
} from './fixtureMetroConfig';

const Metro = require('metro');
const applySherloTransforms = require('../../../metro/applySherloTransforms');

const PACKAGE_ROOT = path.resolve(__dirname, '../../..');
const SCENE_ID = 'chat--conversation';
const MOCKS_FOLDER = path.join('.cache', 'sherlo', 'mocks');

const roots: string[] = [];

afterAll(() => {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
});

async function bundle(config: any): Promise<string> {
  const { code } = await Metro.runBuild(config, {
    entry: 'index.js',
    platform: 'ios',
    dev: false,
    minify: false,
  });
  return code;
}

// The SDK source file at `relativePath` under src, as the built package holds it.
function transpiledSdkFile(relativePath: string): string {
  const source = fs.readFileSync(path.join(PACKAGE_ROOT, 'src', relativePath), 'utf8');
  return transformSync(source, { loader: 'ts', format: 'cjs', target: 'es2018' }).code;
}

function createOldSetupAppWithAScene(): string {
  const root = createFixtureRoot('sherlo-early-scene-');
  roots.push(root);
  const write = fixtureFileWriter(root);

  write(
    'index.js',
    "globalThis.firstCall = require('mocked-lib').greeting();\n" +
      "require('./src/chatSocket');\n" +
      "require('./src/late');\n"
  );
  write('src/chatSocket.js', 'globalThis.ChatSocket = class ChatSocket extends WebSocket {};\n');
  write('src/late.js', "require('@sherlo/react-native-storybook');\n");
  // In CommonJS, as the whole fixture is, so it needs no transform.
  write(
    'src/chat.scenes.js',
    "const { scenes, mock, mockRequest } = require('@sherlo/react-native-storybook');\n" +
      'exports.default = scenes({\n' +
      '  scenes: {\n' +
      '    Conversation: {\n' +
      '      given: [\n' +
      "        mockRequest('wss://chat.example/live', 'pending'),\n" +
      "        mock(() => import('mocked-lib'), { greeting: () => 'mocked' }),\n" +
      '      ],\n' +
      "      ready: 'chat',\n" +
      '    },\n' +
      '  },\n' +
      '});\n'
  );
  writeStandInPackage(
    write,
    'mocked-lib',
    '1.0.0',
    "exports.greeting = function () { return 'real'; };\n"
  );

  // Storybook's old setup.
  write(
    '.rnstorybook/main.js',
    "module.exports = { stories: ['../src/**/*.stories.js'], addons: [] };\n"
  );
  write(
    '.rnstorybook/index.js',
    "const { view } = require('./storybook.requires');\n" +
      'module.exports = view.getStorybookUI({});\n'
  );
  write(
    '.rnstorybook/storybook.requires.js',
    "import { start } from '@storybook/react-native';\n" +
      "const normalizedStories = [{ req: require.context('../src', true, /^\\.\\/(?:(?!\\.)(?=.)[^/]*?\\.stories\\.js)$/) }];\n" +
      'export const view = start({ annotations: [], storyEntries: normalizedStories });\n'
  );
  writeStandInPackage(
    write,
    '@storybook/react-native',
    '9.1.4',
    'exports.start = function () { return { getStorybookUI: function () { return null; } }; };\n'
  );
  writeStandInPackage(
    write,
    'react-native-safe-area-context',
    '5.0.0',
    'exports.initialWindowMetrics = null;\n'
  );

  writeSdkPackageJson(write);
  const sdk = (file: string, content: string) =>
    write(`${SDK_FOLDER_IN_FIXTURE}/dist/${file}`, content);
  for (const file of [
    'sceneBoot',
    'bundledScenes',
    'sceneBootSlot',
    'settleClock/index',
    'preconditions/index',
    // The launch's id and the bundle's scenes are read as the real module reads them.
    'captureLaunch',
  ]) {
    sdk(`${file}.js`, transpiledSdkFile(`${file}.ts`));
  }
  // The shared scenes code those files import, as one file.
  sdk(
    'builtIn/scenes.js',
    fs.readFileSync(path.join(PACKAGE_ROOT, 'metro/builtIn/scenes.js'), 'utf8')
  );
  // The SDK's entry imports the slot of the early-boot module, as the real one does.
  sdk(
    'index.js',
    'exports.scenes = function (file) { return file; };\n' +
      'exports.mock = function (load, definition, specifierAsWritten) {\n' +
      "  return { kind: 'module', definition: definition, specifierAsWritten: specifierAsWritten };\n" +
      '};\n' +
      "exports.mockRequest = function (url) { return { kind: 'network', url: url }; };\n" +
      "require('./sceneBootSlot');\n"
  );
  sdk(
    'SherloModule.js',
    'exports.__esModule = true;\n' +
      'exports.default = {\n' +
      '  getMode: function () { return globalThis.launch.mode; },\n' +
      '  getLastState: function () {\n' +
      "    return { requestId: 'r', nextSnapshot: { storyId: globalThis.launch.storyId } };\n" +
      '  },\n' +
      '};\n'
  );
  // The activation records what it was handed, and holds the socket class for a network rule.
  sdk(
    'storyMocks/index.js',
    'exports.activateSceneMocks = function (sceneId, parts) {\n' +
      '  globalThis.switchedOnScene = sceneId;\n' +
      '  globalThis.activeMocks = {};\n' +
      '  [].concat.apply([], parts.map(function (part) { return part.mocks || []; })).forEach(function (declared) {\n' +
      "    if (declared.kind === 'module') {\n" +
      '      globalThis.activeMocks[declared.specifierAsWritten] = declared.definition;\n' +
      '    }\n' +
      "    if (declared.kind === 'network') globalThis.WebSocket = globalThis.HeldSocket;\n" +
      '  });\n' +
      '};\n'
  );
  // createLazyMockable as the real one behaves: each read asks the active mocks first.
  sdk(
    'mockingEntry.js',
    'exports.createLazyMockable = function (key, load) {\n' +
      '  return new Proxy({}, { get: function (_, name) {\n' +
      '    var mocks = globalThis.activeMocks && globalThis.activeMocks[key];\n' +
      '    return mocks && name in mocks ? mocks[name] : load()[name];\n' +
      '  } });\n' +
      '};\n'
  );
  // The early-boot module's other imports: a launch on a scene uses none of them.
  const unused: Record<string, string[]> = {
    'storybook/storybookFacts': ['readStorybookFacts'],
    'storybook/index': ['readStorybookFacts'],
    'helpers/index': ['hideErrorOverlay', 'announceAppShowsWhatItTests', 'reportStorybookLoaded'],
    'loggedErrors/index': ['startKeepingLoggedErrors'],
    'captureTransport/index': ['startCaptureOfTheLaunch'],
    'connection/index': ['logTheLine'],
    'appMetadata/index': ['collectAppMetadata'],
    'runnerWalk/index': ['isDrivenByRunner', 'walkTheStoryForTheRunner'],
    storyOfTheApp: ['installTheWrapperThatWrapsWhenSherlosStorybookIsAbsent'],
    'coreLoading/index': ['getSealedCore'],
    'mocking/index': ['setDiscover'],
  };
  for (const [file, names] of Object.entries(unused)) {
    sdk(
      `${file}.js`,
      names.map((name) => `exports.${name} = function () { return null; };\n`).join('')
    );
  }
  return root;
}

/**
 * An app whose entry bundles its story file, which declares a mock of `mocked-lib` or none: the
 * only difference between the two, now that no option turns mocking on or off.
 */
function createAppWithAStory(declaresMock: boolean): string {
  const root = createFixtureRoot('sherlo-mock-bundle-');
  roots.push(root);
  const write = fixtureFileWriter(root);

  write('index.js', "require('./src/Widget.stories');\nrequire('mocked-lib').greeting();\n");
  write(
    'src/Widget.stories.js',
    declaresMock
      ? "const { mock } = require('@sherlo/react-native-storybook');\n" +
          "exports.Basic = { parameters: { sherlo: { mocks: [mock(() => import('mocked-lib'), { greeting: 'mocked' })] } } };\n"
      : 'exports.Basic = {};\n'
  );
  writeStandInPackage(
    write,
    'mocked-lib',
    '1.0.0',
    "exports.greeting = function () { return 'MOCKED_LIB_REAL_MODULE'; };\n"
  );
  writeSdkPackageJson(write);
  write(`${SDK_FOLDER_IN_FIXTURE}/dist/index.js`, 'exports.mock = function () {};\n');
  write(
    `${SDK_FOLDER_IN_FIXTURE}/dist/mockingEntry.js`,
    'exports.createLazyMockable = function (key, load) { return load(); };\n'
  );
  return root;
}

describe('mocks in a real bundle', () => {
  it('scene mocks and the held socket are in place before the first app module runs', async () => {
    const root = createOldSetupAppWithAScene();
    const { config } = await sherloMetroConfig(
      root,
      { env: { SHERLO_BUILD: 'app-and-storybook' }, commandLine: ['bundle', '--dev', 'false'] },
      { configPath: path.join(root, '.rnstorybook') }
    );
    class HeldSocket {}
    const appGlobal: Record<string, any> = {
      launch: { mode: 'testing', storyId: SCENE_ID },
      WebSocket: class RealSocket {},
      HeldSocket,
    };

    vm.runInNewContext(await bundle(config), appGlobal);

    expect(appGlobal.switchedOnScene).toBe(SCENE_ID);
    expect(appGlobal.firstCall).toBe('mocked');
    expect(Object.getPrototypeOf(appGlobal.ChatSocket)).toBe(HeldSocket);
  });

  it('a declared mock is bundled through a shim handed its import name, and no mock means no mocking code', async () => {
    const buildApp = async (declaresMock: boolean) => {
      const root = createAppWithAStory(declaresMock);
      // What withStorybook() applies under the hood.
      const code = await bundle(applySherloTransforms(await fixtureMetroConfig(root), {}));
      return { code, mocksFolder: path.join(root, 'node_modules', MOCKS_FOLDER) };
    };

    const declared = await buildApp(true);
    expect(declared.code).toContain('createLazyMockable("mocked-lib"');
    // The real module is still there: the shim requires it.
    expect(declared.code).toContain('MOCKED_LIB_REAL_MODULE');
    // The story's mock is handed the module its import names, as the story wrote it, and its file.
    expect(declared.code).toMatch(
      /greeting: 'mocked'\s*\},\s*"mocked-lib",\s*"\.\/src\/Widget\.stories\.js"\)/
    );
    expect(
      fs.readdirSync(declared.mocksFolder).filter((file) => file.startsWith('mock-'))
    ).toHaveLength(1);

    const none = await buildApp(false);
    expect(none.code).toContain('MOCKED_LIB_REAL_MODULE');
    expect(none.code).not.toContain('createLazyMockable');
    expect(none.code).not.toContain(MOCKS_FOLDER);
    expect(fs.existsSync(none.mocksFolder)).toBe(false);
  });
});
