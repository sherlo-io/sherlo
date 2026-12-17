/**
 * The kept bundles of `sherlo bundle --keep-bundles` (../keptBundle): the key, and how a folder is
 * kept and taken. Real files in a temporary folder. The command's own road, with its bundler, is
 * in ./bundle.test.ts.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  assetsDirName,
  bundleFileName,
  moduleManifestFileName,
  sidecarFileName,
} from '../../test/bundleSidecar';
import { keepBundle, keptBundleKey, takeKeptBundle, type KeptBundleKey } from '../keptBundle';

let root: string;
let projectRoot: string;
let storeDir: string;
let cliEntry: string;

function write(fullPath: string, text: string) {
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, text);
}

function keyNow(): KeptBundleKey {
  const key = keptBundleKey({
    projectRoot,
    platform: 'android',
    buildSettings: {},
    leaveOut: [],
    cliEntry,
  });
  if (!key) throw new Error('Expected a key');
  return key;
}

/** An `--out` folder as `sherlo bundle` leaves it for android, its bundle holding `bundleText`. */
function outFolder(name: string, bundleText = 'var __BUNDLE__;\n'): string {
  const out = path.join(root, name);
  write(path.join(out, bundleFileName('android')), bundleText);
  write(path.join(out, assetsDirName('android'), 'drawable-mdpi', 'logo.png'), 'png');
  write(path.join(out, moduleManifestFileName('android')), '{}');
  write(path.join(out, sidecarFileName('android')), '{"createdAt":"2026-12-01T12:00:00.000Z"}');
  return out;
}

beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-kept-bundle-')));
  projectRoot = path.join(root, 'app');
  storeDir = path.join(root, 'store');
  cliEntry = path.join(root, 'cli', 'index.js');
  write(path.join(projectRoot, 'package-lock.json'), '{}');
  write(path.join(projectRoot, 'index.js'), 'console.log(1);\n');
  write(cliEntry, '// the CLI as built\n');
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, { recursive: true, force: true });
});

describe('the kept bundles', () => {
  it('a CLI rebuilt under the same version gives another key', () => {
    const before = keyNow().unbound;
    write(cliEntry, '// the CLI as built again\n');

    expect(keyNow().unbound).not.toBe(before);
  });

  it('the key holds the settings the bundler writes into a bundle and no other', () => {
    const before = keyNow().unbound;
    const keyWith = (name: string, value: string) => {
      vi.stubEnv(name, value);
      const key = keyNow().unbound;
      vi.unstubAllEnvs();
      return key;
    };

    expect(keyWith('EXPO_PUBLIC_API_URL', 'https://a.example')).not.toBe(before);
    expect(keyWith('NODE_ENV', 'production')).not.toBe(before);
    expect(keyWith('SHERLO_BUILD', 'app-and-storybook')).not.toBe(before);
    expect(keyWith('EXPO_PUBLIC_PROJECT_ROOT', '/elsewhere')).toBe(before);
    expect(keyWith('UNREAD_SETTING', 'x')).toBe(before);

    write(path.join(projectRoot, 'config.js'), 'export const url = process.env.UNREAD_SETTING;\n');
    const withTheCodeReadingIt = keyNow().unbound;
    expect(keyWith('UNREAD_SETTING', 'x')).not.toBe(withTheCodeReadingIt);
  });

  it('the key changes with the build settings and the platform', () => {
    const key = (platform: 'android' | 'ios', buildSettings: object) =>
      keptBundleKey({ projectRoot, platform, buildSettings, leaveOut: [], cliEntry })?.unbound;

    expect(key('android', {})).not.toBe(key('ios', {}));
    expect(key('android', {})).not.toBe(key('android', { env: { APP_VARIANT: 'b' } }));
  });

  it('on one platform, a change to the build settings alone gives another key', () => {
    const key = (buildSettings: object) =>
      keptBundleKey({ projectRoot, platform: 'ios', buildSettings, leaveOut: [], cliEntry })
        ?.unbound;
    const before = key({});

    expect(key({ env: { APP_VARIANT: 'b' } })).not.toBe(before);
    expect(key({ easProfile: 'preview' })).not.toBe(before);
    expect(key({ ios: { scheme: 'Other' } })).not.toBe(before);
    expect(key({ android: { flavor: 'other' } })).toBe(before);
  });

  it('a kept folder is taken whole into another out folder, assets and all', () => {
    const key = keyNow();
    const first = outFolder('first');
    keepBundle({ storeDir, key, platform: 'android', outDir: first });

    const second = path.join(root, 'second');
    write(path.join(second, assetsDirName('android'), 'stale.png'), 'old');

    expect(takeKeptBundle({ storeDir, key, platform: 'android', outDir: second })).toBe(true);
    expect(fs.readFileSync(path.join(second, bundleFileName('android')), 'utf8')).toBe(
      'var __BUNDLE__;\n'
    );
    expect(fs.existsSync(path.join(second, assetsDirName('android'), 'stale.png'))).toBe(false);
    expect(
      fs.existsSync(path.join(second, assetsDirName('android'), 'drawable-mdpi', 'logo.png'))
    ).toBe(true);
  });

  it('two jobs keeping the same bundle leave one whole folder and nothing half written', () => {
    const key = keyNow();
    keepBundle({ storeDir, key, platform: 'android', outDir: outFolder('first') });
    keepBundle({ storeDir, key, platform: 'android', outDir: outFolder('second') });

    expect(fs.readdirSync(storeDir)).toEqual([`android-${key.unbound}`]);
  });

  it('a kept folder changed or left half written is not taken, and the next keep sets it aside', () => {
    const key = keyNow();
    keepBundle({ storeDir, key, platform: 'android', outDir: outFolder('first') });
    const kept = path.join(storeDir, `android-${key.unbound}`);
    write(path.join(kept, bundleFileName('android')), 'var tampered;\n');

    const out = path.join(root, 'out');
    expect(takeKeptBundle({ storeDir, key, platform: 'android', outDir: out })).toBe(false);
    expect(fs.existsSync(path.join(out, bundleFileName('android')))).toBe(false);

    fs.rmSync(path.join(kept, 'kept.json'));
    expect(takeKeptBundle({ storeDir, key, platform: 'android', outDir: out })).toBe(false);

    keepBundle({ storeDir, key, platform: 'android', outDir: outFolder('again') });
    expect(takeKeptBundle({ storeDir, key, platform: 'android', outDir: out })).toBe(true);
    expect(fs.readdirSync(storeDir).filter((name) => name.includes('set-aside'))).toHaveLength(1);
  });

  it('a bundle holding the project path is kept under a key bound to that path', () => {
    const key = keyNow();
    keepBundle({
      storeDir,
      key,
      platform: 'android',
      outDir: outFolder('first', `var root = "${projectRoot}";\n`),
    });

    expect(fs.readdirSync(storeDir)).toEqual([`android-${key.rootBound}`]);
    expect(
      takeKeptBundle({ storeDir, key, platform: 'android', outDir: path.join(root, 'o') })
    ).toBe(true);

    const moved = path.join(root, 'moved');
    fs.cpSync(projectRoot, moved, { recursive: true });
    projectRoot = moved;
    const movedKey = keyNow();
    expect(movedKey.unbound).toBe(key.unbound);
    expect(
      takeKeptBundle({ storeDir, key: movedKey, platform: 'android', outDir: path.join(root, 'p') })
    ).toBe(false);
  });
});
