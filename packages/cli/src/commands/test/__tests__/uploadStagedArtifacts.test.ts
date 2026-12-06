/**
 * Tests for uploadStagedArtifacts - the SHERLO-1894 module-manifest upload slot.
 *
 * Focus: the manifest is a THIRD staged slot uploaded alongside jsBundle/assets,
 * and every manifest failure mode BAILS OPEN - a missing server slot, or an upload
 * error, must never fail the build. The jsBundle upload keeps its hard-failure
 * semantics (that is NOT bailed open).
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('node-fetch', () => ({ default: vi.fn() }));
vi.mock('../../../helpers/reporting', () => ({
  default: { addBreadcrumb: vi.fn(), captureException: vi.fn() },
}));

import fetch from 'node-fetch';
import { buildPhoneSide } from '../../../seams/phoneSide';
import uploadStagedArtifacts from '../uploadStagedArtifacts';

const mockFetch = vi.mocked(fetch as unknown as (...args: any[]) => Promise<any>);

const JS_BUNDLE_URL = 'http://s3/js';
const MANIFEST_URL = 'http://s3/manifest';

function okResponse() {
  return { ok: true, status: 200, text: async () => '' };
}

function bundleResult(overrides: Record<string, unknown> = {}): any {
  return {
    bundlePath: '/tmp/bundle.ios.js',
    bundleFormat: 'plain-js',
    bundleSizeMb: 1.5,
    bundleHash: 'abc',
    assetsDest: undefined, // no assets -> only jsBundle (+ manifest) upload
    assetInventory: [],
    bundler: 'expo',
    ...overrides,
  };
}

function manifest(raw = '{"version":1,"header":{},"moduleHashes":{},"storyClosures":{}}') {
  return { raw: Buffer.from(raw, 'utf8'), parsed: JSON.parse(raw) };
}

function urls(withManifest: boolean) {
  return {
    jsBundle: { s3Key: 'js-key', url: JS_BUNDLE_URL },
    assets: { s3Key: 'assets-key', url: 'http://s3/assets' },
    ...(withManifest ? { manifest: { s3Key: 'manifest-key', url: MANIFEST_URL } } : {}),
  } as any;
}

beforeEach(() => {
  vi.clearAllMocks();
  // The jsBundle read is a real fs call in the source; stub it to a fixed buffer.
  vi.spyOn(fs, 'readFileSync').mockReturnValue(Buffer.from('BUNDLE_BYTES'));
});

/** A failed upload waits before each new try: a test of a failure fakes the clock to wait no real time. */
function fakeTheWaits() {
  vi.useFakeTimers({ toFake: ['setTimeout'] });
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('module manifest upload (SHERLO-1894)', () => {
  it('uploads the gzipped manifest to the manifest slot and returns manifestS3Key', async () => {
    mockFetch.mockResolvedValue(okResponse());

    const keys = await uploadStagedArtifacts({
      platform: 'ios',
      bundleResult: bundleResult({ moduleManifest: manifest() }),
      urls: urls(true),
    });

    expect(keys.jsBundleS3Key).toBe('js-key');
    expect(keys.manifestS3Key).toBe('manifest-key');

    // The manifest PUT went to the manifest slot with GZIP bytes (not raw JSON).
    const manifestCall = mockFetch.mock.calls.find((c) => c[0] === MANIFEST_URL);
    expect(manifestCall).toBeDefined();
    const sentBuffer: Buffer = manifestCall![1].body;
    // gzip magic header 0x1f 0x8b, and it round-trips back to the raw bytes.
    expect(sentBuffer[0]).toBe(0x1f);
    expect(sentBuffer[1]).toBe(0x8b);
    expect(zlib.gunzipSync(sentBuffer).toString('utf8')).toBe(manifest().raw.toString('utf8'));
  });

  it('BAIL-OPEN: no server manifest slot -> jsBundle still uploads, no manifestS3Key, no throw', async () => {
    mockFetch.mockResolvedValue(okResponse());
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    const keys = await uploadStagedArtifacts({
      platform: 'ios',
      bundleResult: bundleResult({ moduleManifest: manifest() }),
      urls: urls(false), // old API / published sdk-client: no manifest slot
    });

    expect(keys.jsBundleS3Key).toBe('js-key');
    expect(keys.manifestS3Key).toBeUndefined();
    // No manifest PUT was attempted.
    expect(mockFetch.mock.calls.some((c) => c[0] === MANIFEST_URL)).toBe(false);
    // Missing slot is not a warning - it is the expected skew case.
    expect(logSpy.mock.calls.map((c) => c.join(' ')).join('')).not.toMatch(/WARNING/);
  });

  it('BAIL-OPEN: build produced no manifest -> slot present but nothing uploaded', async () => {
    mockFetch.mockResolvedValue(okResponse());

    const keys = await uploadStagedArtifacts({
      platform: 'ios',
      bundleResult: bundleResult({ moduleManifest: undefined }),
      urls: urls(true),
    });

    expect(keys.manifestS3Key).toBeUndefined();
    expect(mockFetch.mock.calls.some((c) => c[0] === MANIFEST_URL)).toBe(false);
  });

  it('BAIL-OPEN: manifest upload errors -> WARNING, no manifestS3Key, build NOT failed', async () => {
    fakeTheWaits();
    // jsBundle succeeds; every manifest PUT rejects (exhausting retries).
    mockFetch.mockImplementation((url: string) => {
      if (url === MANIFEST_URL) return Promise.reject(new Error('network down'));
      return Promise.resolve(okResponse());
    });
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    const pending = uploadStagedArtifacts({
      platform: 'ios',
      bundleResult: bundleResult({ moduleManifest: manifest() }),
      urls: urls(true),
    });
    await vi.runAllTimersAsync();
    const keys = await pending;

    // jsBundle key is still returned; the manifest failure did not propagate.
    expect(keys.jsBundleS3Key).toBe('js-key');
    expect(keys.manifestS3Key).toBeUndefined();
    const warned = logSpy.mock.calls.map((c) => c.join(' ')).join('\n');
    expect(warned).toMatch(/! .*module manifest/i);
    expect(warned).toMatch(/module manifest/i);
    expect(warned).toMatch(/continuing without it/);
  });

  it('a jsBundle upload failure is NOT bailed open (still a hard error)', async () => {
    fakeTheWaits();
    mockFetch.mockRejectedValue(new Error('network down'));
    vi.spyOn(console, 'log').mockImplementation(() => {});

    const failing = expect(
      uploadStagedArtifacts({
        platform: 'ios',
        bundleResult: bundleResult({ moduleManifest: manifest() }),
        urls: urls(true),
      })
    ).rejects.toThrow();
    await vi.runAllTimersAsync();
    await failing;
  });

  it('a failed staged upload never puts the upload link in its error', async () => {
    fakeTheWaits();
    mockFetch.mockRejectedValue(new Error(`request to ${JS_BUNDLE_URL} failed, reason: reset`));
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const failing = uploadStagedArtifacts({
      platform: 'ios',
      bundleResult: bundleResult({ moduleManifest: manifest() }),
      urls: urls(true),
    }).catch((error: Error & { cause?: unknown }) => `${error.message} ${error.cause}`);
    await vi.runAllTimersAsync();

    expect(await failing).not.toContain(JS_BUNDLE_URL);
  });
});

describe('phone side upload', () => {
  const PHONE_SIDE_URL = 'http://s3/phone-side';
  const phoneSide = buildPhoneSide({
    platform: 'ios',
    appIdentity: 'io.example.app',
    coreSource: 'core();',
  });
  const slots = (withPhoneSide: boolean) =>
    ({
      ...urls(false),
      ...(withPhoneSide ? { phoneSide: { s3Key: 'phone-side-key', url: PHONE_SIDE_URL } } : {}),
    }) as any;

  it('with a phone side slot the file is uploaded and its key returned', async () => {
    mockFetch.mockResolvedValue(okResponse());

    const keys = await uploadStagedArtifacts({
      platform: 'ios',
      bundleResult: bundleResult(),
      urls: slots(true),
      phoneSide,
    });

    expect(keys.phoneSideS3Key).toBe('phone-side-key');
    const call = mockFetch.mock.calls.find((c) => c[0] === PHONE_SIDE_URL);
    expect(JSON.parse(call![1].body.toString('utf8'))).toEqual(phoneSide);
  });

  it('with no phone side slot (an older service) nothing fails and no key is returned', async () => {
    mockFetch.mockResolvedValue(okResponse());

    const keys = await uploadStagedArtifacts({
      platform: 'ios',
      bundleResult: bundleResult(),
      urls: slots(false),
      phoneSide,
    });

    expect(keys.jsBundleS3Key).toBe('js-key');
    expect(keys.phoneSideS3Key).toBeUndefined();
    expect(keys.phoneSideMissing).toBe('no-upload-slot');
    expect(mockFetch.mock.calls.some((c) => c[0] === PHONE_SIDE_URL)).toBe(false);
  });

  it('every way a phone side upload ends leaves either its key or the reason it has none', async () => {
    fakeTheWaits();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const upload = async (withSlot: boolean, failing: boolean) => {
      mockFetch.mockImplementation((url: string) =>
        failing && url === PHONE_SIDE_URL
          ? Promise.reject(new Error('network down'))
          : Promise.resolve(okResponse())
      );
      const pending = uploadStagedArtifacts({
        platform: 'ios',
        bundleResult: bundleResult(),
        urls: slots(withSlot),
        phoneSide,
      });
      await vi.runAllTimersAsync();
      const { phoneSideS3Key, phoneSideMissing } = await pending;
      return { phoneSideS3Key, phoneSideMissing };
    };

    expect([
      await upload(true, false),
      await upload(false, false),
      await upload(true, true),
    ]).toEqual([
      { phoneSideS3Key: 'phone-side-key', phoneSideMissing: undefined },
      { phoneSideS3Key: undefined, phoneSideMissing: 'no-upload-slot' },
      { phoneSideS3Key: undefined, phoneSideMissing: 'upload-failed' },
    ]);
  });
});

describe('assets archive of concurrent pushes', () => {
  it('two uploads of one platform at once each send their own assets archive', async () => {
    // Real files this time: the beforeEach stub of readFileSync is lifted.
    vi.restoreAllMocks();
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-test-concurrent-'));
    const realRead = fs.readFileSync;
    try {
      const pushes = ['a', 'b'].map((name) => {
        const assetsDest = path.join(work, `assets-${name}`);
        fs.mkdirSync(assetsDest);
        fs.writeFileSync(path.join(assetsDest, `asset-${name}.txt`), `bytes of ${name}`);
        const bundlePath = path.join(work, `bundle-${name}.js`);
        fs.writeFileSync(bundlePath, `bundle ${name}`);
        return { name, assetsDest, bundlePath, assetsUrl: `http://s3/assets-${name}` };
      });

      // Another push of the same platform finishes and removes the fixed archive path older
      // versions shared, just as this push is about to read its own archive.
      const sharedPath = path.join(os.tmpdir(), 'sherlo-staged-assets-android.tar.gz');
      vi.spyOn(fs, 'readFileSync').mockImplementation(((file: any, ...rest: any[]) => {
        if (String(file).endsWith('.tar.gz')) fs.rmSync(sharedPath, { force: true });
        return (realRead as any)(file, ...rest);
      }) as any);

      const sent: Record<string, Buffer> = {};
      mockFetch.mockImplementation(async (url: string, init: any) => {
        sent[url] = init.body;
        await new Promise((resolve) => setTimeout(resolve, 5));
        return okResponse();
      });
      vi.spyOn(console, 'log').mockImplementation(() => {});

      await Promise.all(
        pushes.map((push) =>
          uploadStagedArtifacts({
            platform: 'android',
            bundleResult: bundleResult({
              bundlePath: push.bundlePath,
              assetsDest: push.assetsDest,
            }),
            urls: {
              jsBundle: { s3Key: `js-${push.name}`, url: `http://s3/js-${push.name}` },
              assets: { s3Key: `assets-${push.name}`, url: push.assetsUrl },
            } as any,
          })
        )
      );

      for (const push of pushes) {
        const archive = zlib.gunzipSync(sent[push.assetsUrl]).toString('latin1');
        expect(archive).toContain(`asset-${push.name}.txt`);
        const other = push.name === 'a' ? 'b' : 'a';
        expect(archive).not.toContain(`asset-${other}.txt`);
      }
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
    }
  });
});
