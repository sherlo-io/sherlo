/**
 * What `withStorybook` does to an app's bundler config, from what a build carries to what reaches
 * Storybook.
 */
import * as fs from 'fs';
import * as http from 'http';
import { createRequire } from 'module';
import * as path from 'path';
// @ts-ignore - test-only helpers on the react-native stub
import { __getAlerts, __resetAlerts, NativeModules } from 'react-native';

import * as theSdk from '../../index';
import * as standIn from '../../offStandIn';
import { BUNDLER_LINE_PATH } from '../../constants';
import {
  keepStartedStorybook,
  readStorybookChannel,
  readStorybookFacts,
  readStorybooksCurrentStory,
  recordWhatStartWasHanded,
} from '../../storybook';
import {
  createFixtureRoot,
  fixtureFileWriter,
  SDK_FOLDER_IN_FIXTURE,
} from '../bundle/fixtureMetroConfig';
import { enterBundlingProcess } from '../bundlingProcess';
import { loadStartWrapper, storyFolder } from '../sherlosStartWrapper';

const withStorybook = require('../../../metro/withStorybook');
const applySherloTransforms = require('../../../metro/applySherloTransforms');
const ensureStorybookRequires = require('../../../metro/ensureStorybookRequires');
const { readSherloBuild, whatThisBuildCarries } = require('../../../metro/sherloBuild');
const {
  markMockSpecifiers,
  writeMockSpecifierTransformer,
} = require('../../../metro/mockSpecifierTransformer');
const { sherloCacheFolder } = require('../../../metro/projectPaths');

const PACKAGE_ROOT = path.resolve(__dirname, '../../..');
const pkgJson = JSON.parse(fs.readFileSync(path.join(PACKAGE_ROOT, 'package.json'), 'utf8'));

const SDK = '@sherlo/react-native-storybook';
const STORYBOOK = '@storybook/react-native';
const DEFAULT_SETUP_ENTRY =
  "import { registerRootComponent } from 'expo';\nregisterRootComponent(() => null);\n";
const STORIES_MAIN =
  "module.exports = { stories: ['../src/**/*.stories.?(ts|tsx|js|jsx)'], addons: [] };\n";

const projectRoots: string[] = [];
const wrapperGlobal = global as any;

beforeEach(() => {
  wrapperGlobal.__optionsSeenByStorybook = [];
});

