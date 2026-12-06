/**
 * Tests for phoneSidesOf: the phone sides a push uploads, built from the project's own files and
 * its installed SDK package, and replaced by its reason - never failing the push - when an input is
 * missing. An app whose files name no id is read for it in the app build the push holds, else in
 * the one the local build cache keeps; an APK is answered by `unzip -p`, and nothing else runs.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cacheKeyOf } from '../../commands/test/appBuild/appBuildCacheKeys';
import { buildAxmlWithMetaData } from '../fingerprint/__tests__/support/axmlManifest';

const mocks = vi.hoisted(() => ({ runShellCommand: vi.fn() }));
vi.mock('../runShellCommand', () => ({ default: mocks.runShellCommand }));

import { appBuildThePushHolds, phoneSidesOf } from '../phoneSidesOf';

const FINGERPRINTS: any = {
  android: { hash: 'a', preimage: { autolinkedModules: ['react-native-svg@15.0.0'] } },
  ios: { hash: 'i', preimage: { autolinkedModules: ['@sherlo/react-native-storybook@3.6.0'] } },
};

/** The folders, inside the project, the local build cache keeps this push's app builds in. */
const CACHE_FOLDERS: Record<'android' | 'ios', string> = {
  ios: `build-cache/${cacheKeyOf({ baseFingerprint: FINGERPRINTS.ios.hash, platform: 'ios', settings: {}, linksSherlo: true })}`,
  android: `build-cache/${cacheKeyOf({ baseFingerprint: FINGERPRINTS.android.hash, platform: 'android', settings: {} })}`,
};

let projectRoot: string;
/** The push's params: its project, and a local build cache of its own inside it. */
let commandParams: { projectRoot: string; buildCache: string };

/**
 * The phone sides as a push asks for them: the app builds it holds named first, from the ones it
 * built (none on the staged road) and else the local build cache's twins.
 */
async function phoneSidesOfThePush(
  platforms: Array<'android' | 'ios'>,
  built?: Partial<Record<'android' | 'ios', string>>
) {
  const heldAppBuildOf = appBuildThePushHolds(commandParams, FINGERPRINTS, built);
  return phoneSidesOf(commandParams, platforms, heldAppBuildOf);
}

/**
 * A staged push, which built nothing (every platform is on its stored app build), holds the cache
 * `twins` and reads each platform's id, `com.anonymous.acme`, from them.
 */
async function expectTheStagedPushReads(twins: Record<'android' | 'ios', string>): Promise<void> {
  const heldAppBuildOf = appBuildThePushHolds(commandParams, FINGERPRINTS);
  const phoneSides = await phoneSidesOf(commandParams, ['android', 'ios'], heldAppBuildOf);

  expect({ android: heldAppBuildOf('android'), ios: heldAppBuildOf('ios') }).toEqual(twins);
  expect(phoneSides.ios).toMatchObject({ app: { bundleIdentifier: 'com.anonymous.acme' } });
  expect(phoneSides.android).toMatchObject({ app: { packageName: 'com.anonymous.acme' } });
}

function write(file: string, content: string): void {
  fs.mkdirSync(path.dirname(path.join(projectRoot, file)), { recursive: true });
  fs.writeFileSync(path.join(projectRoot, file), content);
}

/** An app that names both ids, with the SDK installed and carrying its core file. */
function layProject({ withCore }: { withCore: boolean }): void {
  write(
    'app.json',
    JSON.stringify({
      expo: { ios: { bundleIdentifier: 'io.acme.app' }, android: { package: 'io.acme.app' } },
    })
  );
  const sdk = 'node_modules/@sherlo/react-native-storybook';
  write(
    `${sdk}/package.json`,
    JSON.stringify({ name: '@sherlo/react-native-storybook', version: '3.6.0', main: 'index.js' })
  );
  write(`${sdk}/index.js`, '');
  if (withCore) {
    write(`${sdk}/ios/Resources/assets/sherlo-core.js`, '// sherlo-core ios');
    write(`${sdk}/android/src/main/assets/sherlo-core.js`, '// sherlo-core android');
  }
}

