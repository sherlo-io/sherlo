'use strict';

// What the bundler does with the mocks a project declares, on a real project on disk, resolved by
// the real Metro resolver.

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vm from 'vm';

import * as mockingEntry from '../../src/mockingEntry';

const applySherloTransforms = require('../applySherloTransforms');
const { resolve: resolveAsMetro } = require('metro-resolver');

const MOCKING_SPECIFIER = '@sherlo/react-native-storybook/mocking';

const projects = [];
let printed = [];
let warned = [];

beforeEach(() => {
  printed = [];
  warned = [];
  vi.spyOn(console, 'log').mockImplementation((line) => printed.push(String(line)));
  vi.spyOn(console, 'warn').mockImplementation((line) => warned.push(String(line)));
});

afterEach(() => {
  vi.restoreAllMocks();
  projects.splice(0).forEach((root) => fs.rmSync(root, { recursive: true, force: true }));
});

function writeFile(root, relativePath, content) {
  const file = path.join(root, relativePath);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, 'utf8');
  return file;
}

function mkProject(files = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-bundling-')));
  projects.push(root);
  // The project's Metro brings metro-resolver; a temporary project gets the repository's own copy.
  const installed = path.dirname(require.resolve('metro-resolver/package.json'));
  fs.mkdirSync(path.join(root, 'node_modules'), { recursive: true });
  fs.symlinkSync(installed, path.join(root, 'node_modules', 'metro-resolver'), 'dir');
  Object.keys(files).forEach((file) => writeFile(root, file, files[file]));
  return root;
}

function installPackage(folder, name, packageJson = {}, files = { 'index.js': 'exports.id = 1;' }) {
  const packageFolder = path.join(folder, 'node_modules', name);
  writeFile(
    packageFolder,
    'package.json',
    JSON.stringify({ name, main: 'index.js', ...packageJson })
  );
  Object.keys(files).forEach((file) => writeFile(packageFolder, file, files[file]));
}

function linkFolder(root, from, to) {
  const link = path.join(root, to);
  fs.mkdirSync(path.dirname(link), { recursive: true });
  fs.symlinkSync(path.join(root, from), link, 'dir');
}

function storyMocking(...names) {
  const mocks = names.map((name) => `'${name}': {}`).join(', ');
  return `export const Default = { parameters: { sherlo: { mocks: { ${mocks} } } } };`;
}

function mocksFolderOf(root) {
  return path.join(root, 'node_modules', '.cache', 'sherlo', 'mocks');
}

function fileSystemLookup(candidate) {
  const stat = fs.statSync(candidate, { throwIfNoEntry: false });
  if (!stat) return { exists: false };
  return {
    exists: true,
    type: stat.isDirectory() ? 'd' : 'f',
    realPath: fs.realpathSync(candidate),
  };
}

function getPackage(packageJsonPath) {
  return fs.existsSync(packageJsonPath)
    ? JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'))
    : null;
}

// The closest package.json at or above the module, never past a node_modules folder.
function getPackageForModule(modulePath) {
  let folder = path.dirname(modulePath);
  while (true) {
    const packageJson = getPackage(path.join(folder, 'package.json'));
    if (packageJson) {
      return {
        packageJson,
        rootPath: folder,
        packageRelativePath: path.relative(folder, modulePath),
      };
    }
    const parent = path.dirname(folder);
    if (parent === folder || path.basename(folder) === 'node_modules') return null;
    folder = parent;
  }
}

