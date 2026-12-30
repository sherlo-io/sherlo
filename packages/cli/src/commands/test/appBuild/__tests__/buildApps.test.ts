/**
 * `sherlo test` and `sherlo build` building the app on this machine: what is refused before any
 * build, what the local build cache serves, and what a person reads when a build fails. Gradle,
 * Xcode, CocoaPods, Java and Expo are faked programs; the builder that starts them is the real one.
 */
import fs from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  APP_EXTENSION_PRODUCT_TYPE,
  pbxprojWith,
} from '../../../../../../react-native-storybook/src/__tests__/xcodeProjectFixture';
import { APPLICATION_PRODUCT_TYPE } from '../../../../../../react-native-storybook/metro/xcodeProject';
import { openOutsideWorld, type OutsideWorld } from '../../../../__tests__/outsideWorld';
import { writeFiles, type ProjectFiles } from '../../../../__tests__/outsideWorld/project';
import type { BuildSettings } from '../../../../helpers';
import { type BaseFingerprints, installedVersionOf } from '../../../../helpers/fingerprint';
import { schemeXmlWith } from '../../../../seams/__tests__/xcodeSchemeFixture';
import { buildApps, changesSinceStoredBuild, type PlatformToBuild } from '..';

let world: OutsideWorld;
let projectRoot: string;
const realPlatform = Object.getOwnPropertyDescriptor(process, 'platform')!;

const setPlatform = (value: string) =>
  Object.defineProperty(process, 'platform', { ...realPlatform, value });

beforeEach(async () => {
  world = await openOutsideWorld();
  setPlatform('darwin');
});

afterEach(async () => {
  Object.defineProperty(process, 'platform', realPlatform);
  await world.close();
});

const APK_FOLDER = 'app/build/outputs/apk/release';

/** A project with both native folders, on a Mac that has every tool. */
function machine(files: ProjectFiles = {}, options: { git?: boolean } = {}) {
  projectRoot = world.project(
    { 'android/gradle.properties': '', 'ios/Podfile': '', ...files },
    { gradlew: true, ...options }
  );
  const javaHome = path.join(world.root, 'jdk');
  process.env.JAVA_HOME = javaHome;
  world.programs.placeIn(path.join(javaHome, 'bin'), 'java');
  world.programs.on('java', { stderr: 'openjdk version "17.0.1"' });
  world.programs.on('gradlew', {
    writes: [
      {
        path: `${APK_FOLDER}/output-metadata.json`,
        content: JSON.stringify({ elements: [{ outputFile: 'app-release.apk' }] }),
      },
      { path: `${APK_FOLDER}/app-release.apk`, content: 'apk' },
    ],
  });
  world.programs.on('pod');
  world.programs.on('xcodebuild');
  answerSchemes(['MyApp']);
  const products = path.join(world.root, 'products');
  writeFiles(products, { 'MyApp.app/main.jsbundle': 'bundle' });
  world.programs.on('xcodebuild', {
    argsInclude: '-showBuildSettings',
    stdout: JSON.stringify([
      {
        buildSettings: {
          WRAPPER_NAME: 'MyApp.app',
          TARGET_BUILD_DIR: products,
          PLATFORM_NAME: 'iphonesimulator',
        },
      },
    ]),
  });
}

function answerSchemes(schemes: string[], argsInclude: string[] = []) {
  world.programs.on('xcodebuild', {
    argsInclude: ['-list', ...argsInclude],
    stdout: JSON.stringify({ workspace: { schemes } }),
  });
}

/** The project files of an app target named MyApp, built by its own shared scheme. */
function xcodeProject(configurations: string[], schemes = ['MyApp']): ProjectFiles {
  return {
    'ios/App.xcodeproj/project.pbxproj': pbxprojWith([
      { name: 'MyApp', productType: APPLICATION_PRODUCT_TYPE, configurations },
      { name: 'Widget', productType: APP_EXTENSION_PRODUCT_TYPE, configurations },
    ]),
    ...Object.fromEntries(
      schemes.map((scheme) => [
        `ios/App.xcodeproj/xcshareddata/xcschemes/${scheme}.xcscheme`,
        schemeXmlWith([0], configurations[configurations.length - 1]),
      ])
    ),
  };
}

