/**
 * The fingerprint of an app: the value that says whether an app build can be used again. Every case
 * runs the real `@expo/fingerprint` over real files; only the programs it starts are faked.
 */
import fs from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openOutsideWorld, type OutsideWorld } from '../../../__tests__/outsideWorld';
import { writeFiles, type ProjectFiles } from '../../../__tests__/outsideWorld/project';
import { makeLiveAppBuilder } from '../../../seams';
import { computeBaseFingerprint } from '../index';

const SHERLO = '@sherlo/react-native-storybook';
const MASKED_VIEW = '@react-native-masked-view/masked-view';
const HASH = /^[a-f0-9]{64}$/;
/** An event the fixture's fingerprint config raises whenever the library loads it. */
const CONFIG_LOAD = 'fixture-config-load';

/** Keeps the library from starting React Native's own autolinking, which no fixture installs. */
const FINGERPRINT_CONFIG = `module.exports = {
  useRNCoreAutolinkingFromExpo: true,
  get extraSources() {
    process.emit('${CONFIG_LOAD}');
    return [];
  },
};`;

const PINNED_PROJECT: ProjectFiles = {
  'package.json': '{"name":"pinned","version":"1.0.0"}\n',
  'Gemfile.lock': '# pinned gemfile lockfile\n',
};

const BARE: ProjectFiles = {
  'fingerprint.config.js': FINGERPRINT_CONFIG,
  'android/app/build.gradle':
    'android {\n  applicationId "com.example"\n  versionCode 1\n  versionName "1.0.0"\n}\n',
  'ios/App/Info.plist':
    '<dict>\n<key>Name</key>\n<string>app</string>\n<key>CFBundleVersion</key>\n<string>1</string>\n</dict>\n',
  'ios/Podfile.lock': 'PODS:\n  - boost (1.84.0)\n\nCOCOAPODS: 1.15.2\n',
  'Gemfile.lock': 'GEM\n  specs:\n    cocoapods (1.15.2)\n',
  'yarn.lock': 'left-pad@1.0.0:\n  version "1.0.0"\n',
  'babel.config.js': "module.exports = { presets: ['module:@react-native/babel-preset'] };",
};

/** Stands in for Expo, which reads the app config the fingerprint hashes. */
const EXPO: ProjectFiles = {
  'fingerprint.config.js': FINGERPRINT_CONFIG,
  'node_modules/expo/package.json': { name: 'expo', version: '52.0.0' },
  'node_modules/expo/config.js': `const fs = require('fs');
const path = require('path');
exports.getConfig = (root) => ({
  exp: {
    ...JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8')).expo,
    builtFor: [process.env.NODE_ENV, process.env.SHERLO_BUILD, process.env.npm_lifecycle_event],
  },
});`,
  'node_modules/@expo/env/package.json': { name: '@expo/env', version: '1.0.0' },
  'node_modules/@expo/env/index.js': 'exports.load = () => {};',
};

const appJson = (expo: object = {}) => ({ expo: { name: 'app', slug: 'app', ...expo } });

let world: OutsideWorld;
let listeners: (() => void)[];

beforeEach(async () => {
  world = await openOutsideWorld();
  listeners = [];
  world.programs.on('npx', { argsInclude: 'resolve', stdout: '{"modules":[]}' });
  world.programs.on('npx', { argsInclude: 'react-native config', stdout: '{"dependencies":{}}' });
});

afterEach(async () => {
  for (const listener of listeners) (process as NodeJS.EventEmitter).off(CONFIG_LOAD, listener);
  await world.close();
});

function onConfigLoad(listener: () => void): void {
  listeners.push(listener);
  (process as NodeJS.EventEmitter).on(CONFIG_LOAD, listener);
}

function write(projectRoot: string, files: ProjectFiles): void {
  writeFiles(projectRoot, files);
}

async function hashes(projectRoot: string) {
  return hashesOf(await computeBaseFingerprint(projectRoot));
}

function hashesOf({ android, ios }: Awaited<ReturnType<typeof computeBaseFingerprint>>) {
  expect(android.hash, android.debugMessage).toMatch(HASH);
  expect(ios.hash, ios.debugMessage).toMatch(HASH);
  return { android: android.hash, ios: ios.hash };
}

/**
 * Takes the project's fingerprint now, unless the caller already has it, and after each edit says
 * which platforms' fingerprints the edit moved.
 */
async function watching(projectRoot: string, taken?: Awaited<ReturnType<typeof hashes>>) {
  let before = taken ?? (await hashes(projectRoot));
  return async (edit: ProjectFiles): Promise<string[]> => {
    write(projectRoot, edit);
    const after = await hashes(projectRoot);
    const moved = (['android', 'ios'] as const).filter((each) => after[each] !== before[each]);
    before = after;
    return moved;
  };
}