// The file Metro's own resolver finds for an import, or null: Metro's answer before Sherlo's.
function fileMetroFinds(name, importer, extraNodeModules = null) {
  const context = {
    allowHaste: false,
    assetExts: new Set(),
    customResolverOptions: {},
    dev: true,
    disableHierarchicalLookup: false,
    doesFileExist: (candidate) => fileSystemLookup(candidate).exists,
    extraNodeModules,
    fileSystemLookup,
    getPackage,
    getPackageForModule,
    mainFields: ['react-native', 'browser', 'main'],
    nodeModulesPaths: [],
    originModulePath: importer,
    preferNativePlatform: true,
    redirectModulePath: (modulePath) => modulePath,
    resolveAsset: () => null,
    resolveHasteModule: () => undefined,
    resolveHastePackage: () => undefined,
    resolveRequest: null,
    sourceExts: ['js', 'jsx', 'json', 'ts', 'tsx', 'cjs', 'mjs'],
    unstable_conditionNames: ['require', 'import'],
    unstable_conditionsByPlatform: { ios: ['react-native'], android: ['react-native'] },
    unstable_enablePackageExports: false,
    unstable_logWarning: () => {},
  };
  try {
    const resolution = resolveAsMetro(context, name, 'ios');
    return resolution.type === 'sourceFile' ? resolution.filePath : null;
  } catch {
    return null;
  }
}

// The project's Metro config with Sherlo in it, and what Metro would hand an import written in a file.
function bundle(root, { resolver = {}, serializer, options } = {}) {
  const config = applySherloTransforms({ projectRoot: root, resolver, serializer }, options);
  const resolveFrom = (name, importer) =>
    config.resolver.resolveRequest(
      {
        originModulePath: importer,
        resolveRequest: (context, moduleName) => ({
          type: 'sourceFile',
          filePath: fileMetroFinds(moduleName, context.originModulePath, resolver.extraNodeModules),
        }),
      },
      name,
      'ios'
    ).filePath;
  return { config, resolveFrom };
}

function isStandIn(root, file) {
  return path.dirname(file) === mocksFolderOf(root);
}

