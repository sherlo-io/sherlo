/**
 * The base a later push sends only JavaScript against: which app builds can be one, and what is
 * kept about it. Each app is a real one on disk and is read for real; only the programs the
 * fingerprint starts are faked.
 */
import { execFileSync } from 'child_process';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openOutsideWorld, type OutsideWorld } from '../../../__tests__/outsideWorld';
import { writeFiles, type ProjectFiles } from '../../../__tests__/outsideWorld/project';
import { defaultEmbeddedBundlePath, registerBase } from '../../../commands/test';
import { buildAxmlWithMetaData } from '../../../seams/__tests__/support/axmlManifest';

type Platform = 'android' | 'ios';
type BuildType = 'preview' | 'development';

let world: OutsideWorld;
let projectRoot: string;
let built = 0;

beforeEach(async () => {
  world = await openOutsideWorld();
  world.programs.on('npx', { argsInclude: 'resolve', stdout: '{"modules":[]}' });
  world.programs.on('npx', { argsInclude: 'react-native config', stdout: '{"dependencies":{}}' });
  projectRoot = world.project({
    // Keeps the fingerprint from starting React Native's own autolinking, not installed here.
    'fingerprint.config.js': 'module.exports = { useRNCoreAutolinkingFromExpo: true };',
    'package.json': { name: 'app' },
    'android/app/build.gradle': 'android { signingConfigs { storePassword "hunter2" } }\n',
    'ios/Podfile.lock': 'PODS:\n  - boost (1.84.0)\n',
    'yarn.lock': 'left-pad@1.0.0:\n  version "1.0.0"\n',
  });
});

afterEach(async () => {
  await world.close();
});

/** An app build whose JS bundle lies where React Native puts it, unless `bundleAt` says else. */
function app(
  platform: Platform,
  {
    bundle = 'var app = 1;',
    bundleAt = defaultEmbeddedBundlePath(platform),
    expoUpdates = false,
  } = {}
): string {
  const folder = path.join(world.root, `${++built}`, platform === 'ios' ? 'Demo.app' : 'apk');
  const updates: ProjectFiles =
    platform === 'ios'
      ? { 'Expo.plist': `<dict><key>EXUpdatesEnabled</key><${expoUpdates}/></dict>` }
      : {
          'AndroidManifest.xml': buildAxmlWithMetaData([
            { name: 'expo.modules.updates.ENABLED', valueBoolean: expoUpdates },
          ]),
        };
  writeFiles(folder, { [bundleAt]: bundle, ...updates });
  if (platform === 'ios') return folder;

  const apk = `${folder}.apk`;
  execFileSync('zip', ['-q', '-r', apk, '.'], { cwd: folder });
  return apk;
}

function register(platform: Platform, binaryPath: string, buildType: BuildType = 'preview') {
  return world.run(() =>
    registerBase({
      binaryPath,
      platform,
      projectRoot,
      bundlePath: defaultEmbeddedBundlePath(platform),
      buildType,
    })
  );
}

describe('the base of a JavaScript-only push', () => {
  it('a project that cannot send JS only says why', async () => {
    const indexed = 'var map = {"magicMapping": 1};';
    const elsewhere = { bundleAt: 'custom.jsbundle' };
    const refused: [string, Platform, object, BuildType, string][] = [
      [
        'expo-updates',
        'android',
        { expoUpdates: true },
        'preview',
        'Staged uploads are not supported on Android when expo-updates is enabled.',
      ],
      [
        'RAM bundle',
        'android',
        { bundle: indexed },
        'preview',
        'RAM/indexed bundle format detected.',
      ],
      [
        'RAM bundle on iOS',
        'ios',
        { bundle: indexed },
        'preview',
        'RAM/indexed bundle format detected.',
      ],
      [
        'debug build',
        'ios',
        elsewhere,
        'development',
        'Debug builds without an embedded JS bundle cannot be staged.',
      ],
      [
        'custom bundle name',
        'android',
        elsewhere,
        'preview',
        'No embedded bundle found at the default path.',
      ],
    ];

    for (const [name, platform, options, buildType, reason] of refused) {
      const run = await register(platform, app(platform, options), buildType);

      expect(run.value, name).toMatchObject({
        registered: false,
        notStageableReason: expect.stringContaining(reason),
      });
      expect(run.output, name).toContain(`Staged uploads unavailable - ${reason}`);
    }

    // On iOS expo-updates takes nothing away.
    const ios = await register('ios', app('ios', { expoUpdates: true }));
    expect(ios.value).toMatchObject({ registered: true });

    writeFiles(projectRoot, {
      'package.json': { name: 'app', dependencies: { 'left-pad': '1.0.0' } },
    });
    const uninstalled = await register('android', app('android'));
    expect(uninstalled.value).toMatchObject({ registered: false });
    expect(uninstalled.value!.notStageableReason).toContain('left-pad');
    expect(uninstalled.output).toContain('Staged uploads unavailable - ');
    expect(uninstalled.output).toContain('left-pad');
  });

  it("a registered base takes the platform's default bundle path", async () => {
    for (const [platform, bundlePath] of [
      ['android', 'assets/index.android.bundle'],
      ['ios', 'main.jsbundle'],
    ] as const) {
      const run = await register(platform, app(platform, { bundleAt: bundlePath }));

      expect(defaultEmbeddedBundlePath(platform)).toBe(bundlePath);
      expect(run.value, platform).toMatchObject({
        registered: true,
        baseFingerprint: expect.stringMatching(/^[0-9a-f]{64}$/),
        gateMetadata: { hasEmbeddedBundle: true },
      });
    }
  });

  it('registering keeps stdout clean and sends no file contents', async () => {
    const run = await register('android', app('android'));

    expect(run.output).toBe('');
    const { sources, modules } = run.value!.sourceList!;
    expect(sources.map((source) => source.path)).toContain('android');
    // A path with a hash, and for a folder its files the same way: nothing that could hold contents.
    for (const source of sources) {
      expect(Object.keys(source).sort(), source.path).toEqual(
        source.files ? ['files', 'hash', 'kind', 'path'] : ['hash', 'kind', 'path']
      );
      for (const file of source.files ?? []) {
        expect(Object.keys(file).sort(), file.path).toEqual(['hash', 'path']);
      }
    }
    expect(JSON.stringify({ sources, modules })).not.toContain('hunter2');
  });
});