const fingerprintsOf = (hash: string | null): BaseFingerprints => {
  const one = hash ? { hash } : { hash: null, debugMessage: 'no fingerprint' };
  return { android: one, ios: one };
};

function build(
  platforms: (PlatformToBuild | 'android' | 'ios')[],
  {
    settings = {},
    hash = 'a'.repeat(64),
    cacheDirFlag,
  }: { settings?: BuildSettings; hash?: string | null; cacheDirFlag?: string } = {}
) {
  return world.run(() =>
    buildApps({
      projectRoot,
      toBuild: platforms.map((each) => (typeof each === 'string' ? { platform: each } : each)),
      settings,
      fingerprints: fingerprintsOf(hash),
      cacheDirFlag,
      command: 'test',
      storedPlatformRows: [],
    })
  );
}

const gradleBuilds = () =>
  world.programs.calls('gradlew').filter(({ args }) => args.includes('-I'));
const xcodeBuilds = () =>
  world.programs.calls('xcodebuild').filter(({ args }) => args[args.length - 1] === 'build');
const keptIn = (folder: string) => (fs.existsSync(folder) ? fs.readdirSync(folder).sort() : []);
const computersCache = () => path.join(world.home, 'Library/Caches/sherlo/build-cache');

describe('a machine that cannot build is refused before any build', () => {
  const refusals: [string, () => BuildSettings | void, RegExp][] = [
    [
      'iOS on a machine that is not a Mac',
      () => setPlatform('linux'),
      /iOS builds need macOS[\s\S]*`npx sherlo test --platform android` here and `npx sherlo test --platform ios` on a Mac/,
    ],
    [
      'no Xcode',
      () => world.programs.on('xcodebuild', { argsInclude: '-version', code: 1 }),
      /Xcode was not found[\s\S]*sudo xcode-select -s \/Applications\/Xcode\.app/,
    ],
    [
      'several schemes, none of them a pod, and none named',
      () => {
        writeFiles(projectRoot, { 'ios/Pods/Pods.xcodeproj/project.pbxproj': '' });
        answerSchemes(['amplitude-plugin', 'MyApp', 'MyAppStaging']);
        answerSchemes(['amplitude-plugin'], ['Pods.xcodeproj']);
      },
      /the workspace has MyApp and MyAppStaging\.\nName one in sherlo\.config\.json: "build": \{ "ios": \{ "scheme": "MyApp" \} \}/,
    ],
    [
      'an iOS configuration the app lacks',
      () => {
        writeFiles(projectRoot, xcodeProject(['DEV.DEBUG', 'DEV.RELEASE']));
        return { ios: { configuration: 'Release' } };
      },
      /Can't pick an iOS configuration: the app has no "Release"\. It has DEV\.DEBUG, DEV\.RELEASE\./,
    ],
    [
      'no Java',
      () => world.programs.on('java', { code: 1 }),
      /no Java was found\.\nInstall JDK 17 or newer, or point JAVA_HOME at one\./,
    ],
    [
      'a Java older than 17',
      () => world.programs.on('java', { stderr: 'openjdk version "11.0.2"' }),
      /Java 11 was found, and the build needs 17 or newer/,
    ],
    [
      'no Android SDK',
      () => {
        delete process.env.ANDROID_HOME;
      },
      /no Android SDK was found\.\nSet ANDROID_HOME, or add sdk\.dir to android\/local\.properties\./,
    ],
    [
      'product flavors and no build.android.task',
      () => {
        writeFiles(projectRoot, { 'android/app/build.gradle': 'android { productFlavors {} }' });
        world.programs.on('gradlew', {
          argsInclude: ':app:tasks',
          stdout: 'assembleDevRelease - Dev\nassembleProdRelease - Prod\n',
        });
      },
      /Set build\.android\.task[\s\S]*:app:assembleDevRelease\n\s*:app:assembleProdRelease/,
    ],
  ];

  it.each(refusals)('%s', async (_, spoil, refusal) => {
    machine();
    const settings = spoil() || {};

    // Android comes first and could often build: nothing starts until both platforms can.
    const { error } = await build(['android', 'ios'], { settings });

    expect(error?.message).toMatch(refusal);
    expect(gradleBuilds()).toHaveLength(0);
    expect(xcodeBuilds()).toHaveLength(0);
  });

  it('but not for a platform the project builds with its own command', async () => {
    machine();
    setPlatform('linux');
    delete process.env.ANDROID_HOME;
    delete process.env.JAVA_HOME;
    world.programs.on('java', { code: 1 });
    const own = (platform: string) => ({
      command: `echo "$STORYBOOK $SHERLO_BUILD" > ${platform}.env`,
      output: `${platform}.env`,
    });

    const { error, value } = await build(['android', 'ios'], {
      settings: { android: own('android'), ios: own('ios'), env: { STORYBOOK: 'on' } },
    });

    expect(error).toBeUndefined();
    expect(value?.madeBy).toEqual({ android: 'command', ios: 'command' });
    expect(fs.readFileSync(path.join(projectRoot, 'ios.env'), 'utf8')).toBe('on storybook\n');
    expect(world.programs.calls('java')).toHaveLength(0);
  });
});

