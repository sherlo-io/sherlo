/**
 * `sherlo bundle` writes one platform's bundle, its assets, its module map and its sidecar into the
 * folder `--out` names, through the one writer of ../../test/emitBundleDir and the bundler a test
 * run bundles with. No token, no login, no call to Sherlo.
 *
 * The bundler is a fake installed in the bundler seam, so nothing here runs Metro; the server is a
 * trap that fails the test on any call, and the credential reader is a trap too.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { Platform } from '@sherlo/api-types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../init/requirements/getPackageVersion', () => ({ default: vi.fn(() => '0.76.0') }));

const credentialAsked = vi.hoisted(() => ({ count: 0 }));
vi.mock(
  '../../../helpers/getValidatedCommandParams/validateCommandParams/resolvePushCredential',
  () => ({
    default: vi.fn(async () => {
      credentialAsked.count += 1;
      throw new Error('sherlo bundle asked for a credential');
    }),
  })
);

import type { BaseFingerprintResult } from '../../../helpers/fingerprint';
import { captureTranscript } from '../../../helpers/transcriptSink';
import { type Bundler, installBundler } from '../../../seams/bundler';
import { installNativeBuild, type NativeBuild } from '../../../seams/nativeBuild';
import { installServerCalls, type ServerCalls } from '../../../seams/serverCalls';
import type { BundleResult } from '../../test/buildBundle';
import { buildBundles } from '../../test/bundleAndPreview';
import {
  assetsDirName,
  bundleFileName,
  moduleManifestFileName,
  sidecarFileName,
} from '../../test/bundleSidecar';
import { emitBundleDir } from '../../test/emitBundleDir';
import bundle from '../bundle';

const FINGERPRINT = 'a067c443815d678ab7dbd35a9e4e3b62ff6ec2b7eb803af2e09255c94198cc5d';
const BUILD_SETTINGS = { env: { APP_VARIANT: 'sherlo' } };
const MANIFEST_BYTES = Buffer.from(
  JSON.stringify({
    version: 1,
    header: { metroVersion: '0.81.0', generatedFiles: {} },
    moduleHashes: { 'src/App.tsx': 'abc', 'node_modules/react-native/index.js': 'ghi' },
    storyClosures: {},
  })
);

let root: string;
let projectRoot: string;
let bundlerOut: string;
let serverCallsMade: string[];
let uninstall: Array<() => void>;

function write(relativePath: string, text: string) {
  const fullPath = path.join(projectRoot, relativePath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, text);
}

/** A bundle whose bytes carry the build settings it was made with, so a lost setting shows. */
function fakeBundle(platform: Platform, settings: object): BundleResult {
  const bundlePath = path.join(bundlerOut, `bundle.${platform}.js`);
  fs.writeFileSync(bundlePath, `var __BUNDLE__;// ${platform} ${JSON.stringify(settings)}\n`);
  const assetsDest = path.join(bundlerOut, `assets.${platform}`);
  fs.mkdirSync(path.join(assetsDest, 'drawable-mdpi'), { recursive: true });
  fs.writeFileSync(path.join(assetsDest, 'drawable-mdpi', 'logo.png'), 'png-bytes');
  return {
    bundlePath,
    bundleFormat: 'plain-js',
    bundleSizeMb: 0,
    bundleHash: 'rehashed-by-the-writer',
    assetsDest,
    assetInventory: ['drawable-mdpi/logo.png'],
    bundler: 'rn',
    moduleManifest: { raw: MANIFEST_BYTES, parsed: JSON.parse(MANIFEST_BYTES.toString('utf8')) },
  };
}