// The module a stand-in asks for when the app first uses it (its last require).
function requiredByStandIn(standIn) {
  const requires = [...fs.readFileSync(standIn, 'utf8').matchAll(/require\(("[^"]+")\)/g)];
  return JSON.parse(requires[requires.length - 1][1]);
}

// A tiny CommonJS loader: every require is resolved the way the bundle's is.
function runApp(entry, resolveFrom) {
  const loaded = new Map();
  function load(file) {
    if (loaded.has(file)) return loaded.get(file).exports;
    const module = { exports: {} };
    loaded.set(file, module);
    const requireFrom = (name) =>
      name === MOCKING_SPECIFIER ? mockingEntry : load(resolveFrom(name, file));
    vm.runInThisContext(
      '(function (module, exports, require) {' + fs.readFileSync(file, 'utf8') + '\n})'
    )(module, module.exports, requireFrom);
    return module.exports;
  }
  return load(entry);
}

function shimmedNames() {
  const line = printed.find((one) => one.startsWith('[Sherlo] mocks shimmed: '));
  return line.slice('[Sherlo] mocks shimmed: '.length).split(', ').sort();
}

describe('mocks at bundle time', () => {
  it('mocks are found in story, file, preview and imported scene lists', () => {
    const root = mkProject({
      'src/Button.stories.tsx': `
        const composed = 'computed-' + 'lib';
        const meta = {
          title: 'Button',
          parameters: ({ sherlo: { mocks: [mock(() => import('file-level'), {})] } } satisfies object),
        } as object;
        export default meta;
        export const Default = {
          parameters: { sherlo: { mocks: { 'story-level': {}, [composed]: {} } } },
        };
        export const Computed = {
          parameters: { sherlo: { mocks: [mock(() => import(composed), {})] } },
        };
      `,
      '.storybook/preview.ts': `
        export default {
          parameters: { sherlo: { mocks: [mock(() => import('preview-level'), {})] } },
        };
      `,
      'src/signedInFakes.ts': `
        import { mock } from '${MOCKING_SPECIFIER}';
        export const signedInFakes = [mock(() => import('scene-level'), {})];
      `,
      'src/Chat.scenes.tsx': `
        import { scenes } from '@sherlo/react-native-storybook/scenes';
        import { signedInFakes } from './signedInFakes';
        export default scenes({ scenes: { Conversation: { given: signedInFakes, ready: 'chat' } } });
      `,
      'node_modules/a-dependency/Its.stories.js': storyMocking('dependency-only'),
    });
    ['file-level', 'story-level', 'preview-level', 'scene-level'].forEach((name) =>
      installPackage(root, name)
    );
    installPackage(root, 'computed-lib');
    installPackage(root, 'dependency-only');

    bundle(root);

    expect(shimmedNames()).toEqual(['file-level', 'preview-level', 'scene-level', 'story-level']);
    expect(warned).toEqual([]);
  });

  it("a mocked name reaches the file the app's bundler uses", () => {
    const root = mkProject({
      'src/utils/clock.ts': 'export default {};',
      'src/utils/locale.ts': 'export default {};',
      'src/who/whoAmI.ts': 'export default {};',
      // The same name at the project root: the story's own neighbour is the one it means.
      'whoAmI.ts': 'export default {};',
      'src/Plat.ios.tsx': 'export default {};',
      'src/Plat.android.tsx': 'export default {};',
      'src/Plat.native.tsx': 'export default {};',
      'src/components/Chat.js': 'exports.chat = 1;',
      'packages/ui/package.json': JSON.stringify({ name: '@org/ui', main: 'index.js' }),
      'packages/ui/index.js': 'exports.widget = 1;',
      'src/App.stories.tsx': storyMocking(
        'plain-lib',
        '@scope/native-lib',
        'libpkg/sub',
        './src/utils/clock',
        'src/utils/locale',
        './src/Plat',
        'components/Chat',
        '@org/ui'
      ),
      'src/who/Who.stories.tsx':
        "export const S = { parameters: { sherlo: { mocks: [mock(() => import('./whoAmI'), {})] } } };",
    });
    installPackage(root, 'plain-lib');
    installPackage(
      root,
      '@scope/native-lib',
      { main: 'lib/index.js', 'react-native': 'src/index.ts' },
      { 'lib/index.js': '', 'src/index.ts': '' }
    );
    installPackage(root, 'libpkg', {}, { 'index.js': '', 'sub.js': '' });
    installPackage(root, 'native-only-lib');
    linkFolder(root, 'packages/ui', 'node_modules/@org/ui');
    // An alias of the bundler that Node resolves as well: the bundler's answer counts.
    linkFolder(root, 'src/components', 'node_modules/components');

    const { resolveFrom } = bundle(root, {
      resolver: { extraNodeModules: { components: path.join(root, 'src', 'components') } },
      options: { mockModules: ['native-only-lib'] },
    });

    const app = path.join(root, 'src', 'App.js');
    const at = (file) => path.join(root, file);
    const imports = {
      'plain-lib': 'node_modules/plain-lib/index.js',
      '@scope/native-lib': 'node_modules/@scope/native-lib/src/index.ts',
      'libpkg/sub': 'node_modules/libpkg/sub.js',
      [at('src/utils/clock')]: 'src/utils/clock.ts',
      [at('src/utils/locale')]: 'src/utils/locale.ts',
      [at('src/who/whoAmI')]: 'src/who/whoAmI.ts',
      [at('src/Plat')]: 'src/Plat.ios.tsx',
      'components/Chat': 'src/components/Chat.js',
      '@org/ui': 'packages/ui/index.js',
      'native-only-lib': 'node_modules/native-only-lib/index.js',
    };
    const standIns = Object.keys(imports).map((name) => {
      const standIn = resolveFrom(name, app);
      expect(isStandIn(root, standIn), name).toBe(true);
      const reached = resolveFrom(requiredByStandIn(standIn), standIn);
      expect(fs.realpathSync(reached), name).toBe(at(imports[name]));
      return standIn;
    });
    expect(new Set(standIns).size).toBe(standIns.length);

    const platformStandIn = resolveFrom(at('src/Plat'), app);
    expect(resolveFrom(at('src/Plat.android.tsx'), app)).toBe(platformStandIn);
    expect(resolveFrom(at('src/Plat.native.tsx'), app)).toBe(platformStandIn);
    expect(resolveFrom(at('whoAmI.ts'), app)).toBe(at('whoAmI.ts'));
  });

  it('imports are redirected from app code and from node_modules, and the stand-in reads the real module', () => {
    const root = mkProject({
      'src/App.stories.tsx': storyMocking('storage-lib'),
      'src/App.js': "exports.read = require('storage-lib').where;",
      'node_modules/some-lib/index.js': "exports.read = require('storage-lib').where;",
      'packages/feature/src/Screen.js': "exports.read = require('storage-lib').where;",
      'src/logo.svg': '<svg />',
    });
    installPackage(root, 'storage-lib', {}, { 'index.js': "exports.where = 'the app copy';" });
    installPackage(
      path.join(root, 'packages', 'feature'),
      'storage-lib',
      {},
      { 'index.js': "exports.where = 'the nested copy';" }
    );
    // The project already wraps the resolver, as an svg transformer does.
    const svgRuntime = path.join(root, 'node_modules', 'svg-runtime.js');
    const projectResolveRequest = (context, moduleName, platform) =>
      moduleName.endsWith('.svg')
        ? { type: 'sourceFile', filePath: svgRuntime }
        : context.resolveRequest(context, moduleName, platform);
    const { resolveFrom } = bundle(root, { resolver: { resolveRequest: projectResolveRequest } });

    const importers = [
      'src/App.js',
      'node_modules/some-lib/index.js',
      'packages/feature/src/Screen.js',
    ];
    const standIns = importers.map((importer) =>
      resolveFrom('storage-lib', path.join(root, importer))
    );

    expect(standIns.map((standIn) => isStandIn(root, standIn))).toEqual([true, true, true]);
    expect(new Set(standIns).size).toBe(1);
    expect(runApp(path.join(root, 'src', 'App.js'), resolveFrom).read).toBe('the app copy');
    expect(resolveFrom('./logo.svg', path.join(root, 'src', 'App.js'))).toBe(svgRuntime);
  });

  it('a module in an import cycle through a stand-in reads real exports', () => {
    // Each real module imports something that imports it back, the second one through a barrel.
    const root = mkProject({
      'src/App.stories.tsx': storyMocking('components/Chat', 'components/provider'),
      'src/components/Chat.js': "require('components/Helper');\nexports.Chat = function () {};\n",
      'src/components/Helper.js':
        "var chat = require('components/Chat');\n" +
        "exports.use = function () { return chat.Chat ? 'ok' : 'stranded'; };\n",
      'src/components/provider/index.js':
        "var provider = require('./Provider');\n" +
        "Object.defineProperty(exports, 'Provider', { enumerable: true, get: function () { return provider.default; } });\n",
      'src/components/provider/Provider.js':
        "require('components/Messages');\nexports.default = function () {};\n",
      'src/components/Messages.js':
        "var barrel = require('components/provider');\n" +
        'exports.provider = function () { return typeof barrel.Provider; };\n',
      'src/App.js':
        "require('components/Chat');\nexports.chat = require('components/Helper').use();\n" +
        "var provider = require('components/provider');\n" +
        "exports.provider = typeof provider.Provider + ':' + require('components/Messages').provider();\n",
    });
    const { resolveFrom } = bundle(root, {
      resolver: { extraNodeModules: { components: path.join(root, 'src', 'components') } },
    });
    const app = path.join(root, 'src', 'App.js');

    expect(isStandIn(root, resolveFrom('components/Chat', app))).toBe(true);
    expect(isStandIn(root, resolveFrom('components/provider', app))).toBe(true);
    expect(runApp(app, resolveFrom)).toEqual({ chat: 'ok', provider: 'function:function' });
    expect(require('../../package.json').exports['./mocking'].require).toBe(
      './dist/mockingEntry.js'
    );
  });

  it('an unresolvable or denied name warns with file and name, and the build goes on', () => {
    const denied = [
      'react',
      'react/jsx-runtime',
      'react-native/Libraries/Core/InitializeCore',
      '@sherlo/react-native-storybook',
      '@storybook/react-native',
    ];
    const root = mkProject({
      'src/Bad.stories.tsx': storyMocking(...denied, 'not-installed-pkg', 'react-native-svg'),
    });
    installPackage(root, 'react-native-svg');

    const { resolveFrom } = bundle(root);

    const storyFile = path.join(root, 'src', 'Bad.stories.tsx');
    const warningsFor = (name) =>
      warned.filter((line) =>
        line.startsWith(`[Sherlo] Skipping mock key "${name}" in ${storyFile}`)
      );
    denied.forEach((name) => {
      expect(warningsFor(name), name).toHaveLength(1);
      expect(warningsFor(name)[0]).toContain('cannot be mocked directly');
      expect(warningsFor(name)[0]).toContain('wrapper module');
    });
    expect(warningsFor('not-installed-pkg')).toHaveLength(1);
    expect(warningsFor('not-installed-pkg')[0]).toContain('did not resolve to a real module');
    expect(warned).toHaveLength(denied.length + 1);
    expect(shimmedNames()).toEqual(['react-native-svg']);
    const app = path.join(root, 'src', 'App.js');
    expect(isStandIn(root, resolveFrom('react-native-svg', app))).toBe(true);
  });

  it('a mocked package no import reached is reported once', () => {
    const root = mkProject({
      'src/App.stories.tsx': storyMocking('unreached-lib', 'reached-lib'),
    });
    installPackage(root, 'unreached-lib');
    installPackage(root, 'reached-lib');
    const { config, resolveFrom } = bundle(root, {
      serializer: { customSerializer: () => 'the bundle' },
    });
    const serialize = () =>
      config.serializer.customSerializer(
        'entry',
        [],
        { dependencies: new Map() },
        { projectRoot: root }
      );

    resolveFrom('reached-lib', path.join(root, 'src', 'App.js'));

    expect(serialize()).toBe('the bundle');
    expect(serialize()).toBe('the bundle');
    expect(warned).toEqual([
      '[Sherlo] mock of unreached-lib was declared but no import reached it',
    ]);
  });

  it('a mocked subpath that lands outside its package is reported once and left real', () => {
    const root = mkProject({
      'src/App.stories.tsx': storyMocking('libpkg/sub'),
      'packages/feature/src/Screen.js': '',
    });
    installPackage(root, 'libpkg', {}, { 'index.js': '', 'sub.js': '' });
    const nested = path.join(root, 'packages', 'feature');
    installPackage(nested, 'libpkg', {}, { 'index.js': '', 'sub.js': '' });
    const { resolveFrom } = bundle(root);
    const screen = path.join(nested, 'src', 'Screen.js');

    expect(resolveFrom('libpkg/sub', screen)).toBe(
      path.join(nested, 'node_modules', 'libpkg', 'sub.js')
    );
    resolveFrom('libpkg/sub', screen);
    expect(warned.filter((line) => line.includes('NOT mocked'))).toHaveLength(1);
  });

  it('stale stand-ins are removed, and a project with no mocks gets none', () => {
    const root = mkProject({ 'src/App.stories.tsx': storyMocking('alpha', 'beta') });
    installPackage(root, 'alpha');
    installPackage(root, 'beta');
    const standInsOnDisk = () => fs.readdirSync(mocksFolderOf(root));
    const app = path.join(root, 'src', 'App.js');

    const alphaStandIn = bundle(root).resolveFrom('alpha', app);
    const alphaContent = fs.readFileSync(alphaStandIn, 'utf8');
    expect(standInsOnDisk()).toHaveLength(2);

    writeFile(root, 'src/App.stories.tsx', storyMocking('alpha'));
    bundle(root);
    expect(standInsOnDisk()).toEqual([path.basename(alphaStandIn)]);
    expect(fs.readFileSync(alphaStandIn, 'utf8')).toBe(alphaContent);

    writeFile(root, 'src/App.stories.tsx', 'export const Default = {};');
    const { resolveFrom } = bundle(root);
    expect(fs.existsSync(mocksFolderOf(root))).toBe(false);
    expect(resolveFrom('alpha', app)).toBe(path.join(root, 'node_modules', 'alpha', 'index.js'));
  });

  it('the bundler prints the names it mocked', () => {
    const root = mkProject({
      'src/App.stories.tsx': storyMocking('fake-storage', 'not-installed-anywhere'),
    });
    installPackage(root, 'fake-storage');

    bundle(root);

    expect(printed.filter((line) => line.startsWith('[Sherlo]'))).toEqual([
      '[Sherlo] mocks shimmed: fake-storage',
    ]);
  });
});