describe('a native change makes a new build in the cache folder', () => {
  const places: [string, () => { flag?: string; folder: string }][] = [
    ["the computer's cache folder", () => ({ folder: computersCache() })],
    [
      'SHERLO_CACHE_DIR',
      () => {
        process.env.SHERLO_CACHE_DIR = path.join(world.root, 'ci-cache');
        return { folder: path.join(world.root, 'ci-cache/build-cache') };
      },
    ],
    [
      '--build-cache, over SHERLO_CACHE_DIR',
      () => {
        process.env.SHERLO_CACHE_DIR = path.join(world.root, 'ci-cache');
        const flag = path.join(world.root, 'flag-cache');
        return { flag, folder: flag };
      },
    ],
  ];

  it.each(places)('%s', async (_, place) => {
    machine();
    const { flag: cacheDirFlag, folder } = place();

    await build(['android'], { cacheDirFlag });
    await build(['android'], { cacheDirFlag, hash: 'b'.repeat(64) });

    expect(gradleBuilds()).toHaveLength(2);
    const builds = keptIn(folder);
    expect(builds).toHaveLength(2);
    expect(builds[0]).toMatch(/^android-a{64}-[0-9a-f]{12}-arm64-v8a-x86_64$/);
    expect(keptIn(path.join(folder, builds[0]))).toEqual(['app-release.apk']);
  });

  it('as does a changed build setting', async () => {
    machine();

    await build(['android']);
    await build(['android'], { settings: { env: { STORYBOOK: '1' } } });

    expect(gradleBuilds()).toHaveLength(2);
    expect(keptIn(computersCache())).toHaveLength(2);
  });
});