/**
 * An iOS app folder and an APK laid in the project's folders, both named `appId` (or naming no id
 * when it is undefined); returns their paths.
 */
function layBuiltApps(
  folders: Record<'android' | 'ios', string>,
  appId: string | undefined
): Record<'android' | 'ios', string> {
  const idEntry = appId ? `<key>CFBundleIdentifier</key><string>${appId}</string>` : '';
  write(`${folders.ios}/Acme.app/Info.plist`, `<plist><dict>${idEntry}</dict></plist>`);
  write(`${folders.android}/app-release.apk`, 'an apk');
  mocks.runShellCommand.mockImplementation(async ({ command }: { command: string }) => {
    if (appId && command.startsWith('unzip -p') && command.endsWith('"AndroidManifest.xml"')) {
      return buildAxmlWithMetaData([], { packageName: appId });
    }
    throw new Error('no shell in test');
  });
  return {
    ios: path.join(projectRoot, folders.ios, 'Acme.app'),
    android: path.join(projectRoot, folders.android, 'app-release.apk'),
  };
}

/**
 * The app builds the local build cache keeps for this push's fingerprints, named `appId`: an iOS
 * app folder whose pods link Sherlo, and an APK.
 */
function layCachedAppBuilds(appId: string): Record<'android' | 'ios', string> {
  return layBuiltApps(CACHE_FOLDERS, appId);
}

/** An app whose config names no app id and which has no native folders (Expo's default template). */
function layProjectNamingNoId(): void {
  layProject({ withCore: true });
  write('app.json', JSON.stringify({ expo: { name: 'acme', slug: 'acme' } }));
}

beforeEach(() => {
  projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'phone-sides-'));
  commandParams = { projectRoot, buildCache: path.join(projectRoot, 'build-cache') };
  mocks.runShellCommand.mockReset().mockRejectedValue(new Error('no shell in test'));
});

afterEach(() => {
  fs.rmSync(projectRoot, { recursive: true, force: true });
});