afterEach(() => {
  delete wrapperGlobal.__optionsSeenByStorybook;
  for (const root of projectRoots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

/** A project in the temp folder holding `files`, by relative path. */
function createProject(files: Record<string, string> = {}): string {
  const root = createFixtureRoot('sherlo-with-storybook-');
  projectRoots.push(root);
  const write = fixtureFileWriter(root);
  for (const [relativePath, content] of Object.entries(files)) write(relativePath, content);
  return root;
}

/**
 * A stand-in for the project's own Storybook, whose bundler wrapper notes the options it is handed
 * under `wrapperName` and, when given one, puts its own transformer in place of the app's.
 */
function storybookPackage(
  wrapperName: 'newer' | 'older',
  replacingTransformer?: string
): Record<string, string> {
  const folder = `node_modules/${STORYBOOK}`;
  const file = wrapperName === 'newer' ? 'withStorybook' : 'metro/withStorybook';
  const replaced = replacingTransformer
    ? `Object.assign({}, config, { transformer: { babelTransformerPath: ${JSON.stringify(
        replacingTransformer
      )} } })`
    : 'config';
  return {
    [`${folder}/package.json`]: JSON.stringify({
      name: STORYBOOK,
      exports: { [`./${file}`]: `./${file}.js` },
    }),
    [`${folder}/${file}.js`]:
      'module.exports = function (config, options) {\n' +
      `  global.__optionsSeenByStorybook.push({ wrapper: '${wrapperName}', options: options });\n` +
      `  return ${replaced};\n` +
      '};\n',
  };
}

/** A project on the default Storybook setup, with its requires file already there. */
function createDefaultSetupProject(files: Record<string, string> = {}): string {
  return createProject({
    'index.js': 'module.exports = 1;\n',
    '.rnstorybook/main.js': STORIES_MAIN,
    '.rnstorybook/index.js': DEFAULT_SETUP_ENTRY,
    '.rnstorybook/storybook.requires.js': 'module.exports = {};\n',
    ...storybookPackage('newer'),
    ...files,
  });
}

/** Run `run` in a bundling process with `env` and `commandLine`, as the bundler's CLI starts it. */
function inBuild<T>(env: Record<string, string>, commandLine: string[], run: () => T): T {
  const leaveBundlingProcess = enterBundlingProcess(env, commandLine);
  try {
    return run();
  } finally {
    leaveBundlingProcess();
  }
}

/** The bundler config `withStorybook` makes of a bare config for `projectRoot`. */
function wrap(
  projectRoot: string,
  options: Record<string, unknown> = {},
  env: Record<string, string> = {},
  commandLine: string[] = ['start']
): any {
  return inBuild(env, commandLine, () => withStorybook({ projectRoot, resolver: {} }, options));
}

/** Where `config` resolves `moduleName`, imported by `from`, when the app's answer is `filePath`. */
function resolve(
  config: any,
  projectRoot: string,
  moduleName: string,
  { from = path.join(projectRoot, 'index.js'), filePath = '', platform = 'ios' } = {}
): any {
  return config.resolver.resolveRequest(
    {
      originModulePath: from,
      // With no answer given, the app resolves whatever name it is handed under node_modules.
      resolveRequest: (_context: unknown, name: string) => ({
        type: 'sourceFile',
        filePath: filePath || path.join(projectRoot, 'node_modules', name),
      }),
    },
    moduleName,
    platform
  );
}

/** The entry file of a project on the old Storybook setup, which exports and registers nothing. */
const OLD_SETUP_ENTRY = "export { view as default } from './storybook.requires';\n";

/**
 * Run `run` with the Storybook wrapper of the old setup stood in for: that setup takes it from the
 * SDK's own folder. The stand-in notes the options it is handed and returns the config as it is.
 */
function withOldSetupStorybook<T>(run: () => T): T {
  const requireFromSdk = createRequire(path.join(PACKAGE_ROOT, 'metro/withStorybook.js'));
  const olderWrapper = `${STORYBOOK}/metro/withStorybook`;
  requireFromSdk(olderWrapper);
  const cached = require.cache[requireFromSdk.resolve(olderWrapper)]!;
  const realWrapper = cached.exports;
  cached.exports = (config: unknown, options: unknown) => {
    wrapperGlobal.__optionsSeenByStorybook.push({ wrapper: 'old setup', options });
    return config;
  };
  try {
    return run();
  } finally {
    cached.exports = realWrapper;
  }
}

function generatedWrapperPath(projectRoot: string): string {
  return path.join(sherloCacheFolder(projectRoot), 'storybook-wrapper.js');
}

it('SHERLO_BUILD decides what a build carries, beats the older switches and stops on an unknown value', () => {
  const release = true;
  const debug = false;
  const off = { sherloBuild: 'off', storybookEnabled: false };
  const rows: [Record<string, string>, boolean, boolean | undefined, object][] = [
    // Unset: a release build is off, a debug build leaves Storybook to its own option.
    [{}, release, undefined, off],
    [{ SHERLO_BUILD: '' }, release, true, off],
    [{}, debug, undefined, { sherloBuild: 'app-and-storybook', storybookEnabled: undefined }],
    [{}, debug, false, { sherloBuild: 'app-and-storybook', storybookEnabled: false }],
    // A set value wins over the enabled option and STORYBOOK_ENABLED, in any build.
    [{ SHERLO_BUILD: 'off', STORYBOOK_ENABLED: 'true' }, debug, true, off],
    [
      { SHERLO_BUILD: 'storybook' },
      release,
      false,
      { sherloBuild: 'storybook', storybookEnabled: true },
    ],
    [
      { SHERLO_BUILD: 'app-and-storybook', STORYBOOK_ENABLED: 'false' },
      release,
      false,
      { sherloBuild: 'app-and-storybook', storybookEnabled: true },
    ],
    // Unset, STORYBOOK_ENABLED=true counts as storybook, over a release build and the option.
    [
      { STORYBOOK_ENABLED: 'true' },
      release,
      false,
      { sherloBuild: 'storybook', storybookEnabled: true },
    ],
  ];
  for (const [env, isRelease, enabled, carried] of rows) {
    expect(whatThisBuildCarries(env, isRelease, enabled), JSON.stringify(env)).toEqual(carried);
  }

  // A value is read as written: no case folding, no trimming.
  for (const value of ['on', 'OFF', ' off']) {
    expect(() => readSherloBuild({ SHERLO_BUILD: value })).toThrow(
      `Unknown SHERLO_BUILD value "${value}". Use storybook, app-and-storybook or off, or leave it unset.`
    );
  }

  const projectRoot = createDefaultSetupProject();
  expect(() => wrap(projectRoot, {}, { SHERLO_BUILD: 'on' })).toThrow(
    'Unknown SHERLO_BUILD value "on".'
  );
  expect(fs.existsSync(sherloCacheFolder(projectRoot))).toBe(false);
});

it('a release with Sherlo off gets the stand-in, no Storybook folder, no shim and no middleware', async () => {
  // A story that declares a mock, so the mock layer would write a shim if it ran.
  const projectRoot = createProject({
    '.rnstorybook/main.js': STORIES_MAIN,
    '.rnstorybook/index.js': "export { view as default } from './storybook.requires';\n",
    'src/Widget.stories.js':
      `import { mock } from '${SDK}';\n` +
      "export const Basic = { parameters: { sherlo: { mocks: [mock(() => import('mocked-lib'), {})] } } };\n",
    'node_modules/mocked-lib/package.json': JSON.stringify({ name: 'mocked-lib', main: 'i.js' }),
    'node_modules/mocked-lib/i.js': 'module.exports = {};\n',
  });
  const configDir = path.join(projectRoot, '.rnstorybook');
  const offBuilds: [string, Record<string, string>, string[]][] = [
    ['SHERLO_BUILD=off in a debug bundle', { SHERLO_BUILD: 'off' }, []],
    ['unset, NODE_ENV=production', { NODE_ENV: 'production' }, []],
    ['unset, --dev false', {}, ['bundle', '--dev', 'false']],
    ['unset, --dev=false', {}, ['bundle', '--dev=false']],
  ];

  for (const [name, env, commandLine] of offBuilds) {
    const config = wrap(projectRoot, { configPath: configDir }, env, commandLine);

    expect(resolve(config, projectRoot, SDK), name).toEqual({
      type: 'sourceFile',
      filePath: path.join(projectRoot, 'node_modules', SDK, 'dist/offStandIn.js'),
    });
    // Every other import still reaches the project's own resolver.
    expect(resolve(config, projectRoot, 'mocked-lib').filePath, name).toBe(
      path.join(projectRoot, 'node_modules/mocked-lib')
    );
    expect(resolve(config, projectRoot, STORYBOOK), name).toEqual({ type: 'empty' });
    expect(
      resolve(config, projectRoot, './.rnstorybook', {
        filePath: path.join(configDir, 'index.js'),
      }),
      name
    ).toEqual({ type: 'empty' });
    expect(config.server, name).toBeUndefined();
    expect(config.serializer, name).toBeUndefined();
    expect(config.transformer, name).toBeUndefined();
    expect(fs.existsSync(sherloCacheFolder(projectRoot)), name).toBe(false);
  }

  // The same project with Sherlo in it gets a shim and a middleware, or the rows above prove nothing.
  const withSherlo = wrap(
    projectRoot,
    { configPath: configDir },
    { SHERLO_BUILD: 'app-and-storybook' }
  );
  expect(typeof withSherlo.server.enhanceMiddleware).toBe('function');
  expect(fs.readdirSync(path.join(sherloCacheFolder(projectRoot), 'mocks'))).toHaveLength(1);

  // A web bundle gets the stand-in for the SDK too, and Storybook itself.
  expect(resolve(withSherlo, projectRoot, SDK, { platform: 'web' }).filePath).toContain(
    'offStandIn'
  );
  expect(
    resolve(withSherlo, projectRoot, STORYBOOK, { filePath: STORYBOOK, platform: 'web' }).filePath
  ).toBe(STORYBOOK);

  // The stand-in itself: every name the SDK exports, and nothing happens.
  expect(Object.keys(standIn).sort()).toEqual(Object.keys(theSdk).sort());
  expect(standIn.isStorybookMode).toBe(false);
  expect(standIn.isRunningVisualTests).toBe(false);

  __resetAlerts();
  const openOnTheNativeModule = vi.spyOn(NativeModules.SherloModule, 'openStorybook');
  standIn.openStorybook();
  expect(__getAlerts()).toEqual([
    [
      'Storybook is not in this build',
      'This build was made without Storybook. To include it in a release build, set SHERLO_BUILD to app-and-storybook.',
    ],
  ]);
  expect(openOnTheNativeModule).not.toHaveBeenCalled();
  openOnTheNativeModule.mockRestore();

  const importModule = vi.fn(() => Promise.resolve({ whoAmI: () => 'real' }));
  const moduleMock = standIn.mock(importModule, { whoAmI: () => 'mocked' });
  expect(moduleMock.kind).toBe('module');
  expect(moduleMock.moduleKey).toBe('');
  expect(importModule).not.toHaveBeenCalled();
  expect(standIn.mockRequest({ url: 'https://example.com' }, { body: [] }).kind).toBe('request');
  expect(standIn.mockRequest.passthrough().kind).toBe('request');
  expect(standIn.mockClock('2020-01-02T03:04:05.000Z').kind).toBe('clock');
});

it('enabled false installs only the disabled flag, and a debug bundle keeps the SDK and Storybook', () => {
  // The option is the old setup's: Storybook's default setup is always turned on.
  const projectRoot = createDefaultSetupProject({ '.rnstorybook/index.js': OLD_SETUP_ENTRY });
  const wrapOldSetup = (appConfig: object, options: object) =>
    withOldSetupStorybook(() => inBuild({}, ['start'], () => withStorybook(appConfig, options)));
  const appSerializer = () => 'APP_BYTES';
  const appConfig = {
    projectRoot,
    resolver: {},
    serializer: { customSerializer: appSerializer },
  };

  const config = wrapOldSetup(appConfig, { enabled: false });

  const polyfills: string[] = config.serializer.getPolyfills({});
  // The flag instead of the SDK's polyfill; a debug bundle still gets its code stamp.
  expect(polyfills.map((file) => path.basename(file))).toEqual([
    'storybook-disabled-flag.js',
    'code-stamp.js',
  ]);
  const flag = fs.readFileSync(polyfills[0], 'utf8');
  expect(flag).toContain('__sherloWithStorybookApplied');
  expect(flag).toContain('__sherloStorybookDisabledFlag');
  expect(config.serializer.customSerializer).toBe(appSerializer);
  expect(
    wrapOldSetup({ projectRoot, resolver: {} }, { enabled: false }).serializer.customSerializer
  ).toBeUndefined();

  const unset = wrapOldSetup({ projectRoot, resolver: {} }, {});
  for (const [name, debugConfig] of [
    ['enabled false', config],
    ['unset', unset],
  ] as const) {
    expect(resolve(debugConfig, projectRoot, SDK).filePath, name).toBe(
      path.join(projectRoot, 'node_modules', SDK)
    );
    expect(resolve(debugConfig, projectRoot, STORYBOOK).filePath, name).toBe(
      generatedWrapperPath(projectRoot)
    );
  }
  // The still-real watcher is installed once, right before the SDK's polyfill, which uses it.
  const unsetPolyfills: string[] = unset.serializer
    .getPolyfills({})
    .map((file: string) => path.basename(file));
  expect(unsetPolyfills.filter((file) => ['watcher.js', 'polyfill.js'].includes(file))).toEqual([
    'watcher.js',
    'polyfill.js',
  ]);
  expect(unsetPolyfills.indexOf('polyfill.js')).toBe(unsetPolyfills.indexOf('watcher.js') + 1);
});

it("the app's own bundler settings survive, as object, function or promise, in either plugin order", async () => {
  const forms: [string, (config: object) => unknown][] = [
    ['an object', (config) => config],
    ['an async function', (config) => async () => config],
    ['a plain function', (config) => () => config],
    ['a promise', (config) => Promise.resolve(config)],
  ];
  const otherPlugin = (config: any) => ({
    ...config,
    resolver: { ...config.resolver, otherPluginSetting: true },
    serializer: { ...config.serializer, otherPluginSetting: true },
  });

  for (const [form, lazily] of forms) {
    for (const order of ['Sherlo wraps last', 'Sherlo wraps first']) {
      const name = `${form}, ${order}`;
      const projectRoot = createDefaultSetupProject({
        'svg-transformer.js':
          "module.exports = { transform: function (args) { return { by: 'svg', src: args.src }; } };\n",
        'other-transformer.js':
          "module.exports = { transform: function () { return { by: 'other' }; } };\n",
      });
      // The project's Storybook wrapper puts its own transformer in place of the app's.
      const write = fixtureFileWriter(projectRoot);
      for (const [file, source] of Object.entries(
        storybookPackage('newer', path.join(projectRoot, 'other-transformer.js'))
      )) {
        write(file, source);
      }
      const chain: string[] = [];
      const appConfig = {
        projectRoot,
        resolver: {
          resolveRequest: (_context: unknown, moduleName: string) => ({
            type: 'sourceFile',
            filePath: '/the/project/' + moduleName,
          }),
        },
        transformer: { babelTransformerPath: path.join(projectRoot, 'svg-transformer.js') },
        serializer: {
          getPolyfills: () => ['/the/project/base.js'],
          customSerializer: () => 'APP_BYTES',
        },
        server: {
          enhanceMiddleware: (metroMiddleware: any) => (request: any, response: any, next: any) => {
            chain.push('the app');
            return metroMiddleware(request, response, next);
          },
        },
      };

      const sherloLast = order === 'Sherlo wraps last';
      const leaveBundlingProcess = enterBundlingProcess({}, ['start']);
      let config: any;
      try {
        const wrapped = withStorybook(
          lazily(sherloLast ? otherPlugin(appConfig) : appConfig) as object,
          {}
        );
        config = typeof wrapped === 'function' ? await wrapped() : await wrapped;
      } finally {
        leaveBundlingProcess();
      }
      if (!sherloLast) config = otherPlugin(config);

      expect(config.resolver.otherPluginSetting, name).toBe(true);
      expect(config.serializer.otherPluginSetting, name).toBe(true);
      expect(resolve(config, projectRoot, 'some-lib').filePath, name).toBe('/the/project/some-lib');
      const icon = '<svg xmlns="http://www.w3.org/2000/svg"></svg>';
      expect(
        require(config.transformer.babelTransformerPath).transform({
          filename: 'src/icon.svg',
          src: icon,
          options: {},
        }),
        name
      ).toEqual({ by: 'svg', src: icon });
      expect(config.transformer.unstable_allowRequireContext, name).toBe(true);
      const polyfills: string[] = config.serializer.getPolyfills({});
      expect(polyfills, name).toContain('/the/project/base.js');
      expect(polyfills, name).toContain(path.join(PACKAGE_ROOT, 'metro/polyfill.js'));
      expect(
        config.serializer.customSerializer(
          'index.js',
          [],
          { dependencies: new Map() },
          { projectRoot, createModuleId: () => 0 }
        ),
        name
      ).toBe('APP_BYTES');
      const middleware = config.server.enhanceMiddleware((request: any) =>
        chain.push(`the bundler: ${request.url}`)
      );
      middleware({ url: '/index.bundle', method: 'GET' }, {}, () => {});
      expect(chain, name).toEqual(['the app', 'the bundler: /index.bundle']);
    }
  }
});

/**
 * A project inside this package, so the line finds Metro and its `ws` from the project's own folder,
 * as it does in a project. A checkout whose install nests nothing in the package lacks the folder
 * it stands in.
 */
function createProjectWithMetro(): string {
  const lineFolders = path.join(PACKAGE_ROOT, 'node_modules');
  fs.mkdirSync(lineFolders, { recursive: true });
  const projectRoot = fs.mkdtempSync(path.join(lineFolders, '.sherlo-line-'));
  projectRoots.push(projectRoot);
  fixtureFileWriter(projectRoot)('index.js', 'module.exports = 1;\n');
  return projectRoot;
}

/** The bundler of `config`: its own upgrade listener stands before any request, as Metro's does. */
async function startTheBundler(config: any) {
  const askedTheBundler: string[] = [];
  const upgradesTheBundlerTook: string[] = [];
  const bundlerServer = http.createServer(
    config.server.enhanceMiddleware((request: any, response: any) => {
      askedTheBundler.push(request.url);
      response.end('the bundle');
    })
  );
  bundlerServer.on('upgrade', (request: any, socket: any) => {
    upgradesTheBundlerTook.push(request.url);
    socket.destroy();
  });
  await new Promise<void>((done) => bundlerServer.listen(0, '127.0.0.1', done));
  return {
    askedTheBundler,
    upgradesTheBundlerTook,
    origin: `127.0.0.1:${(bundlerServer.address() as any).port}`,
    close() {
      // Node's server has closeAllConnections; the Node types this package sees do not list it.
      (
        bundlerServer as typeof bundlerServer & { closeAllConnections(): void }
      ).closeAllConnections();
      bundlerServer.close();
    },
  };
}

it('a project with no Storybook says at once that it has no story, and its app is not restarted', async () => {
  const ws = require('ws');
  const bundler = await startTheBundler(wrap(createProjectWithMetro()));
  try {
    await fetch(`http://${bundler.origin}${BUNDLER_LINE_PATH}`);
    const socket = new ws(`ws://${bundler.origin}${BUNDLER_LINE_PATH}`);
    await new Promise((done) => socket.once('open', done));
    const heard: unknown[] = [];
    const bothAnswers = new Promise<void>((done) =>
      socket.on('message', (data: unknown) => {
        heard.push(JSON.parse(String(data)));
        if (heard.length === 2) done();
      })
    );
    const versions = { protocolVersion: 1, nativeVersion: '3.0.0', jsVersion: null };
    // The app and the one who asks share the socket, so the line hears them in this order.
    for (const message of [
      { action: 'hello', ...versions },
      { action: 'waitForStory', stories: null, atTheStoryBrowser: false },
      { action: 'listStories', askId: '1' },
      { action: 'openStory', askId: '2', storyId: 'chat--empty', wait: true },
    ]) {
      socket.send(JSON.stringify(message));
    }
    await bothAnswers;
    expect(heard).toEqual([
      { action: 'reply', askId: '1', reply: { kind: 'listed', stories: [] } },
      { action: 'reply', askId: '2', reply: { kind: 'no-such-story', known: [] } },
    ]);
    socket.terminate();
  } finally {
    bundler.close();
  }
});

it("Sherlo's middleware takes only its address and upgrade and passes everything else on", async () => {
  const ws = require('ws');
  const projectRoot = createProjectWithMetro();
  const config = applySherloTransforms({ projectRoot, resolver: {} }, { enabled: true });
  const bundler = await startTheBundler(config);
  const { askedTheBundler, origin, upgradesTheBundlerTook } = bundler;

  try {
    const plainAnswer = await fetch(`http://${origin}${BUNDLER_LINE_PATH}`);
    expect(await plainAnswer.json()).toEqual({ protocolVersion: 1 });
    expect(askedTheBundler).toEqual([]);

    const driver = new ws(`ws://${origin}${BUNDLER_LINE_PATH}`);
    await new Promise((done) => driver.once('open', done));
    const reply = new Promise((done) =>
      driver.once('message', (data: unknown) => done(JSON.parse(String(data))))
    );
    driver.send(JSON.stringify({ action: 'whatIsOnScreen', askId: '1' }));
    expect(await reply).toEqual({ action: 'reply', askId: '1', reply: { kind: 'no-app' } });
    driver.terminate();

    const hotReload = new ws(`ws://${origin}/hot`);
    await new Promise((done) => hotReload.once('close', done).once('error', done));
    expect(upgradesTheBundlerTook).toEqual(['/hot']);

    // Every other request is the bundler's, the three addresses the line replaced among them.
    const others = ['/index.bundle', '/sherlo/letterbox', '/sherlo/capture', '/sherlo/capture-log'];
    for (const other of others) {
      expect(await (await fetch(`http://${origin}${other}`)).text(), other).toBe('the bundle');
    }
    expect(askedTheBundler).toEqual(others);
  } finally {
    bundler.close();
  }
});

it("the Storybook wrapper keeps the app's options and stories, and Sherlo's annotation stays last", () => {
  const optionsSeen: { wrapper: string; options: any }[] = wrapperGlobal.__optionsSeenByStorybook;
  const appOptions = { liteMode: true, websockets: { port: 7007 } };
  const projectRoot = createDefaultSetupProject();

  // The app's own options reach Storybook's wrapper in the default setup and with Sherlo off.
  for (const sherloBuild of ['app-and-storybook', 'off']) {
    optionsSeen.length = 0;
    wrap(projectRoot, appOptions, { SHERLO_BUILD: sherloBuild });
    expect(optionsSeen, sherloBuild).toHaveLength(1);
    expect(optionsSeen[0].options, sherloBuild).toMatchObject(appOptions);
  }

  // Storybook 9.0 has only its older wrapper.
  const olderProject = createDefaultSetupProject();
  fs.rmSync(path.join(olderProject, 'node_modules', STORYBOOK), { recursive: true });
  for (const [file, source] of Object.entries(storybookPackage('older'))) {
    fixtureFileWriter(olderProject)(file, source);
  }
  optionsSeen.length = 0;
  wrap(olderProject, appOptions);
  expect(optionsSeen.map((seen) => seen.wrapper)).toEqual(['older']);
  expect(optionsSeen[0].options).toMatchObject(appOptions);

  fs.writeFileSync(path.join(projectRoot, '.rnstorybook/index.js'), OLD_SETUP_ENTRY);
  optionsSeen.length = 0;
  withOldSetupStorybook(() => wrap(projectRoot, appOptions));
  expect(optionsSeen).toHaveLength(1);
  expect(optionsSeen[0].options).toMatchObject(appOptions);

  // The Storybook package resolves to the generated wrapper, which itself reaches the real one.
  const swapProject = createDefaultSetupProject({
    [`node_modules/${STORYBOOK}/package.json`]: JSON.stringify({
      name: STORYBOOK,
      version: '9.1.4',
      exports: { './withStorybook': './withStorybook.js', '.': './index.js' },
    }),
    [`node_modules/${STORYBOOK}/index.js`]: '',
  });
  const config = wrap(swapProject);
  const wrapperPath = generatedWrapperPath(swapProject);
  expect(resolve(config, swapProject, STORYBOOK)).toEqual({
    type: 'sourceFile',
    filePath: wrapperPath,
  });
  expect(
    resolve(config, swapProject, STORYBOOK, { from: wrapperPath, filePath: '/the/real' }).filePath
  ).toBe('/the/real');

  const source = fs.readFileSync(wrapperPath, 'utf8');
  // Everything the wrapper, and the rest of Sherlo, reaches into the SDK for is exported by it.
  for (const subpath of [
    ...[...source.matchAll(/require\('@sherlo\/react-native-storybook\/(dist[^']+)'\)/g)].map(
      (match) => match[1]
    ),
    'dist/SherloModule.js',
    'dist/openStoryChannel.js',
    'dist/captureLaunch.js',
    'dist/storyOfTheApp.js',
  ]) {
    expect(pkgJson.exports[`./${subpath}`], subpath).toBe(`./${subpath}`);
  }

  const view = { _channel: { on: () => {}, off: () => {}, emit: () => {} } } as any;
  view.getStorybookUI = () => () => null;
  let startedWith: any;
  let updatedWith: unknown[] = [];
  const realStorybook = {
    addons: { some: 'addon' },
    start: (handed: unknown) => {
      startedWith = handed;
      return view;
    },
    updateView: (...handed: unknown[]) => {
      updatedWith = handed;
    },
    // As much of Storybook's prepareStories as indexes the story files it is handed.
    prepareStories: ({ storyEntries }: { storyEntries: ReturnType<typeof storyFolder>[] }) => {
      const entries: Record<string, unknown> = {};
      for (const { directory, req } of storyEntries) {
        for (const filename of req.keys()) {
          const { default: meta, ...stories } = req(filename) as any;
          for (const name of Object.keys(stories)) {
            const id = `${meta.title.toLowerCase()}--${name.toLowerCase()}`;
            entries[id] = { id, importPath: `${directory}/${filename.substring(2)}` };
          }
        }
      }
      return { index: { entries } };
    },
  };
  const sherlosAnnotation = { decorators: [], loaders: [] };
  const openedThroughSherlo: unknown[][] = [];
  const addToDevMenu = vi.fn();
  const wrapper = loadStartWrapper(source, {
    [STORYBOOK]: realStorybook,
    [`${SDK}/dist/getStorybook/index.js`]: {
      default: (...handed: unknown[]) => {
        openedThroughSherlo.push(handed);
        return () => null;
      },
      sherloAnnotation: sherlosAnnotation,
      recordWhatStartWasHanded,
      keepStartedStorybook,
    },
    [`${SDK}/dist/addStorybookToDevMenu.js`]: { default: addToDevMenu },
  });
  expect(wrapper.exports.addons).toBe(realStorybook.addons);

  const buttonFile = { default: { title: 'Button' }, Primary: {} };
  const storyEntries = [storyFolder('./src', { './Button.stories.tsx': buttonFile })];
  const projectsPreview = { default: { parameters: {} } };
  const addonsPreview = { decorators: [] };
  expect(
    wrapper.exports.start({ storyEntries, annotations: [projectsPreview, addonsPreview] })
  ).toBe(view);
  expect(addToDevMenu).toHaveBeenCalled();
  expect(startedWith.storyEntries).toBe(storyEntries);
  expect(startedWith.annotations).toEqual([projectsPreview, addonsPreview, sherlosAnnotation]);
  expect(startedWith.annotations[0]).toBe(projectsPreview);

  const params = { theme: 'dark' };
  view.getStorybookUI(params);
  view.getStorybookUI();
  expect(openedThroughSherlo).toEqual([
    [view, params],
    [view, {}],
  ]);

  expect(readStorybookFacts()).toEqual({
    storyIndex: realStorybook.prepareStories({ storyEntries }).index.entries,
    storyFiles: { './src/Button.stories.tsx': buttonFile },
    previewAnnotations: [projectsPreview.default, addonsPreview],
  });
  expect(readStorybookChannel().value).toBe(view._channel);
  expect(readStorybooksCurrentStory({}).error).toContain(`${STORYBOOK} 9.1.4`);

  // A hot update hands updateView everything afresh.
  const cardFile = { default: { title: 'Card' }, Tall: {} };
  const updatedEntries = [
    storyFolder('./src', { './Button.stories.tsx': buttonFile, './Card.stories.tsx': cardFile }),
  ];
  const options = { playFn: false };
  wrapper.exports.updateView(view, [projectsPreview], updatedEntries, options);
  expect(updatedWith).toEqual([
    view,
    [projectsPreview, sherlosAnnotation],
    updatedEntries,
    options,
  ]);
  expect(readStorybookFacts()?.storyIndex['card--tall']).toBeDefined();

  // A Storybook with no opening function, as a disabled one, gets a screen that shows nothing.
  const stub = loadStartWrapper(source, { [STORYBOOK]: {} }).exports.start({});
  expect(stub.getStorybookUI({})()).toBeNull();
});

it('missing story requires are generated, an existing file is untouched and a generator failure does not stop the build', () => {
  type Generated = { configPath: string; useJs: boolean; docTools: boolean };
  const calls: Generated[] = [];
  const generate = (handed: Generated) => {
    calls.push(handed);
    fs.writeFileSync(
      path.join(handed.configPath, `storybook.requires.${handed.useJs ? 'js' : 'ts'}`),
      '// generated'
    );
  };
  const rows: {
    name: string;
    files: Record<string, string>;
    options?: Record<string, unknown>;
    generatedIn: string | null;
  }[] = [
    { name: 'default folder', files: { '.rnstorybook/main.js': '' }, generatedIn: '.rnstorybook' },
    { name: '.storybook', files: { '.storybook/main.js': '' }, generatedIn: '.storybook' },
    {
      name: 'named folder, JavaScript and no doc tools',
      files: { 'config/storybook/main.js': '' },
      options: { configPath: './config/storybook', useJs: true, docTools: false },
      generatedIn: 'config/storybook',
    },
    {
      name: 'a .ts file is there',
      files: { '.rnstorybook/storybook.requires.ts': '// committed' },
      generatedIn: null,
    },
    {
      name: 'a .js file is there',
      files: { '.rnstorybook/storybook.requires.js': '// committed' },
      generatedIn: null,
    },
    {
      name: 'Storybook off',
      files: { '.rnstorybook/main.js': '' },
      options: { enabled: false },
      generatedIn: null,
    },
    { name: 'no config folder', files: {}, generatedIn: null },
  ];
  for (const { name, files, options, generatedIn } of rows) {
    const projectRoot = createProject(files);
    calls.length = 0;

    expect(ensureStorybookRequires(projectRoot, options, generate), name).toBe(
      generatedIn !== null
    );

    expect(calls, name).toEqual(
      generatedIn === null
        ? []
        : [
            {
              configPath: path.join(projectRoot, generatedIn),
              useJs: options?.useJs ?? false,
              docTools: options?.docTools ?? true,
            },
          ]
    );
    for (const [file, content] of Object.entries(files)) {
      expect(fs.readFileSync(path.join(projectRoot, file), 'utf8'), name).toBe(content);
    }
  }

  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  expect(
    ensureStorybookRequires(createProject({ '.rnstorybook/main.js': '' }), {}, () => {
      throw new Error('generator blew up');
    })
  ).toBe(false);
  expect(warn).toHaveBeenCalled();
  warn.mockRestore();

  // Through the wrapper, Storybook's own generator has written the file once the config is back.
  const projectRoot = createDefaultSetupProject();
  const requiresFile = path.join(projectRoot, '.rnstorybook/storybook.requires.ts');
  fs.rmSync(path.join(projectRoot, '.rnstorybook/storybook.requires.js'));
  wrap(projectRoot, {}, { SHERLO_BUILD: 'off' });
  expect(fs.existsSync(requiresFile)).toBe(false);
  wrap(projectRoot);
  expect(fs.existsSync(requiresFile)).toBe(true);
});

it('story-file mocks are handed their module name and their file, and other files stay unchanged', () => {
  const story =
    `import { mock } from '${SDK}';\n` +
    "export const Receipts = { parameters: { sherlo: { mocks: [mock(() => import('components/receipts'), { count: () => 5 })] } } };\n";
  const markedStory = story.replace(
    '5 })]',
    '5 }, "components/receipts", "./src/Inbox.stories.tsx")]'
  );
  expect(markMockSpecifiers('src/Inbox.stories.tsx', story)).toBe(markedStory);

  const preview =
    "const a = mock(() => import('../store/inbox.state'), { unread: 1 } as Partial<State>);\n" +
    "const b = Sherlo.mock(function () { return import('./push'); }, (real) => real);\n";
  expect(markMockSpecifiers('.rnstorybook/preview.tsx', preview)).toBe(
    'const a = mock(() => import(\'../store/inbox.state\'), { unread: 1 } as Partial<State>, "../store/inbox.state", "./.rnstorybook/preview.tsx");\n' +
      'const b = Sherlo.mock(function () { return import(\'./push\'); }, (real) => real, "./push", "./.rnstorybook/preview.tsx");\n'
  );

  const inParentheses = "mock(() => import('./a'), (({ a: 1 }) ),\n);\n";
  expect(markMockSpecifiers('src/A.stories.ts', inParentheses)).toBe(
    'mock(() => import(\'./a\'), (({ a: 1 }) ), "./a", "./src/A.stories.ts",\n);\n'
  );

  const unchanged: [string, string][] = [
    ['src/mocks.ts', "export const declared = mock(() => import('./x'), { a: 1 });\n"],
    ['src/A.stories.ts', 'mock(() => import(name), { a: 1 });\n'],
    ['src/A.stories.ts', "mock(() => Promise.all([import('./a'), import('./b')]), { a: 1 });\n"],
    ['src/A.stories.ts', "mock(() => import('./a'), { a: 1 }, 'already');\n"],
    ['src/A.stories.ts', "notMock(() => import('./a'), { a: 1 });\n"],
    ['src/A.stories.ts', "mock(() => import('./a'), { a: \n"],
  ];
  for (const [filename, source] of unchanged) {
    expect(markMockSpecifiers(filename, source), source).toBe(source);
  }

  // In front of the project's own transformer, which still gets every file.
  const projectRoot = createProject({
    'transformer.js':
      'module.exports = {\n' +
      '  transform: function (args) { return { handed: args }; },\n' +
      "  getCacheKey: function () { return 'project-key'; },\n" +
      '};\n',
  });
  const projectTransformer = path.join(projectRoot, 'transformer.js');
  const transformerPath = writeMockSpecifierTransformer({
    projectRoot,
    transformer: { babelTransformerPath: projectTransformer },
  });
  const transformer = require(transformerPath);
  const handed = (filename: string, src: string) =>
    transformer.transform({ filename, src, options: {} }).handed.src;

  expect(handed('src/Inbox.stories.tsx', story)).toBe(markedStory);
  const appFile = "const x = mock(() => import('./x'), {});\n";
  expect(handed('src/x.ts', appFile)).toBe(appFile);
  // A file of React Native that reaches native code is marked for the recorder of a test run.
  const road = 'node_modules/react-native/Libraries/BatchedBridge/NativeModules.js';
  expect(handed(road, 'module.exports = {};')).toContain('global.__sherloNativeRoad(');

  // The cache key is the project's, joined by Sherlo's, so either changing transforms anew.
  expect(transformer.getCacheKey()).toMatch(/^project-key:sherlo-mock-specifiers:[0-9a-f]{64}$/);
  // A config wrapped twice keeps the one transformer, never one handing files to itself.
  expect(
    writeMockSpecifierTransformer({
      projectRoot,
      transformer: { babelTransformerPath: transformerPath },
    })
  ).toBe(transformerPath);
  expect(fs.readFileSync(transformerPath, 'utf8')).toContain(JSON.stringify(projectTransformer));
});

it('with scenes off the scene slot is empty, and with no Storybook the bundle takes the scenes-only road', () => {
  const sdkFiles = {
    'index.js': 'module.exports = 1;\n',
    'package.json': '{"name":"app"}\n',
    [`${SDK_FOLDER_IN_FIXTURE}/package.json`]: `{"name":"${SDK}"}`,
    [`${SDK_FOLDER_IN_FIXTURE}/dist/sceneBoot.js`]: '',
    [`${SDK_FOLDER_IN_FIXTURE}/dist/sceneBootSlot.js`]: '',
    [`${SDK_FOLDER_IN_FIXTURE}/dist/bundledScenes.js`]: '',
  };
  const sceneFile = {
    'src/Chat.scenes.tsx':
      `import { scenes } from '${SDK}/scenes';\n` +
      "export default scenes({ scenes: { Conversation: { ready: 'chat' } } });\n",
  };
  const slotResolution = (config: any, projectRoot: string) => {
    const sdk = path.join(projectRoot, SDK_FOLDER_IN_FIXTURE);
    return resolve(config, projectRoot, './sceneBootSlot', {
      from: path.join(sdk, 'dist/index.js'),
      filePath: path.join(sdk, 'dist/sceneBootSlot.js'),
    }).filePath;
  };

  const withScenes = createProject({ ...sdkFiles, ...sceneFile });
  expect(slotResolution(wrap(withScenes), withScenes)).toBe(
    path.join(withScenes, SDK_FOLDER_IN_FIXTURE, 'dist/sceneBoot.js')
  );

  // A Storybook config folder and no scene file: Storybook's road, with no scene code.
  const storybookOnly = createProject({ ...sdkFiles, '.rnstorybook/main.js': STORIES_MAIN });
  const storybookConfig = wrap(
    storybookOnly,
    { configPath: path.join(storybookOnly, '.rnstorybook') },
    { SHERLO_BUILD: 'app-and-storybook' }
  );
  expect(slotResolution(storybookConfig, storybookOnly)).toBe(
    path.join(storybookOnly, SDK_FOLDER_IN_FIXTURE, 'dist/sceneBootSlot.js')
  );
  expect(storybookConfig.serializer.getModulesRunBeforeMainModule).toBeUndefined();
  expect(fs.existsSync(path.join(sherloCacheFolder(storybookOnly), 'bundled-scenes.js'))).toBe(
    false
  );

  const scenesOnlyRoads: [string, Record<string, string>][] = [
    ['scene files and no Storybook', { ...sdkFiles, ...sceneFile }],
    ['no Storybook and no scene file yet', sdkFiles],
    [
      'Storybook installed, as npm lays it for a peer, and no config folder',
      { ...sdkFiles, [`node_modules/${STORYBOOK}/package.json`]: `{"name":"${STORYBOOK}"}` },
    ],
  ];
  for (const [name, files] of scenesOnlyRoads) {
    const root = createProject(files);
    // Storybook's switch means nothing here, so the scenes stay.
    const config = wrap(root, { enabled: false });

    expect(typeof config.resolver.resolveRequest, name).toBe('function');
    const polyfills: string[] = config.serializer.getPolyfills({});
    expect(
      polyfills.map((file) => path.basename(file)),
      name
    ).toContain('polyfill.js');
    // No Storybook setup file is written, and the launch entry has only the app's side.
    expect(fs.existsSync(path.join(root, '.rnstorybook')), name).toBe(false);
    const launchEntry = path.join(sherloCacheFolder(root), 'launch-entry.js');
    expect(fs.readFileSync(launchEntry, 'utf8'), name).not.toContain(
      'sherlo-launch-entry:storybook'
    );
    const answered: { status?: number; body?: string } = {};
    const passedOn = vi.fn();
    config.server.enhanceMiddleware(passedOn, {})(
      { url: `${BUNDLER_LINE_PATH}?platform=android`, socket: {} },
      {
        writeHead: (status: number) => (answered.status = status),
        end: (body: string) => (answered.body = body),
      },
      () => {}
    );
    expect(passedOn, name).not.toHaveBeenCalled();
    expect(answered.status, name).toBe(200);
    expect(JSON.parse(answered.body!), name).toEqual({ protocolVersion: expect.any(Number) });
  }
});

it('the short and the metro import load the same withStorybook', () => {
  expect(pkgJson.exports['./withStorybook']).toEqual(pkgJson.exports['./metro/withStorybook']);
});

it('offers no entry for a file that is loaded by its path', () => {
  const exports = pkgJson.exports as Record<string, unknown>;
  expect(exports['./metro/detectStorybookSetup']).toBeUndefined();
  expect(exports['./metro/polyfill']).toBeUndefined();
  expect(exports['./metro/sherloLine']).toBeUndefined();
});