describe('a finished build is reused only when it can be trusted', () => {
  it('unchanged inputs reuse it, also on a rerun after a push that failed', async () => {
    machine();

    await build(['android', 'ios']);
    const rerun = await build(['android', 'ios']);

    expect(rerun.value?.madeBy).toEqual({ android: 'build-cache', ios: 'build-cache' });
    expect(rerun.value?.appBuildPaths.android).toContain(computersCache());
    expect(rerun.output).toContain('Reused from the local build cache');
    expect(gradleBuilds()).toHaveLength(1);
    expect(xcodeBuilds()).toHaveLength(1);
  });

  it('a pod install that rewrites a file keeps the build for the changed project too', async () => {
    machine({ 'ios/Podfile.lock': 'PODS: before\n' }, { git: true });
    world.programs.on('pod', { writes: [{ path: 'Podfile.lock', content: 'PODS: after\n' }] });

    const { output } = await build(['ios']);

    const warning =
      'Pod install changed files that git does not track. Commit them so the next run can reuse the iOS app build:';
    expect(output.split(warning)).toHaveLength(2);
    expect(output).toContain('ios/Podfile.lock');
    const hashes = keptIn(computersCache()).map((key) => key.split('-')[1]);
    expect(hashes).toHaveLength(2);

    const rerun = await build(['ios'], { hash: hashes.find((hash) => hash !== 'a'.repeat(64))! });
    expect(rerun.value?.madeBy).toEqual({ ios: 'build-cache' });
    expect(xcodeBuilds()).toHaveLength(1);
  });

  it('with no fingerprint every run builds fresh and keeps nothing', async () => {
    machine();

    await build(['android'], { hash: null });
    const rerun = await build(['android'], { hash: null });

    expect(rerun.value?.madeBy).toEqual({ android: 'compiled' });
    expect(gradleBuilds()).toHaveLength(2);
    expect(keptIn(computersCache())).toEqual([]);
  });

  it('a build made without the native module is not reused', async () => {
    const linking = (configuration: string, pod: string) => ({
      [`ios/Pods/Target Support Files/Pods-MyApp/Pods-MyApp.${configuration}.xcconfig`]: `OTHER_LDFLAGS = -l"${pod}"\n`,
    });
    // Sherlo is linked into Debug only, so the Release build lacks it.
    machine({
      ...xcodeProject(['Debug', 'Release']),
      ...linking('debug', 'sherlo-react-native-storybook'),
      ...linking('release', 'other'),
    });

    const first = await build(['ios']);
    await build(['ios']);
    expect(first.value?.iosConfiguration).toBe('Release');
    expect(xcodeBuilds()).toHaveLength(2);

    writeFiles(projectRoot, linking('release', 'sherlo-react-native-storybook'));
    await build(['ios']);
    await build(['ios']);

    expect(xcodeBuilds()).toHaveLength(3);
    expect(keptIn(computersCache()).filter((key) => key.endsWith('-sherlo'))).toHaveLength(1);
  });
});

describe('expo prebuild runs only when native folders are missing', () => {
  it.each([
    { folder: 'missing', prebuilds: 1 },
    { folder: 'there', prebuilds: 0 },
  ])('an Expo app with the ios folder $folder', async ({ folder, prebuilds }) => {
    machine({ 'package.json': { dependencies: { expo: '54.0.0' } } });
    const iosFolder = path.join(projectRoot, 'ios');
    if (folder === 'missing') fs.rmSync(iosFolder, { recursive: true });
    world.programs.on('npx', {
      argsInclude: 'expo prebuild --platform ios --no-install',
      writes: [{ path: 'ios/Podfile', content: '' }],
    });

    const { error, output } = await build(['ios']);

    expect(error).toBeUndefined();
    expect(world.programs.calls('npx')).toHaveLength(prebuilds);
    expect(xcodeBuilds()).toHaveLength(1);
    // A folder made for the build is taken away again; a folder that was there stays.
    expect(fs.existsSync(iosFolder)).toBe(folder === 'there');
    expect(output).not.toContain('Pod install changed files');
  });
});