function installFakes() {
  const fakeBundler = {
    bundleFor: vi.fn(async (_root: string, platform: Platform, settings: object) =>
      fakeBundle(platform, settings)
    ),
    gateMetadataFor: vi.fn(async () => ({ derivedFrom: 'source' as const })),
  };
  uninstall.push(installBundler(fakeBundler as unknown as Bundler));

  const fingerprint: BaseFingerprintResult = {
    hash: FINGERPRINT,
    nativeFingerprint: 'native-of-the-app',
    preimage: {
      workflow: 'bare',
      nativeSources: [{ type: 'dir', id: 'ios', hash: 'h' }],
      lockfiles: [],
      autolinkedModules: [],
      nativeFolderFiles: [],
    },
  };
  const machine = {
    computeFingerprint: vi.fn(async () => ({ android: fingerprint, ios: fingerprint })),
  };
  uninstall.push(installNativeBuild(machine as unknown as NativeBuild));

  const trap = new Proxy({} as ServerCalls, {
    get: (_, operation) => {
      serverCallsMade.push(String(operation));
      throw new Error(`sherlo bundle asked the server for ${String(operation)}`);
    },
  });
  uninstall.push(installServerCalls(trap));

  return { fakeBundler, machine };
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-bundle-command-'));
  projectRoot = path.join(root, 'app');
  bundlerOut = path.join(root, 'bundler-out');
  fs.mkdirSync(bundlerOut, { recursive: true });
  write('package.json', JSON.stringify({ main: 'index.js', dependencies: {} }));
  write('src/App.tsx', '// app\n');
  write(
    'sherlo.config.json',
    JSON.stringify({ devices: [{ id: 'pixel.7' }, { id: 'iphone.15' }], build: BUILD_SETTINGS })
  );
  serverCallsMade = [];
  credentialAsked.count = 0;
  uninstall = [];
  vi.stubEnv('SHERLO_TOKEN', '');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-01T12:00:00.000Z'));
});

afterEach(() => {
  uninstall.forEach((undo) => undo());
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
  fs.rmSync(root, { recursive: true, force: true });
});

function runBundle(options: { platform?: string; out?: string; keepBundles?: string | true }) {
  return captureTranscript(() => bundle({ projectRoot, ...options }));
}