describe('the phone sides of a push', () => {
  it('a push passes a phone side for each platform it uploads', async () => {
    layProject({ withCore: true });

    const phoneSides = await phoneSidesOfThePush(['android', 'ios']);

    expect(phoneSides.ios).toMatchObject({
      platform: 'ios',
      app: { bundleIdentifier: 'io.acme.app' },
      core: { fileName: 'sherlo-core.js', source: '// sherlo-core ios' },
    });
    expect(phoneSides.android).toMatchObject({
      platform: 'android',
      app: { packageName: 'io.acme.app' },
      core: { source: '// sherlo-core android' },
    });
  });

  it('a push whose SDK core file is missing still pushes, with no phone side and the reason', async () => {
    layProject({ withCore: false });

    expect(await phoneSidesOfThePush(['android', 'ios'])).toEqual({
      android: { phoneSideMissing: 'no-core-file' },
      ios: { phoneSideMissing: 'no-core-file' },
    });
  });

  it('every way a platform ends leaves either its phone side or the reason it has none', async () => {
    const iosEnd = async (appBuildPaths?: { ios: string }) =>
      (await phoneSidesOfThePush(['ios'], appBuildPaths)).ios;

    layProject({ withCore: false });
    const noCore = await iosEnd();
    layProject({ withCore: true });
    const named = await iosEnd();
    layProjectNamingNoId();
    const notBuilt = await iosEnd();
    const { ios } = layBuiltApps({ ios: 'ios-build', android: 'android-build' }, undefined);
    const builtWithNoId = await iosEnd({ ios });

    expect(noCore).toEqual({ phoneSideMissing: 'no-core-file' });
    expect(named).toMatchObject({ app: { bundleIdentifier: 'io.acme.app' } });
    expect(notBuilt).toEqual({ phoneSideMissing: 'no-built-app' });
    expect(builtWithNoId).toEqual({ phoneSideMissing: 'no-app-id' });
  });

  it('a platform whose app id is unknown gets no phone side while the other keeps its own', async () => {
    layProject({ withCore: true });
    write('app.json', JSON.stringify({ expo: { ios: { bundleIdentifier: 'io.acme.app' } } }));

    const phoneSides = await phoneSidesOfThePush(['android', 'ios']);

    expect(phoneSides.android).toEqual({ phoneSideMissing: 'no-built-app' });
    expect(phoneSides.ios).toMatchObject({ app: { bundleIdentifier: 'io.acme.app' } });
  });

  it('a platform with no id in its config and an empty build cache gets its phone side from the built app the push holds', async () => {
    layProjectNamingNoId();
    const appBuildPaths = layBuiltApps({ ios: 'ios-build', android: 'android-build' }, 'com.acme');

    const phoneSides = await phoneSidesOfThePush(['android', 'ios'], appBuildPaths);

    expect(phoneSides.ios).toMatchObject({ app: { bundleIdentifier: 'com.acme' } });
    expect(phoneSides.android).toMatchObject({ app: { packageName: 'com.acme' } });
  });

  it('a platform that gets no phone side is handed on with the reason, and no platform is dropped silently', async () => {
    layProjectNamingNoId();
    // The iOS app this push built names no id; the Android one keeps its stored app build, which
    // was never built on this machine.
    const { ios } = layBuiltApps({ ios: 'ios-build', android: 'android-build' }, undefined);

    const phoneSides = await phoneSidesOfThePush(['android', 'ios'], { ios });

    expect(phoneSides).toEqual({
      android: { phoneSideMissing: 'no-built-app' },
      ios: { phoneSideMissing: 'no-app-id' },
    });
  });

  it('an app whose config names no app id and has no native folders still gets a phone side for each platform', async () => {
    layProjectNamingNoId();
    layCachedAppBuilds('com.anonymous.acme');

    const phoneSides = await phoneSidesOfThePush(['android', 'ios']);

    expect(phoneSides.ios).toMatchObject({ app: { bundleIdentifier: 'com.anonymous.acme' } });
    expect(phoneSides.android).toMatchObject({ app: { packageName: 'com.anonymous.acme' } });
  });

  it("an id named in the app's config still wins over the built app's id", async () => {
    layProject({ withCore: true });
    layCachedAppBuilds('com.anonymous.acme');

    const phoneSides = await phoneSidesOfThePush(['android', 'ios']);

    expect(phoneSides.ios).toMatchObject({ app: { bundleIdentifier: 'io.acme.app' } });
    expect(phoneSides.android).toMatchObject({ app: { packageName: 'io.acme.app' } });
  });

  it('a staged push of an app whose config names no id gets its phone side from the built app the push holds, for Android and for iOS', async () => {
    layProjectNamingNoId();
    const twins = layCachedAppBuilds('com.anonymous.acme');

    await expectTheStagedPushReads(twins);
  });

  it('a staged push that truly holds no built app sends the reason, and the reason is the true one', async () => {
    layProjectNamingNoId();
    const withNoCacheFolder = await phoneSidesOfThePush(['android', 'ios']);
    // The cache's folders are there, and hold something that is no app build.
    write(`${CACHE_FOLDERS.android}/build.log`, 'gradle output');
    write(`${CACHE_FOLDERS.ios}/build.log`, 'xcodebuild output');
    const withOnlyOtherFiles = await phoneSidesOfThePush(['android', 'ios']);

    const noBuiltApp = { phoneSideMissing: 'no-built-app' };
    expect(withNoCacheFolder).toEqual({ android: noBuiltApp, ios: noBuiltApp });
    expect(withOnlyOtherFiles).toEqual({ android: noBuiltApp, ios: noBuiltApp });
  });

  it('the cache twin is found by what the file is, never by being the first file in the folder', async () => {
    layProjectNamingNoId();
    // Each name sorts before the app build's, so a folder read in name order meets it first.
    write(`${CACHE_FOLDERS.android}/0-notes.txt`, 'notes');
    write(`${CACHE_FOLDERS.ios}/0-notes.txt`, 'notes');
    const twins = layCachedAppBuilds('com.anonymous.acme');

    await expectTheStagedPushReads(twins);
  });
});
