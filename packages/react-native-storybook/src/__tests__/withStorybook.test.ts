'use strict';

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { enterBundlingProcess } from './bundlingProcess';

// applySherloTransforms is the core logic extracted from the old createSherloStorybook factory.
// We test it directly so we don't need to mock @storybook/react-native peer dep.
const applySherloTransforms = require('../../metro/applySherloTransforms');

const POLYFILL_PATH = path.resolve(__dirname, '../../metro/polyfill.js');

// Helper: run applySherloTransforms with a temp projectRoot, clean up, return result.
function runTransform(sherloOpts?: Record<string, unknown>, configOverride?: any): any {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-transform-test-'));
  const baseConfig = configOverride ?? { projectRoot: tmpDir, resolver: {} };
  const result = applySherloTransforms(baseConfig, sherloOpts);
  fs.rmSync(tmpDir, { recursive: true, force: true });
  return result;
}

// Helper: generate wrapper content on disk and return its text.
function readGeneratedWrapper(configPath?: string): string {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-wrapper-test-'));
  const baseConfig = { projectRoot: tmpDir, resolver: {} };
  applySherloTransforms(baseConfig, configPath !== undefined ? { configPath } : undefined);
  const wrapperPath = path.join(tmpDir, 'node_modules', '.cache', 'sherlo', 'storybook-wrapper.js');
  const content = fs.readFileSync(wrapperPath, 'utf8');
  fs.rmSync(tmpDir, { recursive: true, force: true });
  return content;
}

// ---------------------------------------------------------------------------
// withStorybook.js - file structure (not loaded to avoid peer dep resolution)
// ---------------------------------------------------------------------------

describe('withStorybook.js - file structure', () => {
  it('withStorybook.js file exists under metro/', () => {
    const withStorybookPath = require.resolve('../../metro/withStorybook.js');
    expect(withStorybookPath).toBeTruthy();
    const fs2 = require('fs');
    const src = fs2.readFileSync(withStorybookPath, 'utf8');
    // Must export a function as module.exports
    expect(src).toContain('module.exports = withStorybook');
    // Must expose named export
    expect(src).toContain('module.exports.withStorybook = withStorybook');
    // Must delegate to applySherloTransforms
    expect(src).toContain('applySherloTransforms');
    // Must resolve storybook peer dep for both v9 and v10
    expect(src).toContain('@storybook/react-native/metro/withStorybook');
    expect(src).toContain('@storybook/react-native/withStorybook');
  });
});

// ---------------------------------------------------------------------------
// applySherloTransforms - module shape
// ---------------------------------------------------------------------------