async function refusalOf(options: { platform?: string; out?: string }): Promise<string> {
  try {
    await bundle({ projectRoot, ...options });
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error('Expected sherlo bundle to refuse');
}

/** Every file under `dir`, by its path inside it, with its bytes. */
function filesUnder(dir: string, inside = ''): Record<string, string> {
  const files: Record<string, string> = {};
  for (const entry of fs.readdirSync(path.join(dir, inside), { withFileTypes: true })) {
    const relativePath = path.join(inside, entry.name);
    if (entry.isDirectory()) Object.assign(files, filesUnder(dir, relativePath));
    else files[relativePath] = fs.readFileSync(path.join(dir, relativePath), 'base64');
  }
  return files;
}

describe('sherlo bundle', () => {
  it('sherlo bundle writes the bundle, its assets, its module map and its sidecar for one platform into the folder it is given', async () => {
    installFakes();
    const out = path.join(root, 'out');

    await runBundle({ platform: 'android', out });

    expect(Object.keys(filesUnder(out)).sort()).toEqual(
      [
        bundleFileName('android'),
        path.join(assetsDirName('android'), 'drawable-mdpi', 'logo.png'),
        moduleManifestFileName('android'),
        sidecarFileName('android'),
      ].sort()
    );
    const sidecar = JSON.parse(fs.readFileSync(path.join(out, sidecarFileName('android')), 'utf8'));
    expect(sidecar.platform).toBe('android');
    expect(sidecar.baseFingerprint.hash).toBe(FINGERPRINT);
  });

  it('sherlo bundle needs no token and makes no call to Sherlo', async () => {
    installFakes();

    await runBundle({ platform: 'ios', out: path.join(root, 'out') });

    expect(credentialAsked.count).toBe(0);
    expect(serverCallsMade).toEqual([]);
  });

  it('sherlo bundle writes byte for byte what the emit switch wrote for the same app', async () => {
    const { machine } = installFakes();
    const out = path.join(root, 'out');
    const emitted = path.join(root, 'emitted');

    await runBundle({ platform: 'android', out });
    // What `sherlo test --emit-bundle-dir` hands the same writer for the same app (stagedRun).
    await captureTranscript(async () =>
      emitBundleDir({
        projectRoot,
        platformsToTest: ['android'],
        bundleDir: emitted,
        baseFingerprints: await machine.computeFingerprint(),
        buildSettings: BUILD_SETTINGS,
      })
    );

    expect(filesUnder(out)).toEqual(filesUnder(emitted));
  });

  it('sherlo test bundles through the same function sherlo bundle calls', async () => {
    const { fakeBundler } = installFakes();

    await runBundle({ platform: 'android', out: path.join(root, 'out') });
    await captureTranscript(async () => {
      await buildBundles({
        projectRoot,
        platformsToTest: ['android'],
        buildSettings: BUILD_SETTINGS,
      });
    });

    expect(fakeBundler.bundleFor.mock.calls).toEqual([
      [projectRoot, 'android', BUILD_SETTINGS],
      [projectRoot, 'android', BUILD_SETTINGS],
    ]);
  });

  it('a missing or unknown platform is refused before anything is bundled', async () => {
    const { fakeBundler } = installFakes();
    const out = path.join(root, 'out');

    expect(await refusalOf({ out })).toContain('`npx sherlo bundle` needs `--platform android`');
    expect(await refusalOf({ platform: 'web', out })).toContain(
      '`--platform` takes `android` or `ios`, not `web`.'
    );
    expect(fakeBundler.bundleFor).not.toHaveBeenCalled();
  });

  it('a missing or unwritable out folder is refused before anything is bundled', async () => {
    const { fakeBundler } = installFakes();
    const aFile = path.join(root, 'a-file');
    fs.writeFileSync(aFile, '');

    expect(await refusalOf({ platform: 'android' })).toContain('needs `--out <dir>`');
    expect(await refusalOf({ platform: 'android', out: path.join(aFile, 'out') })).toContain(
      `The bundle cannot be written into ${path.join(aFile, 'out')}`
    );
    expect(fakeBundler.bundleFor).not.toHaveBeenCalled();
  });

  // A refusal is a rejected command, which the CLI ends with exit 1 (start.ts, start.test.ts).
  it('a config that cannot be read is refused in the words sherlo test uses, before anything is bundled', async () => {
    const { fakeBundler } = installFakes();
    write('sherlo.config.json', '{ "devices": [');

    const refusal = await refusalOf({ platform: 'android', out: path.join(root, 'out') });

    expect(refusal).toContain(
      `ERROR: Config file \`${path.join(projectRoot, 'sherlo.config.json')}\` is not valid JSON`
    );
    expect(fakeBundler.bundleFor).not.toHaveBeenCalled();
  });

  it('a failed bundle ends on the bundler words and exit 1, as sherlo test ends one', async () => {
    const { fakeBundler } = installFakes();
    fakeBundler.bundleFor.mockRejectedValueOnce(new Error('metro exited with code 1'));
    const exitCodes: unknown[] = [];
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(((code?: unknown) => {
      exitCodes.push(code);
    }) as never);
    uninstall.push(() => exitSpy.mockRestore());

    const transcript = await captureTranscript(() =>
      bundle({ projectRoot, platform: 'android', out: path.join(root, 'out') }).catch(() => {})
    );

    expect(transcript.stdout).toContain('Bundling the JavaScript failed');
    expect(transcript.stdout).toContain('metro exited with code 1');
    expect(exitCodes).toEqual([1]);
  });
});

describe('sherlo bundle with the kept bundles', () => {
  let outCount: number;

  beforeEach(() => {
    outCount = 0;
    write('yarn.lock', '# lockfile\n');
  });

  /** Bundles android with the switch on into `out`, a new folder unless named. */
  async function keptRun({
    keepBundles = path.join(root, 'store'),
    out = path.join(root, `out-${(outCount += 1)}`),
  }: { keepBundles?: string | true; out?: string } = {}) {
    const transcript = await runBundle({ platform: 'android', out, keepBundles });
    return { out, stdout: transcript.stdout };
  }

  it('a second bundle of the same tree is taken from the kept bundles, with no bundler and no fingerprint', async () => {
    const { fakeBundler, machine } = installFakes();

    const first = await keptRun();
    const second = await keptRun();

    expect(fakeBundler.bundleFor).toHaveBeenCalledTimes(1);
    expect(machine.computeFingerprint).toHaveBeenCalledTimes(1);
    expect(filesUnder(second.out)).toEqual(filesUnder(first.out));
    expect(first.stdout).not.toContain('reused from the kept bundles');
    expect(second.stdout).toContain(`Android, to ${second.out}, reused from the kept bundles`);
  });

  it('the kept bundles live in the cache folder unless the switch names a folder', async () => {
    installFakes();
    vi.stubEnv('SHERLO_CACHE_DIR', path.join(root, 'cache'));

    await keptRun({ keepBundles: true });

    expect(fs.readdirSync(path.join(root, 'cache', 'kept-bundles'))).toHaveLength(1);
  });

  it('without the switch nothing is kept and every bundle is made', async () => {
    const { fakeBundler } = installFakes();
    vi.stubEnv('SHERLO_CACHE_DIR', path.join(root, 'cache'));

    await runBundle({ platform: 'android', out: path.join(root, 'out-a') });
    await runBundle({ platform: 'android', out: path.join(root, 'out-b') });

    expect(fakeBundler.bundleFor).toHaveBeenCalledTimes(2);
    expect(fs.existsSync(path.join(root, 'cache'))).toBe(false);
  });

  it('a change to a source file, an ignored file, the lockfile, a build setting or a public Expo setting makes the bundle again', async () => {
    const { fakeBundler } = installFakes();
    await keptRun();
    const changes = [
      () => write('src/App.tsx', '// app, changed\n'),
      () => write('.gitignore', 'local.js\n'),
      () => write('local.js', 'export default 1;\n'),
      () => write('yarn.lock', '# lockfile, changed\n'),
      () =>
        write(
          'sherlo.config.json',
          JSON.stringify({ devices: [{ id: 'pixel.7' }], build: { env: { APP_VARIANT: 'b' } } })
        ),
      () => vi.stubEnv('EXPO_PUBLIC_API_URL', 'https://b.example'),
    ];

    for (const [index, change] of changes.entries()) {
      change();
      await keptRun();
      expect(fakeBundler.bundleFor).toHaveBeenCalledTimes(index + 2);
    }
  });

  it('a change only in node_modules, git, the project sherlo folder, the out folder or a native build folder takes the kept bundle', async () => {
    const { fakeBundler } = installFakes();
    const out = path.join(projectRoot, 'bundle-out');
    write('android/app/build.gradle', '// gradle\n');
    write('ios/Podfile', '# pods\n');
    await keptRun({ out });

    write('node_modules/react-native/index.js', '// changed by hand\n');
    write('.git/HEAD', 'ref: refs/heads/other\n');
    write('.sherlo/build-android.log', 'log\n');
    write('android/app/build/outputs/app.apk', 'apk\n');
    write('ios/Pods/Manifest.lock', 'pods\n');
    await keptRun({ out });

    expect(fakeBundler.bundleFor).toHaveBeenCalledTimes(1);
  });

  it('a kept folder that lacks one of its files is not a hit: it is made again', async () => {
    const { fakeBundler } = installFakes();
    const first = await keptRun();
    const [keptFolder] = fs.readdirSync(path.join(root, 'store'));
    fs.rmSync(path.join(root, 'store', keptFolder, sidecarFileName('android')));

    const second = await keptRun();

    expect(fakeBundler.bundleFor).toHaveBeenCalledTimes(2);
    expect(second.stdout).not.toContain('reused from the kept bundles');
    expect(filesUnder(second.out)).toEqual(filesUnder(first.out));
  });

  it('a project with no lockfile keeps nothing and bundles every time', async () => {
    const { fakeBundler } = installFakes();
    fs.rmSync(path.join(projectRoot, 'yarn.lock'));

    await keptRun();
    await keptRun();

    expect(fakeBundler.bundleFor).toHaveBeenCalledTimes(2);
    expect(fs.existsSync(path.join(root, 'store'))).toBe(false);
  });
});