function reactNativeLinks(projectRoot: string, modules: string[]): void {
  const dependencies = Object.fromEntries(
    modules.map((name) => [
      name,
      {
        name,
        root: path.join(projectRoot, 'node_modules', name),
        platforms: { android: {}, ios: name.endsWith('android-only') ? null : {} },
      },
    ])
  );
  world.programs.on('npx', {
    argsInclude: 'react-native config',
    stdout: JSON.stringify({ dependencies }),
  });
}

function install(projectRoot: string, name: string, version: string): void {
  write(projectRoot, { [`node_modules/${name}/package.json`]: { name, version } });
}

describe('the fingerprint of an app', () => {
  it('the fingerprint of a known project is a pinned value', async () => {
    const project = world.project(PINNED_PROJECT);

    const { android, ios } = await computeBaseFingerprint(project);

    expect({ android: android.hash, ios: ios.hash, native: ios.nativeFingerprint }).toEqual({
      android: 'a067c443815d678ab7dbd35a9e4e3b62ff6ec2b7eb803af2e09255c94198cc5d',
      ios: '40c4b98aac9a3a96004cd5dca17c42e0b293ba4cf45713063a0c967f596c438f',
      native: 'b72ed2741e4603db7dd4465f87c1604bd395d0a1029efc5f52e2941a1ccf63e8',
    });
    expect(android.nativeFingerprint).toBe(ios.nativeFingerprint);
    expect(ios.preimage?.workflow).toBe('managed');
    expect(ios.preimage?.lockfiles).toEqual([
      { file: 'Gemfile.lock', digest: expect.stringMatching(HASH) },
    ]);
    expect(android.preimage?.lockfiles).toEqual([]);
  });

  it('the same project gives the same fingerprint wherever it is run', async () => {
    const files = { ...EXPO, 'app.json': appJson() };
    const project = world.project(files);
    // Two names of one folder in one environment, so both at once.
    const [first, dotted] = await Promise.all([hashes(project), hashes('.')]);

    expect(dotted, 'the root written as "."').toEqual(first);
    expect(await hashes(world.project(files)), 'a clean reinstall').toEqual(first);

    Object.assign(process.env, {
      NODE_ENV: 'development',
      npm_lifecycle_event: 'start',
      SHERLO_BUILD: 'off',
    });
    process.chdir(project);
    expect(await hashes('.'), "another command's environment").toEqual(first);
    const autolinking = world.programs.calls('npx').pop()!.env;
    expect(autolinking.NODE_ENV).toBe('production');
    expect(autolinking.SHERLO_BUILD).toBe('storybook');
    expect(autolinking.npm_lifecycle_event).toBeUndefined();

    const language = process.env.LANG;
    onConfigLoad(() => {
      process.env.LANG = 'set-by-a-config-load';
    });
    expect(await hashes(project), 'a config load that changes the environment').toEqual(first);
    expect(process.env.LANG).toBe(language);

    const enclosing = world.project({ '.gitignore': 'apps/\n' }, { git: true });
    const nested = path.join(enclosing, 'apps', 'bare');
    write(nested, { 'package.json': { name: 'bare' }, ...BARE });
    const untracked = await computeBaseFingerprint(nested);
    expect(untracked.ios.preimage?.workflow).toBe('bare');
  });

  it("the caller's environment is left as it was", async () => {
    const project = world.project(BARE);
    const machine = makeLiveAppBuilder(async () => {
      throw new Error('nothing should run');
    });
    process.env.NODE_ENV = 'development';
    process.env.SHERLO_BUILD = 'off';
    const before = { ...process.env };
    let hasAndroidSdk: Promise<boolean> | undefined;
    onConfigLoad(() => {
      hasAndroidSdk ??= machine.hasTool('android-sdk', project);
    });

    await Promise.all([hashes(project), hashes(project)]);

    expect(process.env).toEqual(before);
    expect(await hasAndroidSdk).toBe(true);

    onConfigLoad(() => {
      throw new Error('the config is broken');
    });
    const failed = await computeBaseFingerprint(project);
    expect(failed.ios.hash).toBeNull();
    expect(process.env).toEqual(before);
  });

  it('a native change moves only its own platform', async () => {
    const project = world.project(BARE);
    const gradle = BARE['android/app/build.gradle'] as string;
    const plist = BARE['ios/App/Info.plist'] as string;

    const rows: [string, ProjectFiles, string[]][] = [
      [
        'an iOS native file',
        { 'ios/App/Info.plist': plist.replace('>app<', '>renamed<') },
        ['ios'],
      ],
      [
        'only the CocoaPods version in Podfile.lock',
        { 'ios/Podfile.lock': 'PODS:\n  - boost (1.84.0)\n\nCOCOAPODS: 1.16.0\n' },
        [],
      ],
      ['a pod in Podfile.lock', { 'ios/Podfile.lock': 'PODS:\n  - boost (1.85.0)\n' }, ['ios']],
      ['Gemfile.lock', { 'Gemfile.lock': 'GEM\n  specs:\n    cocoapods (1.16.0)\n' }, ['ios']],
      [
        'an Android native file',
        { 'android/app/build.gradle': gradle.replace('com.example', 'com.renamed') },
        ['android'],
      ],
      ['a JavaScript lockfile', { 'yarn.lock': 'left-pad@2.0.0:\n  version "2.0.0"\n' }, []],
      ['a second JavaScript lockfile', { 'package-lock.json': { lockfileVersion: 3 } }, []],
      ['the Babel config', { 'babel.config.js': 'module.exports = { presets: [] };' }, []],
    ];

    const movedBy = await watching(project);
    for (const [label, edit, moved] of rows) {
      expect(await movedBy(edit), label).toEqual(moved);
    }
  });

  it('a version bump moves nothing and a real native change does', async () => {
    const bare = world.project(BARE);
    const gradle = BARE['android/app/build.gradle'] as string;
    const plist = BARE['ios/App/Info.plist'] as string;
    const movedInBare = await watching(bare);
    expect(
      await movedInBare({
        'package.json': { name: 'my-app', version: '2.0.0' },
        'android/app/build.gradle': gradle.replace('Code 1', 'Code 2').replace('1.0.0', '2.0.0'),
        'ios/App/Info.plist': plist.replace('<string>1<', '<string>2<'),
      }),
      'versions of a bare project'
    ).toEqual([]);
    expect(
      await movedInBare({
        'android/app/build.gradle': gradle.replace('com.example', 'com.new'),
      }),
      'applicationId'
    ).toEqual(['android']);

    reactNativeLinks(bare, ['maps', 'camera-android-only', SHERLO]);
    install(bare, 'maps', '1.2.0');
    install(bare, 'camera-android-only', '0.4.0');
    install(bare, SHERLO, '1.0.0');
    write(bare, { [`node_modules/${SHERLO}/ios/Sherlo.m`]: 'native code' });
    const linked = await computeBaseFingerprint(bare);
    expect(linked.ios.preimage?.autolinkedModules).toEqual([
      expect.stringMatching(/^@sherlo\/react-native-storybook@[0-9a-f]{16}$/),
      'maps@1.2.0',
    ]);
    expect(linked.android.preimage?.autolinkedModules).toContain('camera-android-only@0.4.0');

    const movedInLinked = await watching(bare, hashesOf(linked));
    const sherloVersion = { [`node_modules/${SHERLO}/package.json`]: { version: '1.1.0' } };
    expect(await movedInLinked(sherloVersion), 'a Sherlo release with no native change').toEqual(
      []
    );
    expect(
      await movedInLinked({ [`node_modules/${SHERLO}/ios/Sherlo.m`]: 'other native code' }),
      "Sherlo's native code"
    ).toEqual(['android', 'ios']);
    expect(
      await movedInLinked({ 'node_modules/maps/package.json': { version: '1.3.0' } }),
      "a native module's version"
    ).toEqual(['android', 'ios']);
    reactNativeLinks(bare, ['maps', SHERLO]);
    expect(await movedInLinked({}), 'the list of modules').toEqual(['android']);

    const expo = (changes: object = {}) => ({
      'app.json': appJson({
        version: '1.0.0',
        runtimeVersion: '1.0.0',
        android: { versionCode: 1 },
        ios: { buildNumber: '1' },
        ...changes,
      }),
    });
    const managed = world.project({ ...EXPO, ...expo() });
    const movedInExpo = await watching(managed);
    expect(
      await movedInExpo(
        expo({
          version: '2.0.0',
          runtimeVersion: '2.0.0',
          android: { versionCode: 2 },
          ios: { buildNumber: '2' },
        })
      ),
      'versions of an Expo project'
    ).toEqual([]);
    expect(
      await movedInExpo(expo({ android: { permissions: ['CAMERA'] } })),
      'the android key'
    ).toEqual(['android']);
    expect(
      await movedInExpo(expo({ android: { permissions: ['CAMERA'] }, ios: { bitcode: false } })),
      'the ios key'
    ).toEqual(['ios']);
    expect(await movedInExpo(expo({ name: 'renamed' })), 'a shared key').toEqual([
      'android',
      'ios',
    ]);

    world.programs.on('npx', {
      argsInclude: ['resolve', 'ios'],
      stdout: '{"modules":[{"packageName":"expo-haptics"}]}',
    });
    install(managed, 'expo-haptics', '14.0.0');
    expect((await computeBaseFingerprint(managed)).ios.preimage?.autolinkedModules).toEqual([
      'expo-haptics@14.0.0',
    ]);
  });

  it('generated native folders, files a build writes and SHERLO_BUILD move nothing', async () => {
    const generated = world.project(
      { 'app.json': appJson(), 'fingerprint.config.js': FINGERPRINT_CONFIG },
      { git: true }
    );
    const beforePrebuild = await hashes(generated);
    write(generated, {
      'android/app/build.gradle': 'android {}',
      'ios/Generated/Info.plist': '<dict/>',
    });
    expect(
      (await computeBaseFingerprint(generated)).android.preimage?.workflow,
      'native folders git does not track'
    ).toBe('managed');
    fs.rmSync(path.join(generated, 'android'), { recursive: true });
    fs.rmSync(path.join(generated, 'ios'), { recursive: true });
    expect(await hashes(generated), 'a prebuild then undone').toEqual(beforePrebuild);

    const project = world.project({
      ...BARE,
      'ios/App.xcworkspace/xcshareddata/swiftpm/Package.resolved': '{"pins":[]}',
    });
    reactNativeLinks(project, [SHERLO, MASKED_VIEW]);
    install(project, SHERLO, '1.0.0');
    install(project, MASKED_VIEW, '0.3.2');
    const maskedViewManifest = `node_modules/${MASKED_VIEW}/android/src/main/AndroidManifest.xml`;
    write(project, {
      [`node_modules/${SHERLO}/ios/Sherlo.m`]: 'native code',
      [`node_modules/${SHERLO}/android/Sherlo.kt`]: 'native code',
      [`node_modules/${MASKED_VIEW}/android/build.gradle`]: 'rewrites the manifest',
      [maskedViewManifest]: '<manifest package="masked"/>',
    });

    const movedByBuild = await watching(project);
    expect(
      await movedByBuild({
        'android/.kotlin/errors/errors.log': 'daemon died',
        'android/.gradle/8.10/checksums.lock': 'lock',
        'android/app/build/outputs/app-debug.apk': 'apk',
        'android/app/.cxx/Debug/build.ninja': 'ninja',
        'ios/Pods/Manifest.lock': 'PODS: []',
        'ios/build/generated/Provider.h': '// codegen',
        'ios/.xcode.env.local': 'export NODE_BINARY=node',
        'ios/App.xcodeproj/xcuserdata/me.xcuserdatad/list.plist': '<dict/>',
        'ios/App.xcworkspace/xcshareddata/IDEWorkspaceChecks.plist': '<dict/>',
        [`node_modules/${SHERLO}/android/.cxx/Debug/out`]: 'built',
        [`node_modules/${SHERLO}/ios/.DS_Store`]: 'finder',
        [maskedViewManifest]: '<manifest/>',
      })
    ).toEqual([]);
    expect(
      await movedByBuild({
        'ios/App.xcworkspace/xcshareddata/swiftpm/Package.resolved': '{"pins":[1]}',
      }),
      'a Swift package resolved again'
    ).toEqual(['ios']);

    process.env.SHERLO_BUILD = 'app-and-storybook';
    expect(await movedByBuild({}), 'SHERLO_BUILD').toEqual([]);
  });

  it('a project that cannot be fingerprinted says why', async () => {
    const project = world.project({
      ...EXPO,
      'package.json': { name: 'my-app', dependencies: { 'expo-crypto': '~1.0.0' } },
      'app.json': appJson({ extra: { apiKey: 'sk-live-customer-secret' } }),
    });
    const missing = await computeBaseFingerprint(project);
    for (const platform of ['android', 'ios'] as const) {
      expect(missing[platform]).toEqual({
        hash: null,
        debugMessage:
          'package.json declares "expo-crypto", which is not installed in node_modules; the native identity cannot be honestly computed until dependencies are installed.',
      });
    }

    // Installed one folder up, as a monorepo hoists it.
    install(world.root, 'expo-crypto', '1.0.0');
    world.programs.on('npx', { argsInclude: 'resolve', code: 1 });
    const computed = await computeBaseFingerprint(project);
    expect(computed.android.hash, 'autolinking that fails').toMatch(HASH);
    expect(computed.android.preimage?.autolinkedModules).toEqual([]);
    expect(computed.android.preimage?.nativeSources).toContainEqual({
      type: 'contents',
      id: 'expoConfig',
      hash: expect.any(String),
    });
    expect(JSON.stringify(computed)).not.toContain('sk-live-customer-secret');

    onConfigLoad(() => {
      throw new Error('the config is broken');
    });
    const failed = await computeBaseFingerprint(project);
    expect(failed.android).toEqual({
      hash: null,
      debugMessage: 'the fingerprint failed: the config is broken',
    });
  });
});
