/**
 * Tests for phoneSidesOf: the phone sides a push uploads, built from the project's own files and
 * its installed SDK package, and left out - never failing the push - when an input is missing. An
 * app whose files name no id is read for it in the app build the local build cache keeps; the APK
 * there is answered by `unzip -p`, and nothing else runs.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cacheKeyOf } from '../../commands/test/appBuild/appBuildCacheKeys';
import { buildAxmlWithMetaData } from '../fingerprint/__tests__/support/axmlManifest';

const mocks = vi.hoisted(() => ({ runShellCommand: vi.fn() }));
vi.mock('../runShellCommand', () => ({ default: mocks.runShellCommand }));

import { phoneSidesOf } from '../phoneSidesOf';

const FINGERPRINTS: any = {
  android: { hash: 'a', preimage: { autolinkedModules: ['react-native-svg@15.0.0'] } },
  ios: { hash: 'i', preimage: { autolinkedModules: ['@sherlo/react-native-storybook@3.6.0'] } },
};

let projectRoot: string;
/** The push's params: its project, and a local build cache of its own inside it. */
let commandParams: { projectRoot: string; buildCache: string };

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
 * The app builds the local build cache keeps for this push's fingerprints, named `appId`: an iOS
 * app folder whose pods link Sherlo, and an APK.
 */
function layCachedAppBuilds(appId: string): void {
  const keyOf = (platform: 'android' | 'ios', linksSherlo?: boolean): string =>
    cacheKeyOf({
      baseFingerprint: FINGERPRINTS[platform].hash,
      platform,
      settings: {},
      linksSherlo,
    });
  write(
    `build-cache/${keyOf('ios', true)}/Acme.app/Info.plist`,
    `<plist><dict><key>CFBundleIdentifier</key><string>${appId}</string></dict></plist>`
  );
  write(`build-cache/${keyOf('android')}/app-release.apk`, 'an apk');
  mocks.runShellCommand.mockImplementation(async ({ command }: { command: string }) => {
    if (command.startsWith('unzip -p') && command.endsWith('"AndroidManifest.xml"')) {
      return buildAxmlWithMetaData([], { packageName: appId });
    }
    throw new Error('no shell in test');
  });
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

    const phoneSides = await phoneSidesOf(commandParams, ['android', 'ios'], FINGERPRINTS);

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

  it('a push whose SDK core file is missing still pushes, with no phone side', async () => {
    layProject({ withCore: false });

    expect(await phoneSidesOf(commandParams, ['android', 'ios'], FINGERPRINTS)).toEqual({});
  });

  it('a platform whose app id is unknown gets no phone side while the other keeps its own', async () => {
    layProject({ withCore: true });
    write('app.json', JSON.stringify({ expo: { ios: { bundleIdentifier: 'io.acme.app' } } }));

    const phoneSides = await phoneSidesOf(commandParams, ['android', 'ios'], FINGERPRINTS);

    expect(Object.keys(phoneSides)).toEqual(['ios']);
  });

  it('an app whose config names no app id and has no native folders still gets a phone side for each platform', async () => {
    layProject({ withCore: true });
    write('app.json', JSON.stringify({ expo: { name: 'acme', slug: 'acme' } }));
    layCachedAppBuilds('com.anonymous.acme');

    const phoneSides = await phoneSidesOf(commandParams, ['android', 'ios'], FINGERPRINTS);

    expect(phoneSides.ios).toMatchObject({ app: { bundleIdentifier: 'com.anonymous.acme' } });
    expect(phoneSides.android).toMatchObject({ app: { packageName: 'com.anonymous.acme' } });
  });

  it("an id named in the app's config still wins over the built app's id", async () => {
    layProject({ withCore: true });
    layCachedAppBuilds('com.anonymous.acme');

    const phoneSides = await phoneSidesOf(commandParams, ['android', 'ios'], FINGERPRINTS);

    expect(phoneSides.ios).toMatchObject({ app: { bundleIdentifier: 'io.acme.app' } });
    expect(phoneSides.android).toMatchObject({ app: { packageName: 'io.acme.app' } });
  });
});