describe('build.parallel', () => {
  it.each([
    { parallel: false, iosStartsAfterAndroidEnds: true },
    { parallel: true, iosStartsAfterAndroidEnds: false },
  ])('$parallel builds in the expected order', async ({ parallel, iosStartsAfterAndroidEnds }) => {
    machine();
    const settings: BuildSettings = {
      parallel,
      android: {
        command: 'echo android-start >> order; sleep 0.3; echo android-end >> order',
        output: 'order',
      },
      ios: { command: 'echo ios-start >> order', output: 'order' },
    };

    await build(['android', 'ios'], { settings });

    const order = fs.readFileSync(path.join(projectRoot, 'order'), 'utf8').split('\n');
    expect(order.indexOf('ios-start') > order.indexOf('android-end')).toBe(
      iosStartsAfterAndroidEnds
    );
  });
});

/** A build of the Android app, then the iOS one, that says what changed in Android. */
function buildAfterChanges(
  changesSince: Awaited<ReturnType<typeof changesSinceStoredBuild>>,
  settings: BuildSettings = {}
) {
  const why = { reason: 'native-changed' as const, storedBuildIndex: 12, ...changesSince };
  return build([{ platform: 'android', why }, 'ios'], { settings });
}

it('a failed build shows the log tail, exits 2 and goes no further', async () => {
  machine();
  world.programs.on('gradlew', { code: 1, stdout: 'FAILURE: Build failed with an exception.\n' });

  const { exitCode, output } = await buildAfterChanges({
    changesSince: {
      storedBuildIndex: 12,
      changes: [{ change: 'changed', file: 'android/app/build.gradle' }],
    },
  });

  expect(exitCode).toBe(2);
  expect(output).toContain('.sherlo/build-android.log');
  const tailAt = output.indexOf('FAILURE: Build failed with an exception.');
  expect(output.indexOf('android/app/build.gradle')).toBeGreaterThan(-1);
  expect(tailAt).toBeGreaterThan(output.indexOf('android/app/build.gradle'));
  expect(xcodeBuilds()).toHaveLength(0);
  expect(keptIn(computersCache())).toEqual([]);
});

describe('the native changes since the last build are named', () => {
  type Compared = Parameters<typeof changesSinceStoredBuild>[0];
  const run = (overrides: object) =>
    ({
      workflow: 'bare',
      nativeSources: [],
      lockfiles: [],
      autolinkedModules: [],
      ...overrides,
    }) as unknown as Compared['fingerprintPreimage'];
  const stored = (overrides: object = {}) =>
    ({ buildIndex: 12, sources: [], modules: [], ...overrides }) as Compared['storedBase'];

  const SHERLO = '@sherlo/react-native-storybook';
  /** The version the fingerprint reads off an installed copy of the SDK. */
  const installedSherlo = (folder: string, version: string) => {
    const at = path.join(world.root, folder);
    writeFiles(at, { 'ios/Sherlo.m': 'native code', 'package.json': { version } });
    return installedVersionOf(SHERLO, at);
  };

  const lists: [string, () => Omit<Compared, 'projectRoot'>, string[]][] = [
    [
      'added, changed and removed',
      () => ({
        storedBase: stored({
          sources: [{ path: 'app.json', hash: 'old', kind: 'file' }],
          modules: [
            { name: 'react-native-maps', version: '1.2.0' },
            { name: 'react-native-svg', version: '15.0.0' },
          ],
        }),
        fingerprintPreimage: run({
          nativeSources: [{ type: 'file', id: 'app.json', hash: 'new' }],
          lockfiles: [{ file: 'yarn.lock', digest: 'lock' }],
          autolinkedModules: ['react-native-svg@15.1.0'],
        }),
      }),
      [
        '~ app.json',
        '+ yarn.lock',
        '- react-native-maps 1.2.0',
        '~ react-native-svg 15.0.0 → 15.1.0',
      ],
    ],
    [
      'no JS-only Sherlo update',
      () => ({
        storedBase: stored({
          modules: [{ name: SHERLO, version: installedSherlo('before', '1.0.0') }],
        }),
        fingerprintPreimage: run({
          autolinkedModules: [`${SHERLO}@${installedSherlo('after', '1.1.0')}`],
        }),
      }),
      [],
    ],
    [
      'eight at most',
      () => ({
        storedBase: stored(),
        fingerprintPreimage: run({
          lockfiles: Array.from({ length: 11 }, (_, index) => ({
            file: `lock-${String(index).padStart(2, '0')}`,
            digest: 'new',
          })),
        }),
      }),
      [...Array.from({ length: 8 }, (_, index) => `+ lock-0${index}`), 'and 3 more'],
    ],
    [
      'the file inside a native folder',
      () => {
        writeFiles(projectRoot, { 'android/app/build.gradle': 'changed' });
        return {
          storedBase: stored({
            sources: [
              {
                path: 'android',
                hash: 'old',
                kind: 'dir',
                files: [{ path: 'android/app/build.gradle', hash: 'old' }],
              },
            ],
          }),
          fingerprintPreimage: run({
            nativeSources: [{ type: 'dir', id: 'android', hash: 'new' }],
          }),
        };
      },
      ['+ android/gradle.properties', '~ android/app/build.gradle'],
    ],
    [
      'a folder stored without its files',
      () => ({
        storedBase: stored({ sources: [{ path: 'ios', hash: 'old', kind: 'dir' }] }),
        fingerprintPreimage: run({ nativeSources: [{ type: 'dir', id: 'ios', hash: 'new' }] }),
      }),
      ['~ ios'],
    ],
    ['nothing stored', () => ({ storedBase: undefined, fingerprintPreimage: run({}) }), []],
  ];

  it.each(lists)('%s', async (_, inputs, lines) => {
    machine();

    const changes = await changesSinceStoredBuild({ ...inputs(), projectRoot });
    // The list prints for a failed build; the project's own command fails fastest.
    const { output } = await buildAfterChanges(changes, {
      android: { command: 'exit 1', output: 'none' },
      ios: { command: 'exit 1', output: 'none' },
    });

    const listed = output
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => /^([~+-] |and \d+ more)/.test(line));
    expect(listed.sort()).toEqual([...lines].sort());
  });
});