describe('applySherloTransforms - module shape', () => {
  it('exports applySherloTransforms as default', () => {
    expect(typeof applySherloTransforms).toBe('function');
  });

  it('does NOT export createSherloStorybook (removed API)', () => {
    expect((applySherloTransforms as any).createSherloStorybook).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// enabled: false → Sherlo plumbing still installed
// ---------------------------------------------------------------------------

describe('applySherloTransforms - enabled: false still installs Sherlo plumbing', () => {
  it('adds resolver.resolveRequest even when enabled: false', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-disabled-test-'));
    const result = applySherloTransforms({ projectRoot: tmpDir, resolver: {} }, { enabled: false });
    fs.rmSync(tmpDir, { recursive: true, force: true });
    expect(typeof result.resolver?.resolveRequest).toBe('function');
  });

  it('injects storybook-disabled-flag.js (not full polyfill) via serializer.getPolyfills when enabled: false', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-disabled-pol-test-'));
    const result = applySherloTransforms({ projectRoot: tmpDir, resolver: {} }, { enabled: false });
    const polyfills = result.serializer.getPolyfills({});
    fs.rmSync(tmpDir, { recursive: true, force: true });
    expect(polyfills.some((p: string) => p.includes('storybook-disabled-flag.js'))).toBe(true);
    expect(polyfills).not.toContain(POLYFILL_PATH);
  });

  it('generates storybook-wrapper.js even when enabled: false', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-disabled-wrap-test-'));
    applySherloTransforms({ projectRoot: tmpDir, resolver: {} }, { enabled: false });
    const wrapperPath = path.join(
      tmpDir,
      'node_modules',
      '.cache',
      'sherlo',
      'storybook-wrapper.js'
    );
    const exists = fs.existsSync(wrapperPath);
    fs.rmSync(tmpDir, { recursive: true, force: true });
    expect(exists).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Sherlo Metro transforms applied
// ---------------------------------------------------------------------------

describe('applySherloTransforms - Sherlo transforms applied', () => {
  it('adds resolver.resolveRequest when enabled is true', () => {
    const result = runTransform({ enabled: true });
    expect(typeof result.resolver?.resolveRequest).toBe('function');
  });

  it('adds resolver.resolveRequest when enabled is undefined (default)', () => {
    const result = runTransform();
    expect(typeof result.resolver?.resolveRequest).toBe('function');
  });

  it('injects Sherlo polyfill into getPolyfills when enabled: true', () => {
    const result = runTransform({ enabled: true });
    const polyfills = result.serializer.getPolyfills({});
    expect(polyfills).toContain(POLYFILL_PATH);
  });

  it('injects Sherlo polyfill when no options provided', () => {
    const result = runTransform();
    const polyfills = result.serializer.getPolyfills({});
    expect(polyfills).toContain(POLYFILL_PATH);
  });

  it('preserves base polyfills from existing serializer.getPolyfills', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-base-test-'));
    const basePolyfill = '/fake/base.js';
    const configWithPolyfills = {
      projectRoot: tmpDir,
      resolver: {},
      serializer: { getPolyfills: () => [basePolyfill] },
    };
    const result = applySherloTransforms(configWithPolyfills, {});
    fs.rmSync(tmpDir, { recursive: true, force: true });
    const polyfills = result.serializer.getPolyfills({});
    expect(polyfills).toContain(basePolyfill);
    expect(polyfills).toContain(POLYFILL_PATH);
  });

  it('generates storybook-wrapper.js on disk', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-wrapper-gen-test-'));
    applySherloTransforms({ projectRoot: tmpDir, resolver: {} });
    const wrapperPath = path.join(
      tmpDir,
      'node_modules',
      '.cache',
      'sherlo',
      'storybook-wrapper.js'
    );
    const exists = fs.existsSync(wrapperPath);
    fs.rmSync(tmpDir, { recursive: true, force: true });
    expect(exists).toBe(true);
  });

  it('redirects @storybook/react-native to the generated wrapper', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-redirect-test-'));
    const result = applySherloTransforms({ projectRoot: tmpDir, resolver: {} });
    const wrapperPath = path.join(
      tmpDir,
      'node_modules',
      '.cache',
      'sherlo',
      'storybook-wrapper.js'
    );
    const fakeContext = {
      originModulePath: '/some/other/module.js',
      resolveRequest: (_ctx: any, mod: string) => ({ type: 'sourceFile', filePath: mod }),
    };
    const resolved = result.resolver.resolveRequest(fakeContext, '@storybook/react-native', 'ios');
    fs.rmSync(tmpDir, { recursive: true, force: true });
    expect(resolved).toEqual({ type: 'sourceFile', filePath: wrapperPath });
  });

  it('self-bypass: wrapper module importing @storybook/react-native falls through', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-bypass-test-'));
    const result = applySherloTransforms({ projectRoot: tmpDir, resolver: {} });
    const wrapperPath = path.join(
      tmpDir,
      'node_modules',
      '.cache',
      'sherlo',
      'storybook-wrapper.js'
    );
    const fakeContext = {
      originModulePath: wrapperPath,
      resolveRequest: (_ctx: any, mod: string) => ({
        type: 'sourceFile',
        filePath: '/real/' + mod,
      }),
    };
    const resolved = result.resolver.resolveRequest(fakeContext, '@storybook/react-native', 'ios');
    fs.rmSync(tmpDir, { recursive: true, force: true });
    expect(resolved).toEqual({ type: 'sourceFile', filePath: '/real/@storybook/react-native' });
  });

  it('a web bundle gets the stand-in for the SDK and no redirect, and a phone bundle the SDK itself', () => {
    const resolveRequest = runTransform().resolver.resolveRequest;
    const appModule = {
      originModulePath: '/app/src/app/_layout.tsx',
      resolveRequest: (_ctx: any, mod: string) => ({ type: 'sourceFile', filePath: mod }),
    };
    const fileFor = (moduleName: string, platform: string) =>
      resolveRequest(appModule, moduleName, platform).filePath;

    expect(fileFor('@sherlo/react-native-storybook', 'web')).toBe(
      '@sherlo/react-native-storybook/dist/offStandIn.js'
    );
    expect(fileFor('@storybook/react-native', 'web')).toBe('@storybook/react-native');
    expect(fileFor('@sherlo/react-native-storybook', 'android')).toBe(
      '@sherlo/react-native-storybook'
    );
  });
});

// ---------------------------------------------------------------------------
// Generated wrapper file contents
// ---------------------------------------------------------------------------

describe('generated storybook-wrapper.js - content', () => {
  let wrapperContent: string;

  beforeAll(() => {
    wrapperContent = readGeneratedWrapper();
  });

  it('does NOT require @sherlo/react-native-storybook at the top level', () => {
    const topLevelSherloRequire = /^var sherlo = require\('@sherlo\/react-native-storybook'\)/m;
    expect(wrapperContent).not.toMatch(topLevelSherloRequire);
  });

  it('deep-requires addStorybookToDevMenu lazily inside patchedStart', () => {
    const lazyRequire =
      /[ \t]+var addStorybookToDevMenu = require\('@sherlo\/react-native-storybook\/dist\/addStorybookToDevMenu\.js'\)\.default/;
    expect(wrapperContent).toMatch(lazyRequire);
  });

  it('deep-requires addStorybookToDevMenu AFTER the re-export loop', () => {
    const reExportIdx = wrapperContent.indexOf('Object.keys(real).forEach');
    const devMenuRequireIdx = wrapperContent.indexOf(
      "var addStorybookToDevMenu = require('@sherlo/react-native-storybook/dist/addStorybookToDevMenu.js').default"
    );
    expect(reExportIdx).toBeGreaterThan(-1);
    expect(devMenuRequireIdx).toBeGreaterThan(-1);
    expect(devMenuRequireIdx).toBeGreaterThan(reExportIdx);
  });

  it('deep-requires getStorybook lazily inside patchedStart via directory index', () => {
    // The index is required once: getStorybook is its default, and the rest of it records what
    // Storybook's start was handed.
    const lazyRequire =
      /[ \t]+var sherlosStorybook = require\('@sherlo\/react-native-storybook\/dist\/getStorybook\/index\.js'\);/;
    expect(wrapperContent).toMatch(lazyRequire);
    expect(wrapperContent).toMatch(/[ \t]+var getStorybook = sherlosStorybook\.default;/);
  });

  it('deep-requires getStorybook AFTER the re-export loop', () => {
    const reExportIdx = wrapperContent.indexOf('Object.keys(real).forEach');
    const getStorybookRequireIdx = wrapperContent.indexOf(
      "var sherlosStorybook = require('@sherlo/react-native-storybook/dist/getStorybook/index.js')"
    );
    expect(reExportIdx).toBeGreaterThan(-1);
    expect(getStorybookRequireIdx).toBeGreaterThan(-1);
    expect(getStorybookRequireIdx).toBeGreaterThan(reExportIdx);
  });

  it('passes params ?? {} to getStorybook so undefined params use Storybook defaults', () => {
    const paramsGuard = /getStorybook\(view,\s*params\s*!=\s*null\s*\?\s*params\s*:\s*\{\}\)/;
    expect(wrapperContent).toMatch(paramsGuard);
  });

  it('does NOT emit STORYBOOK_LOADED inside patchedStart', () => {
    expect(wrapperContent).not.toContain("'STORYBOOK_LOADED'");
    expect(wrapperContent).not.toContain('"STORYBOOK_LOADED"');
  });

  it('re-exports keys from the real Storybook module via forEach loop', () => {
    expect(wrapperContent).toContain('Object.keys(real).forEach');
    expect(wrapperContent).toContain('get: function () { return real[key]; }');
  });

  it("typeof real.start !== 'function' branch returns stub silently without calling sendNativeError", () => {
    // ERROR_STORYBOOK_DISABLED is reported by native-side detection (SherloInitProvider /
    // SherloModuleCore reads the marker file); the runtime branch just returns a stub cleanly.
    const startNotFnIdx = wrapperContent.indexOf("typeof real.start !== 'function'");
    expect(startNotFnIdx).toBeGreaterThan(-1);
    // Grab the text of the branch up to and including the SherloDisabledUI stub return
    const endMarker = 'SherloDisabledUI';
    const branchText = wrapperContent.slice(
      startNotFnIdx,
      wrapperContent.indexOf(endMarker, startNotFnIdx) + endMarker.length
    );
    expect(branchText).toContain('return { getStorybookUI:');
    expect(branchText).not.toContain('sendNativeError');
    expect(branchText).not.toContain('ERROR_STORYBOOK_DISABLED');
  });

  it("typeof real.start !== 'function' branch does NOT deep-require SherloModule", () => {
    const startNotFnIdx = wrapperContent.indexOf("typeof real.start !== 'function'");
    expect(startNotFnIdx).toBeGreaterThan(-1);
    const endMarker = 'SherloDisabledUI';
    const branchText = wrapperContent.slice(
      startNotFnIdx,
      wrapperContent.indexOf(endMarker, startNotFnIdx) + endMarker.length
    );
    expect(branchText).not.toContain('@sherlo/react-native-storybook/dist/SherloModule.js');
  });
});

describe('the scene boot slot the SDK entry imports', () => {
  it('with scenes on the slot resolves to the scene boot', () => {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-boot-slot-')));
    const write = (relativePath: string, content: string) => {
      fs.mkdirSync(path.dirname(path.join(root, relativePath)), { recursive: true });
      fs.writeFileSync(path.join(root, relativePath), content);
    };
    const sdk = 'node_modules/@sherlo/react-native-storybook';
    write('index.js', 'module.exports = 1;');
    write(
      'src/Chat.scenes.tsx',
      "import { scenes } from '@sherlo/react-native-storybook/scenes';\n" +
        'export default scenes({ scenes: { Conversation: {} } });'
    );
    write(sdk + '/package.json', '{ "name": "@sherlo/react-native-storybook" }');
    for (const file of ['sceneBoot', 'sceneBootSlot', 'bundledScenes']) {
      write(sdk + '/dist/' + file + '.js', '');
    }

    const leaveBundlingProcess = enterBundlingProcess({}, ['start']);
    let config: any;
    try {
      config = require('../../metro/withStorybook')({ projectRoot: root, resolver: {} }, {});
    } finally {
      leaveBundlingProcess();
    }
    const slot = path.join(root, sdk, 'dist/sceneBootSlot.js');
    const resolution = config.resolver.resolveRequest(
      {
        originModulePath: path.join(root, sdk, 'dist/index.js'),
        resolveRequest: () => ({ type: 'sourceFile', filePath: slot }),
      },
      './sceneBootSlot',
      'ios'
    );
    fs.rmSync(root, { recursive: true, force: true });

    expect(resolution).toEqual({
      type: 'sourceFile',
      filePath: path.join(root, sdk, 'dist/sceneBoot.js'),
    });
  });
});

// ---------------------------------------------------------------------------
// package.json exports map - deep-import subpaths regression guard
// ---------------------------------------------------------------------------

describe('package.json exports map - deep-import subpaths', () => {
  const PKG_ROOT = path.resolve(__dirname, '../..');
  const pkgJson = JSON.parse(fs.readFileSync(path.join(PKG_ROOT, 'package.json'), 'utf8'));
  const distDir = path.join(PKG_ROOT, 'dist');
  const distBuilt = fs.existsSync(distDir);

  const DEEP_IMPORTS: Array<{ subpath: string; resolvedFile: string }> = [
    { subpath: './dist/SherloModule.js', resolvedFile: 'dist/SherloModule.js' },
    { subpath: './dist/getStorybook/index.js', resolvedFile: 'dist/getStorybook/index.js' },
    { subpath: './dist/addStorybookToDevMenu.js', resolvedFile: 'dist/addStorybookToDevMenu.js' },
    { subpath: './dist/openStoryChannel.js', resolvedFile: 'dist/openStoryChannel.js' },
    { subpath: './dist/captureLaunch.js', resolvedFile: 'dist/captureLaunch.js' },
    { subpath: './dist/storyOfTheApp.js', resolvedFile: 'dist/storyOfTheApp.js' },
  ];

  it('exports map uses explicit subpath exports (no dist/* wildcards)', () => {
    const exports = pkgJson.exports as Record<string, unknown>;
    expect(exports['./dist/*.js']).toBeUndefined();
    expect(exports['./dist/*']).toBeUndefined();
    expect(exports['./dist/*/index.js']).toBeUndefined();
  });

  it('offers no entry for a file that is loaded by its path', () => {
    const exports = pkgJson.exports as Record<string, unknown>;
    expect(exports['./metro/detectStorybookSetup']).toBeUndefined();
    expect(exports['./metro/polyfill']).toBeUndefined();
    expect(exports['./metro/sherloLine']).toBeUndefined();
  });

  for (const { subpath, resolvedFile } of DEEP_IMPORTS) {
    it(`explicit export exists for ${subpath}`, () => {
      const exports = pkgJson.exports as Record<string, unknown>;
      expect(exports[subpath]).toBe(subpath);
    });

    if (distBuilt) {
      it(`dist file exists on disk: ${resolvedFile}`, () => {
        expect(fs.existsSync(path.join(PKG_ROOT, resolvedFile))).toBe(true);
      });
    }
  }
});

// ---------------------------------------------------------------------------
// The short path and the options the app hands to Storybook's wrapper
// ---------------------------------------------------------------------------

describe('the short withStorybook path', () => {
  it('the short withStorybook path loads the same file as the metro path', () => {
    const pkgRoot = path.resolve(__dirname, '../..');
    const { exports } = JSON.parse(fs.readFileSync(path.join(pkgRoot, 'package.json'), 'utf8'));
    const requireFromSdk = require('module').createRequire(path.join(pkgRoot, 'package.json'));

    expect(exports['./withStorybook']).toEqual(exports['./metro/withStorybook']);
    expect(requireFromSdk.resolve('@sherlo/react-native-storybook/withStorybook')).toBe(
      requireFromSdk.resolve('@sherlo/react-native-storybook/metro/withStorybook')
    );
  });
});

describe('the options the app hands to the Storybook wrapper', () => {
  const withStorybook = require('../../metro/withStorybook');
  const requireFromWrapper = require('module').createRequire(
    path.resolve(__dirname, '../../metro/withStorybook.js')
  );
  const OLDER_WRAPPER = '@storybook/react-native/metro/withStorybook';
  const APP_OPTIONS = { liteMode: true, websockets: { port: 7007 } };
  const optionsSeen: any[] = [];

  let projectRoot: string;
  let putBackOlderWrapper: (() => void) | null = null;

  beforeEach(() => {
    optionsSeen.length = 0;
    projectRoot = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-options-')));
    const write = (relativePath: string, content: string) => {
      fs.mkdirSync(path.dirname(path.join(projectRoot, relativePath)), { recursive: true });
      fs.writeFileSync(path.join(projectRoot, relativePath), content);
    };
    write('package.json', '{"name":"app"}');
    write('index.js', 'module.exports = 1;');
    write('.rnstorybook/main.js', 'module.exports = { stories: [], addons: [] };');
    write('.rnstorybook/storybook.requires.js', 'module.exports = {};');
    // The newer wrapper, as the default setup and the off road load it from the project.
    write(
      'node_modules/@storybook/react-native/package.json',
      JSON.stringify({ name: '@storybook/react-native', main: 'index.js' })
    );
    write('node_modules/@storybook/react-native/index.js', 'module.exports = {};');
    write(
      'node_modules/@storybook/react-native/withStorybook.js',
      'module.exports = (config, options) => {\n' +
        '  global.__optionsSeenByStorybook.push(options);\n' +
        '  return config;\n' +
        '};'
    );
    (global as any).__optionsSeenByStorybook = optionsSeen;
  });

  afterEach(() => {
    putBackOlderWrapper?.();
    putBackOlderWrapper = null;
    delete (global as any).__optionsSeenByStorybook;
    fs.rmSync(projectRoot, { recursive: true, force: true });
  });

  // The old setup loads Storybook's wrapper from the SDK's own folder: stand in for it there.
  function standInForOlderWrapper() {
    const wrapperFile = requireFromWrapper.resolve(OLDER_WRAPPER);
    requireFromWrapper(OLDER_WRAPPER);
    const cached = require.cache[wrapperFile]!;
    const realExports = cached.exports;
    cached.exports = (config: any, options: any) => {
      optionsSeen.push(options);
      return config;
    };
    putBackOlderWrapper = () => {
      cached.exports = realExports;
    };
  }

  function wrapInBuild(sherloBuild: string) {
    const leaveBundlingProcess = enterBundlingProcess({ SHERLO_BUILD: sherloBuild }, ['start']);
    try {
      return withStorybook({ projectRoot, resolver: {} }, APP_OPTIONS);
    } finally {
      leaveBundlingProcess();
    }
  }

  it("Storybook's wrapper gets the app's own options, such as liteMode, in the default setup, the old setup and with Sherlo off", () => {
    const entry = path.join(projectRoot, '.rnstorybook/index.js');

    fs.writeFileSync(
      entry,
      "import { registerRootComponent } from 'expo';\nregisterRootComponent(() => null);\n"
    );
    wrapInBuild('app-and-storybook');
    expect(optionsSeen).toHaveLength(1);
    expect(optionsSeen[0]).toMatchObject(APP_OPTIONS);

    optionsSeen.length = 0;
    wrapInBuild('off');
    expect(optionsSeen).toHaveLength(1);
    expect(optionsSeen[0]).toMatchObject(APP_OPTIONS);

    optionsSeen.length = 0;
    fs.writeFileSync(entry, "export { view as default } from './storybook.requires';\n");
    standInForOlderWrapper();
    wrapInBuild('app-and-storybook');
    expect(optionsSeen).toHaveLength(1);
    expect(optionsSeen[0]).toMatchObject(APP_OPTIONS);
  });
});