it("the CLI's ignore file keeps the scenes, and a person's own lines stay", async () => {
  machine();
  const gitignore = path.join(projectRoot, '.sherlo/.gitignore');
  const own = '*\n!.gitignore\n!data.json\n!/scenes/\n!/scenes/**\n';

  // Without a scenes folder the file says nothing of scenes, and a person's own is left alone.
  await build(['android']);
  expect(fs.readFileSync(gitignore, 'utf8')).toBe('*\n!.gitignore\n!data.json\n');
  fs.writeFileSync(gitignore, '*\n!mine\n');
  await build(['android'], { hash: 'a'.repeat(64) });
  expect(fs.readFileSync(gitignore, 'utf8')).toBe('*\n!mine\n');

  fs.mkdirSync(path.join(projectRoot, '.sherlo/scenes'));
  fs.rmSync(gitignore);
  await build(['android'], { hash: 'b'.repeat(64) });
  expect(fs.readFileSync(gitignore, 'utf8')).toBe(own);

  // What Sherlo laid before there were scenes is brought over.
  for (const [index, earlier] of ['*\n', '*\r\n!.gitignore\r\n!data.json\r\n'].entries()) {
    fs.writeFileSync(gitignore, earlier);
    await build(['android'], { hash: `${index}`.repeat(64) });
    expect(fs.readFileSync(gitignore, 'utf8')).toBe(own);
  }

  // A changed one that says nothing of scenes gets the lines that keep them; one that does is left.
  for (const [index, [changed, after]] of [
    ['*\n!notes.md', '*\n!notes.md\n!/scenes/\n!/scenes/**\n'],
    ['*\n# no scenes in git\n', '*\n# no scenes in git\n'],
  ].entries()) {
    fs.writeFileSync(gitignore, changed);
    await build(['android'], { hash: `${index + 2}`.repeat(64) });
    expect(fs.readFileSync(gitignore, 'utf8')).toBe(after);
  }
});
