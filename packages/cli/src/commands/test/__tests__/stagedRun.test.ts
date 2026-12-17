/**
 * Tests for the staged road of `sherlo test` - staged wiring + capture-plan
 * output.
 *
 * Covers:
 *  - "No devices configured" is a TOOL ERROR, not a routing answer: it exits
 *    non-zero and publishes no `native-needed` key.
 *  - a fingerprint that cannot be computed hands every platform to the build road.
 *  - a joined staged job prints no capture plan, only the run's link.
 *  - gitInfo parity: the staged road captures git info with the SAME getGitInfo
 *    call as the standard road and forwards that exact object to openBuild.
 *  - the capture plan + closer, and the server-bypassed build's closer.
 *
 * The ROUTING outcomes themselves (which decision publishes which key, and with
 * which exit code) live in ./stagedRouting.test.ts.
 *
 * The SHERLO_DEVTOOLS readiness gate has been removed - staged consume-mode is
 * live (SHERLO-1707), so there is no gate to test.
 *
 * Does NOT re-test buildBundle refusal paths (HBC / RAM / version-floor) -
 * those are covered by buildBundle.test.ts. The STAGED_GATE_REFUSAL wire format
 * is covered by stagedGateRefusal.test.ts.
 */
import chalk from 'chalk';
chalk.level = 0;

import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ASYNC_UPLOAD_S3_KEY_PLACEHOLDER } from '@sherlo/shared';
import { buildSettingsDigest } from '../appBuild/buildSettings';
import { keysTheApiRejects } from '../../../helpers/__tests__/openBuildPlatformConfigKeys';

// ---------------------------------------------------------------------------
// Hoisted SDK-client mock handles (shared across the factory + assertions).
// ---------------------------------------------------------------------------

const { mockGetStagedUploadUrls, mockOpenBuild, mockCheckStagedGate } = vi.hoisted(() => ({
  mockGetStagedUploadUrls: vi.fn(),
  mockOpenBuild: vi.fn(),
  mockCheckStagedGate: vi.fn(),
}));

// ---------------------------------------------------------------------------
// Module mocks (hoisted by vitest above all imports)
// ---------------------------------------------------------------------------

vi.mock('@sherlo/sdk-client', () => ({
  default: vi.fn(() => ({
    checkStagedGate: mockCheckStagedGate,
    getStagedUploadUrls: mockGetStagedUploadUrls,
    openBuild: mockOpenBuild,
  })),
}));

// describeDiffSources stays REAL - the routing reason the command publishes is
// built from it, and it is pure. Only the IO-bound helpers are stubbed.
vi.mock('../../../helpers', async () => {
  const stagedGate = await vi.importActual<typeof import('../../../helpers/stagedGate')>(
    '../../../helpers/stagedGate'
  );

  return {
    describeDiffSources: stagedGate.describeDiffSources,
    getAppBuildUrl: vi.fn(),
    getBuildRunConfig: vi.fn(),
    getGitInfo: vi.fn(),
    getPlatformsToTest: vi.fn(),
    getTokenParts: vi.fn(),
    getValidatedCommandParams: vi.fn(),
    handleClientError: vi.fn((error) => {
      throw error;
    }),
    logWarning: vi.fn(),
    printSherloIntro: vi.fn(),
    reporting: {
      flush: vi.fn().mockResolvedValue(undefined),
      addBreadcrumb: vi.fn(),
      setTag: vi.fn(),
    },
    throwError: vi.fn(({ message }: { message: string }) => {
      throw new Error(message);
    }),
    waitForBuildResult: vi.fn(),
  };
});

vi.mock('../../../helpers/fingerprint', () => ({
  computeBaseFingerprint: vi.fn(),
}));

vi.mock('../buildBundle', () => ({
  buildBundleForPlatform: vi.fn(),
  buildGateMetadata: vi.fn(),
}));

vi.mock('../uploadStagedArtifacts', () => ({
  default: vi.fn(),
}));

// What the project's files and SDK would give is phoneSidesOf's own test; here only that the
// staged road hands it the app build the push holds, and carries what it builds to the upload.
const { PHONE_SIDES } = vi.hoisted(() => ({
  PHONE_SIDES: { ios: { version: 1, platform: 'ios' } },
}));
vi.mock('../../../helpers/phoneSidesOf', async (importActual) => {
  const actual = await importActual<typeof import('../../../helpers/phoneSidesOf')>();
  return { ...actual, phoneSidesOf: vi.fn(() => PHONE_SIDES) };
});

// The build road and the joined run are other files' tests: here only WHAT reaches them matters.
// A job with a `--platform` joins the run its `--run-id` names; any other job joins none.
vi.mock('../appBuild/buildThenPush', () => ({
  buildThenPush: vi.fn(),
  splitRunKeyOf: (options: { platform?: string; runId?: string }) =>
    options.platform ? `run:${options.runId}` : null,
}));

vi.mock('../appBuild/joinTheRun', () => ({
  joinTheRun: vi.fn(),
}));

// stagedRun imports isServerBypassed / printServerBypassCloser / the network
// fetchServerBypassReason directly from the waitForBuildResult module. Keep the
// pure helpers real (so bypass detection + the closer text are exercised for
// real) and mock ONLY the network read, so tests control the reason without
// hitting the API.
vi.mock('../../../helpers/waitForBuildResult', async (importActual) => {
  const actual = await importActual<typeof import('../../../helpers/waitForBuildResult')>();
  return { ...actual, fetchServerBypassReason: vi.fn() };
});

// The wait for the quick check keeps its real words and its own test (./waitForQuickCheck.test);
// here only WHEN it ends, against the row the test prints, matters.
vi.mock('../waitForQuickCheck', async (importActual) => {
  const actual = await importActual<typeof import('../waitForQuickCheck')>();
  return { ...actual, waitForQuickCheck: vi.fn(actual.waitForQuickCheck) };
});

// ---------------------------------------------------------------------------
// Mocked dependency accessors
// ---------------------------------------------------------------------------

import {
  getAppBuildUrl as _getAppBuildUrl,
  getBuildRunConfig as _getBuildRunConfig,
  getGitInfo as _getGitInfo,
  getPlatformsToTest as _getPlatformsToTest,
  getValidatedCommandParams as _getValidatedCommandParams,
  printSherloIntro as _printSherloIntro,
  waitForBuildResult as _waitForBuildResult,
} from '../../../helpers';
import { computeBaseFingerprint as _computeBaseFingerprint } from '../../../helpers/fingerprint';
import {
  buildBundleForPlatform as _buildBundleForPlatform,
  buildGateMetadata as _buildGateMetadata,
} from '../buildBundle';
import _uploadStagedArtifacts from '../uploadStagedArtifacts';
import { buildThenPush as _buildThenPush } from '../appBuild/buildThenPush';
import { joinTheRun as _joinTheRun } from '../appBuild/joinTheRun';
import { fetchServerBypassReason as _fetchServerBypassReason } from '../../../helpers/waitForBuildResult';
import { phoneSidesOf as _phoneSidesOf } from '../../../helpers/phoneSidesOf';
import { cacheKeyOf } from '../appBuild/appBuildCacheKeys';
import {
  QUICK_CHECK_WAITING_WORDS,
  waitForQuickCheck as _waitForQuickCheck,
} from '../waitForQuickCheck';

const mockGetAppBuildUrl = vi.mocked(_getAppBuildUrl);
const mockGetBuildRunConfig = vi.mocked(_getBuildRunConfig);
const mockGetGitInfo = vi.mocked(_getGitInfo);
const mockGetPlatformsToTest = vi.mocked(_getPlatformsToTest);
const mockGetValidatedCommandParams = vi.mocked(_getValidatedCommandParams);
const mockPrintSherloIntro = vi.mocked(_printSherloIntro);
const mockComputeBaseFingerprint = vi.mocked(_computeBaseFingerprint);
const mockBuildBundleForPlatform = vi.mocked(_buildBundleForPlatform);
const mockBuildGateMetadata = vi.mocked(_buildGateMetadata);
const mockUploadStagedArtifacts = vi.mocked(_uploadStagedArtifacts);
const mockBuildThenPush = vi.mocked(_buildThenPush);
const mockJoinTheRun = vi.mocked(_joinTheRun);
const mockWaitForBuildResult = vi.mocked(_waitForBuildResult);
const mockFetchServerBypassReason = vi.mocked(_fetchServerBypassReason);
const mockWaitForQuickCheck = vi.mocked(_waitForQuickCheck);
const mockPhoneSidesOf = vi.mocked(_phoneSidesOf);

/** The project token this road spends, as getValidatedCommandParams resolves it. */
const PROJECT_TOKEN_CREDENTIAL = {
  kind: 'projectToken',
  token: 'token-value',
  apiToken: 'api',
  projectIndex: 3,
  teamId: 'team',
} as const;

// ---------------------------------------------------------------------------
// Subject under test
// ---------------------------------------------------------------------------

let stagedRun: (passedOptions: any) => Promise<{ url: string }>;

/**
 * EVERY CASE BELOW IS A PERSON'S SCREEN UNLESS IT SAYS OTHERWISE.
 *
 * The closer used to read `CI` to decide whether to print a machine-readable `url=` line
 * (gone since 2026-09-15 - the address is printed once, whoever is reading). `CI` is still
 * cleared here so no case depends on the runner it happens to run on, and set on purpose in
 * the one case that proves the closer no longer cares.
 */
const previousCI = process.env.CI;

beforeEach(async () => {
  vi.clearAllMocks();
  delete process.env.CI;
  mockPrintSherloIntro.mockImplementation(() => {});
  const mod = await import('../stagedRun');
  stagedRun = mod.default;
});

afterAll(() => {
  if (previousCI === undefined) delete process.env.CI;
  else process.env.CI = previousCI;
});

function mockOptions(): any {
  return {};
}

const IOS_DEVICE = {
  id: 'test-iphone',
  osVersion: '17.0',
  theme: 'light',
  locale: 'en',
  fontScale: '1.0',
};

function bundleResult(overrides: Record<string, unknown> = {}): any {
  return {
    bundlePath: '/tmp/bundle.ios.js',
    bundleFormat: 'plain-js',
    bundleSizeMb: 1.5,
    bundleHash: 'abc123',
    assetsDest: undefined,
    assetInventory: [],
    bundler: 'expo',
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// No devices configured - a TOOL ERROR, not a routing answer. Building natively
// would not make this project testable either, so the command must NOT tell a
// caller to go build: it exits non-zero and publishes no routing key at all.
// ---------------------------------------------------------------------------

describe('no devices configured', () => {
  let exitSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    exitSpy = vi.spyOn(process, 'exit').mockImplementation((code?: number) => {
      throw new Error(`process.exit(${code})`);
    });

    mockGetValidatedCommandParams.mockReturnValue({
      projectRoot: '/tmp/test-project',
      devices: [],
    } as any);
    mockGetPlatformsToTest.mockReturnValue([] as any);
  });

  afterEach(() => {
    exitSpy.mockRestore();
  });

  it('exits non-zero and prints guidance when no devices are configured', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    await expect(stagedRun(mockOptions())).rejects.toThrow('process.exit(1)');
    expect(exitSpy).toHaveBeenCalledWith(1);

    const allCalls = logSpy.mock.calls.map((c) => c.join(' '));
    expect(allCalls.some((call) => call.includes('No devices configured'))).toBe(true);
    // No routing key printed at all - there is nothing to route to.
    expect(allCalls.some((call) => call.includes('native-needed'))).toBe(false);

    logSpy.mockRestore();
  });
});

// ---------------------------------------------------------------------------
// gitInfo parity - identical to the standard road
// ---------------------------------------------------------------------------

describe('gitInfo parity with the standard road', () => {
  // A sentinel object we can assert identity on: whatever getGitInfo returns
  // must be forwarded verbatim to openBuild.
  const GIT_INFO = {
    commitName: 'feat: x',
    commitHash: 'deadbeef',
    branchName: 'my-branch',
    isDirty: false,
  };

  beforeEach(() => {
    mockGetValidatedCommandParams.mockReturnValue({
      projectRoot: '/proj',
      credential: PROJECT_TOKEN_CREDENTIAL,
      devices: [IOS_DEVICE],
      gitBranch: 'flag-branch',
      message: 'a message',
      wait: false,
    } as any);
    mockGetPlatformsToTest.mockReturnValue(['ios'] as any);
    mockComputeBaseFingerprint.mockResolvedValue({
      android: { hash: 'BASE_FP' },
      ios: { hash: 'BASE_FP' },
    } as any);
    // Gate says fast so the happy path proceeds to upload + openBuild.
    mockCheckStagedGate.mockResolvedValue({ outcome: 'fast', diff: [] });
    mockBuildBundleForPlatform.mockResolvedValue(bundleResult());
    mockBuildGateMetadata.mockResolvedValue({ engineClass: 'hermes' } as any);
    mockGetStagedUploadUrls.mockResolvedValue({
      stagedPresignedUploadUrls: {
        ios: {
          jsBundle: { s3Key: 'js-s3-key', url: 'http://s3/js' },
          assets: { s3Key: 'assets-s3-key', url: 'http://s3/assets' },
        },
      },
    });
    mockUploadStagedArtifacts.mockResolvedValue({ jsBundleS3Key: 'js-s3-key' });
    mockGetBuildRunConfig.mockReturnValue({
      ios: { devices: [], s3Key: 'unset' },
    } as any);
    mockGetGitInfo.mockResolvedValue(GIT_INFO as any);
    mockOpenBuild.mockResolvedValue({ build: { index: 7 } });
    mockGetAppBuildUrl.mockReturnValue('http://app/build?x=1');
  });

  it('calls getGitInfo with projectRoot + branchOverride (same signature as the standard road)', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    await stagedRun(mockOptions());

    expect(mockGetGitInfo).toHaveBeenCalledTimes(1);
    expect(mockGetGitInfo).toHaveBeenCalledWith('/proj', { branchOverride: 'flag-branch' });

    logSpy.mockRestore();
  });

  it('forwards the exact getGitInfo result to openBuild (verbatim - no reshaping)', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    const result = await stagedRun(mockOptions());

    expect(mockOpenBuild).toHaveBeenCalledTimes(1);
    const openBuildArg = mockOpenBuild.mock.calls[0][0];
    // Identity check: parity means the SAME object the standard road would send.
    expect(openBuildArg.gitInfo).toBe(GIT_INFO);
    expect(openBuildArg.baseFingerprints).toEqual({ ios: 'BASE_FP' });
    expect(openBuildArg.gateMetadata.ios).toEqual({ engineClass: 'hermes' });
    expect(result).toEqual({ url: 'http://app/build?x=1' });

    logSpy.mockRestore();
  });

  it('mirrors the staged S3 keys + placeholder onto the per-platform build config', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    await stagedRun(mockOptions());

    const openBuildArg = mockOpenBuild.mock.calls[0][0];
    expect(openBuildArg.buildRunConfig.ios.s3Key).toBe(ASYNC_UPLOAD_S3_KEY_PLACEHOLDER);
    expect(openBuildArg.buildRunConfig.ios.jsBundleS3Key).toBe('js-s3-key');
    expect(openBuildArg.buildRunConfig.ios.bundleSizeMb).toBe(1.5);
    // No assets produced (assetsDest undefined) -> no assetsS3Key.
    expect(openBuildArg.buildRunConfig.ios.assetsS3Key).toBeUndefined();

    logSpy.mockRestore();
  });

  it('sends ONLY the fields BuildRunConfigPlatformInput accepts on the platform config', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    await stagedRun(mockOptions());

    const { ios } = mockOpenBuild.mock.calls[0][0].buildRunConfig;
    expect(keysTheApiRejects(ios)).toEqual([]);
    // The server stamps baseReference from the top-level baseFingerprint; the
    // CLI must never send it (the api rejects the whole openBuild if it does).
    expect(ios).not.toHaveProperty('baseReference');

    logSpy.mockRestore();
  });

  // SHERLO-1894: the manifest S3 key rides onto the platform config ONLY when the
  // upload produced one. Absent -> nothing extra is sent (old-API / bail-open).
  it('mirrors manifestS3Key onto the build config when the manifest was uploaded', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    mockUploadStagedArtifacts.mockResolvedValue({
      jsBundleS3Key: 'js-s3-key',
      manifestS3Key: 'manifest-s3-key',
    });

    await stagedRun(mockOptions());

    const openBuildArg = mockOpenBuild.mock.calls[0][0];
    expect(openBuildArg.buildRunConfig.ios.manifestS3Key).toBe('manifest-s3-key');

    logSpy.mockRestore();
  });

  it('the staged road uploads each platform with the phone side built for it', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    mockUploadStagedArtifacts.mockResolvedValue({ jsBundleS3Key: 'js-s3-key' });

    await stagedRun(mockOptions());

    expect(mockUploadStagedArtifacts).toHaveBeenCalledWith(
      expect.objectContaining({ platform: 'ios', phoneSide: PHONE_SIDES.ios })
    );

    logSpy.mockRestore();
  });

  it('a staged push of an app whose config names no id hands the built app it holds to the phone side maker, so the platform gets its phone side', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    // The local build cache keeps the twin of the stored app build this push reuses.
    const buildCache = fs.mkdtempSync(path.join(os.tmpdir(), 'staged-build-cache-'));
    const cacheKey = cacheKeyOf({
      baseFingerprint: 'BASE_FP',
      platform: 'ios',
      settings: {},
      linksSherlo: true,
    });
    const twin = path.join(buildCache, cacheKey, 'Acme.app');
    fs.mkdirSync(twin, { recursive: true });
    mockGetValidatedCommandParams.mockReturnValue({
      projectRoot: '/proj',
      credential: PROJECT_TOKEN_CREDENTIAL,
      devices: [IOS_DEVICE],
      buildCache,
      wait: false,
    } as any);

    const heldByTheRun = await stagedRun(mockOptions())
      .then(() => mockPhoneSidesOf.mock.calls[0][2]('ios'))
      .finally(() => {
        fs.rmSync(buildCache, { recursive: true, force: true });
        logSpy.mockRestore();
      });

    expect(mockPhoneSidesOf).toHaveBeenCalledWith(expect.anything(), ['ios'], expect.any(Function));
    expect(heldByTheRun).toBe(twin);
  });

  it('does NOT set manifestS3Key when no manifest was uploaded (bail-open, nothing extra sent)', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    mockUploadStagedArtifacts.mockResolvedValue({ jsBundleS3Key: 'js-s3-key' });

    await stagedRun(mockOptions());

    const openBuildArg = mockOpenBuild.mock.calls[0][0];
    expect('manifestS3Key' in openBuildArg.buildRunConfig.ios).toBe(false);

    logSpy.mockRestore();
  });

  it("a gate answer with a same-code test index uploads nothing, opens no build and prints that test's link", async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    mockCheckStagedGate.mockResolvedValue({ outcome: 'fast', diff: [], sameCodeBuildIndex: 5 });
    mockGetAppBuildUrl.mockReturnValue('http://app/build/5');

    const result = await stagedRun(mockOptions());

    expect(mockUploadStagedArtifacts).not.toHaveBeenCalled();
    expect(mockGetStagedUploadUrls).not.toHaveBeenCalled();
    expect(mockOpenBuild).not.toHaveBeenCalled();
    expect(mockGetAppBuildUrl).toHaveBeenCalledWith(expect.objectContaining({ buildIndex: 5 }));
    expect(result).toEqual({ url: 'http://app/build/5' });
    const out = logSpy.mock.calls.map((call) => call.join(' ')).join('\n');
    expect(out).toContain(
      'Nothing changed since the last test on this branch, so no new test started. See that test: http://app/build/5'
    );

    logSpy.mockRestore();
  });

  it('platforms that answer different same-code tests, or one that answers none, push as today', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    mockGetPlatformsToTest.mockReturnValue(['ios', 'android'] as any);
    mockGetBuildRunConfig.mockReturnValue({
      ios: { devices: [], s3Key: 'unset' },
      android: { devices: [], s3Key: 'unset' },
    } as any);
    mockGetStagedUploadUrls.mockResolvedValue({
      stagedPresignedUploadUrls: {
        ios: { jsBundle: { s3Key: 'js-ios', url: 'u' } },
        android: { jsBundle: { s3Key: 'js-android', url: 'u' } },
      },
    });

    // The first two asks are the probe, the next two the identity ask, one per platform.
    mockCheckStagedGate
      .mockResolvedValueOnce({ outcome: 'fast', diff: [] })
      .mockResolvedValueOnce({ outcome: 'fast', diff: [] })
      .mockResolvedValueOnce({ outcome: 'fast', diff: [], sameCodeBuildIndex: 5 })
      .mockResolvedValueOnce({ outcome: 'fast', diff: [], sameCodeBuildIndex: 6 });
    await stagedRun(mockOptions());
    expect(mockOpenBuild).toHaveBeenCalledTimes(1);

    mockOpenBuild.mockClear();
    mockCheckStagedGate
      .mockResolvedValueOnce({ outcome: 'fast', diff: [] })
      .mockResolvedValueOnce({ outcome: 'fast', diff: [] })
      .mockResolvedValueOnce({ outcome: 'fast', diff: [], sameCodeBuildIndex: 5 })
      .mockResolvedValueOnce({ outcome: 'fast', diff: [] });
    await stagedRun(mockOptions());
    expect(mockOpenBuild).toHaveBeenCalledTimes(1);

    logSpy.mockRestore();
  });

  it('a gate that refuses the bundle hands the one git read to the build road, which reads git no more', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    mockBuildThenPush.mockResolvedValue({ url: 'http://built' });
    mockCheckStagedGate
      .mockResolvedValueOnce({ outcome: 'fast', diff: [] })
      .mockResolvedValueOnce({ outcome: 'not-stageable', diff: [] });

    await stagedRun(mockOptions());

    expect(mockGetGitInfo).toHaveBeenCalledTimes(1);
    expect(mockBuildThenPush).toHaveBeenCalledWith(
      expect.objectContaining({ gitInfo: await mockGetGitInfo.mock.results[0].value })
    );

    logSpy.mockRestore();
  });

  it('a gate answer with no same-code test index pushes as today', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    await stagedRun(mockOptions());

    expect(mockOpenBuild).toHaveBeenCalledTimes(1);
    const lastGateRequest = mockCheckStagedGate.mock.calls.at(-1)?.[0];
    expect(lastGateRequest).toMatchObject({ bundleHash: 'abc123', gitBranch: 'my-branch' });
    // The gate ask carries the same devices the build config will, so a changed list is never
    // pointed at the old test.
    expect(lastGateRequest.devices).toBe(mockGetBuildRunConfig.mock.results[0].value.ios.devices);
    expect(mockOpenBuild.mock.calls[0][0].buildRunConfig.ios.bundleHash).toBe('abc123');
    const out = logSpy.mock.calls.map((call) => call.join(' ')).join('\n');
    expect(out).not.toContain('Nothing changed since the last test');

    logSpy.mockRestore();
  });

  it('a split job that answers same-code still joins the run: the other job may have changed', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    mockCheckStagedGate.mockResolvedValue({ outcome: 'fast', diff: [], sameCodeBuildIndex: 5 });
    mockJoinTheRun.mockResolvedValue({ build: { index: 7 }, waitingFor: [] });

    await stagedRun({ platform: 'ios', runId: 'one-ci-run' });

    expect(mockJoinTheRun).toHaveBeenCalledTimes(1);
    const out = logSpy.mock.calls.map((call) => call.join(' ')).join('\n');
    expect(out).not.toContain('Nothing changed since the last test');

    logSpy.mockRestore();
  });

  it("a split job's join carries the platform's bundle hash", async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    mockJoinTheRun.mockResolvedValue({ build: { index: 7 }, waitingFor: [] });

    await stagedRun({ platform: 'ios', runId: 'one-ci-run' });

    const joined = mockJoinTheRun.mock.calls[0][0];
    expect(joined.request.buildRunConfig.ios?.bundleHash).toBe('abc123');

    logSpy.mockRestore();
  });
});

// ---------------------------------------------------------------------------
// A fingerprint that cannot be computed: no stored app build can be matched, so the build road
// takes every platform. Nothing is exited, asked of the gate or bundled (ruling item 23).
// ---------------------------------------------------------------------------

describe('the build settings of the app build', () => {
  it('the staged gate is asked with the build settings digest, so a changed build setting builds the app again', async () => {
    const buildSettings = { env: { API_URL: 'https://staging.example.com' } };
    mockGetValidatedCommandParams.mockReturnValue({
      projectRoot: '/proj',
      credential: PROJECT_TOKEN_CREDENTIAL,
      devices: [IOS_DEVICE],
      buildSettings,
    } as any);
    mockGetPlatformsToTest.mockReturnValue(['ios'] as any);
    mockComputeBaseFingerprint.mockResolvedValue({ ios: { hash: 'BASE_FP' } } as any);
    mockCheckStagedGate.mockResolvedValue({ outcome: 'not-stageable', diff: [] });
    mockBuildThenPush.mockResolvedValue({ url: 'http://app/built' });

    await stagedRun(mockOptions());

    expect(mockCheckStagedGate).toHaveBeenCalledWith(
      expect.objectContaining({ buildSettingsDigest: buildSettingsDigest(buildSettings, 'ios') })
    );
  });
});

describe('a fingerprint that cannot be computed', () => {
  it('hands every platform to the build road, with no exit and no gate question', async () => {
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation((code?: number) => {
      throw new Error(`process.exit(${code})`);
    });
    mockGetValidatedCommandParams.mockReturnValue({
      projectRoot: '/proj',
      credential: PROJECT_TOKEN_CREDENTIAL,
      devices: [IOS_DEVICE],
    } as any);
    mockGetPlatformsToTest.mockReturnValue(['ios', 'android'] as any);
    const unavailable = { hash: '', debugMessage: 'No base binary found' };
    mockComputeBaseFingerprint.mockResolvedValue({ android: unavailable, ios: unavailable } as any);
    mockBuildThenPush.mockResolvedValue({ url: 'http://app/built' });

    const result = await stagedRun(mockOptions());

    expect(mockBuildThenPush).toHaveBeenCalledTimes(1);
    expect(mockBuildThenPush.mock.calls[0][0].refusals.map((r) => r.platform)).toEqual([
      'ios',
      'android',
    ]);
    expect(mockCheckStagedGate).not.toHaveBeenCalled();
    expect(mockBuildBundleForPlatform).not.toHaveBeenCalled();
    expect(exitSpy).not.toHaveBeenCalled();
    expect(result).toEqual({ url: 'http://app/built' });

    exitSpy.mockRestore();
  });

  it('a push with no fingerprint checks the login before it builds', async () => {
    mockGetValidatedCommandParams.mockReturnValue({
      projectRoot: '/proj',
      credential: PROJECT_TOKEN_CREDENTIAL,
      devices: [IOS_DEVICE],
    } as any);
    mockGetPlatformsToTest.mockReturnValue(['ios'] as any);
    mockComputeBaseFingerprint.mockResolvedValue({
      ios: { hash: '', debugMessage: 'No base binary found' },
    } as any);
    mockBuildThenPush.mockResolvedValue({ url: 'http://app/built' });

    await stagedRun(mockOptions());

    expect(mockBuildThenPush.mock.calls[0][0].proveLoginFirst).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Live capture plan (SHERLO-1919): the command EXPLAINS its own decision, then
// closes with the Review URL LAST (SHERLO-1937: no "Build created" line).
// ---------------------------------------------------------------------------

describe('live capture plan', () => {
  const ANDROID_DEVICE = { ...IOS_DEVICE, id: 'test-pixel' };

  /** A module manifest whose story-closure count is `storyCount` (the "M"). */
  function manifest(storyCount: number): any {
    const storyClosures: Record<string, unknown> = {};
    for (let i = 0; i < storyCount; i++) storyClosures[`story-${i}`] = {};
    return {
      raw: Buffer.from('{"v":1}'),
      parsed: { version: 1, header: {}, moduleHashes: {}, storyClosures },
    };
  }

  /** Wire up every mock for a live run; per-test overrides refine from here. */
  function setup({
    platforms = ['ios'],
    include,
    storyCount = 22,
    openBuildReturn,
  }: {
    platforms?: Array<'ios' | 'android'>;
    include?: string[];
    storyCount?: number;
    openBuildReturn: any;
  }): void {
    mockGetValidatedCommandParams.mockReturnValue({
      projectRoot: '/proj',
      credential: PROJECT_TOKEN_CREDENTIAL,
      devices: platforms.map((p) => (p === 'ios' ? IOS_DEVICE : ANDROID_DEVICE)),
      wait: false,
    } as any);
    mockGetPlatformsToTest.mockReturnValue(platforms as any);
    mockComputeBaseFingerprint.mockResolvedValue({
      android: { hash: 'BASE_FP' },
      ios: { hash: 'BASE_FP' },
    } as any);
    mockCheckStagedGate.mockResolvedValue({ outcome: 'fast', diff: [] });
    mockBuildBundleForPlatform.mockResolvedValue(
      bundleResult({ moduleManifest: manifest(storyCount) })
    );
    mockBuildGateMetadata.mockResolvedValue({ engineClass: 'hermes' } as any);
    mockGetStagedUploadUrls.mockResolvedValue({
      stagedPresignedUploadUrls: Object.fromEntries(
        platforms.map((p) => [p, { jsBundle: { s3Key: `js-${p}`, url: `http://s3/${p}` } }])
      ),
    });
    mockUploadStagedArtifacts.mockResolvedValue({ jsBundleS3Key: 'js-key' });
    mockGetBuildRunConfig.mockReturnValue(
      Object.fromEntries(platforms.map((p) => [p, { devices: [], s3Key: 'unset' }])) as any
    );
    if (include) {
      mockGetBuildRunConfig.mockReturnValue({
        include,
        ...Object.fromEntries(platforms.map((p) => [p, { devices: [], s3Key: 'unset' }])),
      } as any);
    }
    mockGetGitInfo.mockResolvedValue({ commitHash: 'c', branchName: 'b', commitName: 'm' } as any);
    mockOpenBuild.mockResolvedValue(openBuildReturn);
    mockGetAppBuildUrl.mockReturnValue('http://app/build');
  }

  function printed(logSpy: ReturnType<typeof vi.spyOn>): string {
    return logSpy.mock.calls.map((c: unknown[]) => c.join(' ')).join('\n');
  }

  it("Case 2: partial capture WITH a per-platform reason - the fraction on the test's row, the story files under it, and no reason", async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    setup({
      storyCount: 22,
      openBuildReturn: {
        build: {
          index: 7,
          diffScopeInfo: {
            isFullCapture: false,
            platforms: { ios: { reason: 'SharedButton.tsx changed' } },
          },
        },
        buildRun: {
          config: {
            ios: {
              devices: [],
              captureScope: {
                full: false,
                storyFilePaths: [
                  'src/components/Storefront/Storefront.stories.tsx',
                  'src/components/Cart/Cart.stories.tsx',
                ],
              },
            },
          },
        },
      },
    });

    await stagedRun(mockOptions());

    const out = printed(logSpy);
    expect(out).toContain('Test 7      ✔ Started: 2 of 22 stories on 1 device');
    // The reason a partial capture took what it took is `sherlo view <n> --json`'s; the story files
    // it captures are listed under the test's row, each one a change reaches marked `~`.
    expect(out).not.toContain('SharedButton.tsx changed');
    expect(out).toContain('~ src/components/Storefront/Storefront.stories.tsx');
    expect(out).toContain('~ src/components/Cart/Cart.stories.tsx');
    expect(out).not.toContain('Planned the capture');

    logSpy.mockRestore();
  });

  it("a joined staged job prints no capture plan, only the run's link", async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    setup({
      openBuildReturn: undefined,
    });
    mockJoinTheRun.mockResolvedValue({ build: { index: 7 }, waitingFor: [] });

    await stagedRun({ platform: 'ios', runId: 'one-ci-run' });

    expect(mockJoinTheRun).toHaveBeenCalledTimes(1);
    expect(mockOpenBuild).not.toHaveBeenCalled();
    const out = printed(logSpy);
    expect(out).not.toContain('Started:');
    expect(out).not.toContain('stories');
    expect(out).toContain('http://app/build');

    logSpy.mockRestore();
  });

  it('Case 4: full capture - all stories, and never the build-wide fullCaptureTriggerReason (a machine code)', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    setup({
      openBuildReturn: {
        build: {
          index: 7,
          diffScopeInfo: {
            isFullCapture: true,
            fullCaptureTriggerReason: 'native code changed - everything re-shot',
          },
        },
        buildRun: {
          config: { ios: { devices: [], captureScope: { full: true, storyFilePaths: [] } } },
        },
      },
    });

    await stagedRun(mockOptions());

    const out = printed(logSpy);
    expect(out).toContain('Test 7      ✔ Started: all 22 stories on 1 device');
    expect(out).not.toContain('everything re-shot');
    // Inversion: an empty list on a full capture is "everything", never "nothing".
    expect(out).not.toContain('capturing 0');
    expect(out).not.toContain('nothing');

    logSpy.mockRestore();
  });

  /** A full capture on one platform, with the server's reason for it. */
  function fullCaptureBecause(reason: string): any {
    return {
      build: {
        index: 7,
        diffScopeInfo: { isFullCapture: true, platforms: { ios: { reason } } },
      },
      buildRun: {
        config: { ios: { devices: [], captureScope: { full: true, storyFilePaths: [] } } },
      },
    };
  }

  it('a project with no main branch prints the branching-off warning and drops the reason from the Started row', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    setup({ openBuildReturn: fullCaptureBecause('no main branch is set') });

    await stagedRun(mockOptions());

    expect(printed(warnSpy)).toContain('! Branching is off: this project has no main branch.');
    expect(printed(warnSpy)).toContain('/project?t=team&p=3');
    expect(printed(logSpy)).toContain('Test 7      ✔ Started: all 22 stories on 1 device');
    expect(printed(logSpy)).not.toContain('no main branch is set');

    logSpy.mockRestore();
    warnSpy.mockRestore();
  });

  it('a project with a main branch prints no branching-off warning', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    setup({ openBuildReturn: fullCaptureBecause('native code changed') });

    await stagedRun(mockOptions());

    expect(printed(warnSpy)).not.toContain('Branching is off');
    expect(printed(logSpy)).toContain('native code changed');

    logSpy.mockRestore();
    warnSpy.mockRestore();
  });

  it('Case 3: nothing to capture - none of the bundle needs capture, no "Build created" closer', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    setup({
      storyCount: 22,
      openBuildReturn: {
        build: {
          index: 7,
          diffScopeInfo: {
            isFullCapture: false,
            platforms: { ios: { reason: 'no change reaches any story' } },
          },
        },
        buildRun: {
          config: { ios: { devices: [], captureScope: { full: false, storyFilePaths: [] } } },
        },
      },
    });

    await stagedRun(mockOptions());

    const out = printed(logSpy);
    // A decision of none that the server did not close at open still starts the test.
    expect(out).toContain('Test 7      ✔ Started: 0 of 22 stories on 1 device');
    expect(out).not.toContain('no change reaches any story');
    // No "Build created" line (SHERLO-1937) - the Review URL is the ending.
    expect(out).not.toContain('Build created');
    expect(out).toContain('🔗 Review: http://app/build');
    expect(out).not.toContain('running on devices');

    logSpy.mockRestore();
  });

  it('Case 7: full capture with NO reason says all stories and nothing after them', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    setup({
      storyCount: 22,
      openBuildReturn: {
        // Full capture recorded, but no reason available (older server / degraded).
        build: { index: 7, diffScopeInfo: { isFullCapture: true } },
        buildRun: {
          config: { ios: { devices: [], captureScope: { full: true, storyFilePaths: [] } } },
        },
      },
    });

    await stagedRun(mockOptions());

    const out = printed(logSpy);
    expect(out).toContain('Test 7      ✔ Started: all 22 stories on 1 device\n');
    expect(out).not.toContain("couldn't work out");

    logSpy.mockRestore();
  });

  it('renders a partial WITHOUT a reason (forward-compat degrade): the count alone', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    setup({
      storyCount: 8,
      openBuildReturn: {
        // diffScopeInfo has NO per-platform reason yet (api PR not landed), and this
        // is not a full capture, so the why line is omitted entirely.
        build: { index: 7, diffScopeInfo: { isFullCapture: false } },
        buildRun: {
          config: {
            ios: {
              devices: [],
              captureScope: {
                full: false,
                storyFilePaths: ['src/components/x/X.stories.tsx'],
              },
            },
          },
        },
      },
    });

    await stagedRun(mockOptions());

    const out = printed(logSpy);
    expect(out).toContain('Test 7      ✔ Started: 1 of 8 stories on 1 device');
    // The story file is listed under the row, by its path while the module map gives no title.
    expect(out).toContain('~ src/components/x/X.stories.tsx');

    logSpy.mockRestore();
  });

  it('prints NO plan block when captureScope is absent, but still closes with the URL', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    setup({
      openBuildReturn: {
        build: { index: 7 },
        buildRun: { config: { ios: { devices: [] } } }, // no captureScope
      },
    });

    await stagedRun(mockOptions());

    const out = printed(logSpy);
    // No count: no assertion of a decision the server never made.
    expect(out).toContain('Test 7      ✔ Started: on 1 device');
    expect(out).not.toContain('stories');
    // No "Build created" line (SHERLO-1937) - the link is never withheld though.
    expect(out).not.toContain('Build created');
    expect(out).not.toContain('running on devices');
    expect(out).toContain('🔗 Review: http://app/build');

    logSpy.mockRestore();
  });

  it('Case 5: platforms disagree - one partial captures, one reuses everything', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    setup({
      platforms: ['ios', 'android'],
      storyCount: 22,
      openBuildReturn: {
        build: {
          index: 7,
          diffScopeInfo: {
            isFullCapture: false,
            platforms: {
              ios: { reason: 'ProductCardPlatformNote.ios.tsx changed' },
              android: { reason: 'the change never reaches the Android app' },
            },
          },
        },
        buildRun: {
          config: {
            ios: {
              devices: [],
              captureScope: {
                full: false,
                storyFilePaths: ['src/components/Storefront/ProductCard.stories.tsx'],
              },
            },
            android: { devices: [], captureScope: { full: false, storyFilePaths: [] } },
          },
        },
      },
    });

    await stagedRun(mockOptions());

    const out = printed(logSpy);
    expect(out).toContain(
      'Test 7      ✔ Started: 🍎 iOS 1 of 22 stories, 🤖 Android 0 of 22 stories, on 2 devices'
    );
    // No "Build created" line (SHERLO-1937) - even though iOS captured a story,
    // there is no "- running on devices" suffix either.
    expect(out).not.toContain('Build created');
    expect(out).not.toContain('running on devices');

    logSpy.mockRestore();
  });

  // ORDERING: the Review URL prints LAST - after the capture plan, never before
  // it (SHERLO-1919 ordering change; SHERLO-1937 dropped the "Build created" line
  // that used to sit between the plan and the URL).
  it('prints the Review URL LAST, after the capture plan, with no "Build created" line', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    setup({
      storyCount: 22,
      openBuildReturn: {
        build: {
          index: 7,
          diffScopeInfo: { isFullCapture: false, platforms: { ios: { reason: 'x changed' } } },
        },
        buildRun: {
          config: {
            ios: {
              devices: [],
              captureScope: { full: false, storyFilePaths: ['src/components/x/X.stories.tsx'] },
            },
          },
        },
      },
    });

    await stagedRun(mockOptions());

    const out = printed(logSpy);
    const planIdx = out.indexOf('1 of 22 stories');
    const urlIdx = out.indexOf('🔗 Review:');
    expect(planIdx).toBeGreaterThanOrEqual(0);
    expect(urlIdx).toBeGreaterThan(planIdx);
    expect(out).not.toContain('Build created');

    logSpy.mockRestore();
  });

  it('renders a mix: one full platform, one partial platform', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    setup({
      platforms: ['ios', 'android'],
      storyCount: 10,
      openBuildReturn: {
        build: {
          index: 7,
          diffScopeInfo: {
            isFullCapture: false,
            fullCaptureTriggerReason: 'native-changed',
            platforms: { android: { reason: 'x.tsx changed' } },
          },
        },
        buildRun: {
          config: {
            ios: { devices: [], captureScope: { full: true, storyFilePaths: [] } },
            android: {
              devices: [],
              captureScope: { full: false, storyFilePaths: ['src/components/x/X.stories.tsx'] },
            },
          },
        },
      },
    });

    await stagedRun(mockOptions());

    const out = printed(logSpy);
    expect(out).toContain(
      'Test 7      ✔ Started: 🍎 iOS all 10 stories, 🤖 Android 1 of 10 stories, on 2 devices'
    );

    logSpy.mockRestore();
  });

  // The fraction is MANIFEST-denominated, so --include never moves it. Same M,
  // same "2 of 22" label, whether include is unset, matches a subset, or nothing.
  it.each([
    ['no --include', undefined],
    ['--include matching a subset', ['Sanity', 'Storefront']],
    ['--include matching nothing', ['DoesNotExist']],
  ])('the fraction is unchanged by %s (--include invariant)', async (_name, include) => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    setup({
      include: include as string[] | undefined,
      storyCount: 22,
      openBuildReturn: {
        build: { index: 7, diffScopeInfo: { isFullCapture: false } },
        buildRun: {
          config: {
            ios: {
              devices: [],
              captureScope: {
                full: false,
                storyFilePaths: [
                  'src/components/a/A.stories.tsx',
                  'src/components/b/B.stories.tsx',
                ],
              },
            },
          },
        },
      },
    });

    await stagedRun(mockOptions());

    const out = printed(logSpy);
    // The exact fraction is pinned so the invariant is stated, not inferred.
    expect(out).toContain('Test 7      ✔ Started: 2 of 22 stories');

    logSpy.mockRestore();
  });

  // DISPLAY ONLY. The openBuild request (the decision inputs) must not move
  // because the response now carries a diff-scope decision.
  it('does NOT alter the openBuild request or the buildRunConfig when printing the plan', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    setup({
      openBuildReturn: {
        build: {
          index: 7,
          diffScopeInfo: { isFullCapture: false, platforms: { ios: { reason: 'x changed' } } },
        },
        buildRun: {
          config: {
            ios: {
              devices: [],
              captureScope: { full: false, storyFilePaths: ['src/components/x/X.stories.tsx'] },
            },
          },
        },
      },
    });

    await stagedRun(mockOptions());

    const openBuildArg = mockOpenBuild.mock.calls[0][0];
    // Nothing about the decision inputs moved: no diff-scope field is sent, and the
    // request carries only the staged wiring it always did.
    expect('captureScope' in openBuildArg.buildRunConfig.ios).toBe(false);
    expect('diffScopeInfo' in openBuildArg).toBe(false);
    expect(openBuildArg.buildRunConfig.ios.s3Key).toBe(ASYNC_UPLOAD_S3_KEY_PLACEHOLDER);
    expect(openBuildArg.buildRunConfig.ios.jsBundleS3Key).toBe('js-key');

    logSpy.mockRestore();
  });
});

// ---------------------------------------------------------------------------
// Server-bypassed build (SHERLO-1952): the API closed the build itself without a
// device run (0 captured, >0 inherited). The CLI must stop pointing at the
// review page (SHERLO-1974) and stop implying device work happened, in BOTH
// modes. Detection is off the openBuild COUNTS. In --wait mode the compact closer
// comes from the poll (waitForBuildResult, mocked here). In non-wait mode it
// comes from a single guarded getBuildStatus read (fetchServerBypassReason,
// mocked here); if that read yields no reason the CLI falls back to today's
// Review URL - a working link beats silence.
// ---------------------------------------------------------------------------

describe('server-bypassed build (SHERLO-1952)', () => {
  let exitSpy: ReturnType<typeof vi.spyOn>;

  /**
   * Wire a run whose openBuild response reports the given diffScopeInfo counts.
   * `wait` toggles --wait; `bypassed` picks the count shape (0/>0 vs a normal
   * partial capture).
   */
  function setup({ wait, bypassed }: { wait: boolean; bypassed: boolean }): void {
    mockGetValidatedCommandParams.mockReturnValue({
      projectRoot: '/proj',
      credential: PROJECT_TOKEN_CREDENTIAL,
      devices: [IOS_DEVICE],
      wait,
      waitTimeout: undefined,
    } as any);
    mockGetPlatformsToTest.mockReturnValue(['ios'] as any);
    mockComputeBaseFingerprint.mockResolvedValue({
      android: { hash: 'BASE_FP' },
      ios: { hash: 'BASE_FP' },
    } as any);
    mockCheckStagedGate.mockResolvedValue({ outcome: 'fast', diff: [] });
    mockBuildBundleForPlatform.mockResolvedValue(bundleResult());
    mockBuildGateMetadata.mockResolvedValue({ engineClass: 'hermes' } as any);
    mockGetStagedUploadUrls.mockResolvedValue({
      stagedPresignedUploadUrls: { ios: { jsBundle: { s3Key: 'js', url: 'http://s3/js' } } },
    });
    mockUploadStagedArtifacts.mockResolvedValue({ jsBundleS3Key: 'js' });
    mockGetBuildRunConfig.mockReturnValue({ ios: { devices: [], s3Key: 'unset' } } as any);
    mockGetGitInfo.mockResolvedValue({ commitHash: 'c', branchName: 'b', commitName: 'm' } as any);
    mockGetAppBuildUrl.mockReturnValue('http://app/build');
    mockWaitForBuildResult.mockResolvedValue(0);

    const diffScopeInfo = bypassed
      ? { capturedSnapshotCount: 0, inheritedSnapshotCount: 12 }
      : { capturedSnapshotCount: 3, inheritedSnapshotCount: 9 };

    mockOpenBuild.mockResolvedValue({
      build: { index: 7, diffScopeInfo },
      // No captureScope -> no plan block; keeps these tests focused on the closer.
      buildRun: { config: { ios: { devices: [] } } },
    });
  }

  function printed(logSpy: ReturnType<typeof vi.spyOn>): string {
    return logSpy.mock.calls.map((c: unknown[]) => c.join(' ')).join('\n');
  }

  beforeEach(() => {
    // --wait exits the process with the code; make that inert so the test can
    // inspect what was printed and how waitForBuildResult was called.
    exitSpy = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as any);
  });

  afterEach(() => {
    exitSpy.mockRestore();
  });

  it('--wait: withholds the Review URL, makes NO non-wait read, flags the bypass to the poll', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    setup({ wait: true, bypassed: true });

    await stagedRun(mockOptions());

    const out = printed(logSpy);
    // No review URL here - the --wait poll's closer speaks for the build instead.
    expect(out).not.toContain('🔗 Review');
    expect(out).not.toContain('http://app/build');

    expect(mockWaitForBuildResult).toHaveBeenCalledTimes(1);
    expect(mockWaitForBuildResult.mock.calls[0][0]).toMatchObject({ serverBypassed: true });
    // The non-wait single read is exclusive to the non-wait path.
    expect(mockFetchServerBypassReason).not.toHaveBeenCalled();

    logSpy.mockRestore();
  });

  it('NON-wait: prints the compact closer naming the test and NO Review URL', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    setup({ wait: false, bypassed: true });
    mockFetchServerBypassReason.mockResolvedValue({
      reason: 'no change reaches any story',
      storyWaits: false,
    });

    await stagedRun(mockOptions());

    const out = printed(logSpy);
    expect(out).toContain('Test 7      ✔ Finished: nothing to test: no change reaches any story');
    // The whole point: no URL of any kind on the bypassed path.
    expect(out).not.toContain('🔗 Review');
    expect(out).not.toContain('http://app/build');

    // One getBuildStatus read against the already-closed build; no polling.
    expect(mockWaitForBuildResult).not.toHaveBeenCalled();
    expect(mockFetchServerBypassReason).toHaveBeenCalledTimes(1);
    expect(mockFetchServerBypassReason.mock.calls[0][0]).toMatchObject({
      token: 'token-value',
      buildIndex: 7,
      projectIndex: 3,
      teamId: 'team',
    });

    logSpy.mockRestore();
  });

  it('NON-wait fallback: reason unavailable -> keeps the Review URL, never a bare closer', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    setup({ wait: false, bypassed: true });
    // The read degraded (network / older API / no per-platform prose).
    mockFetchServerBypassReason.mockResolvedValue({ storyWaits: false });

    await stagedRun(mockOptions());

    const out = printed(logSpy);
    // A working link beats silence; a closer never prints with nothing after the dash.
    expect(out).toContain('🔗 Review: http://app/build');
    expect(out).not.toContain('Nothing needed capturing');

    logSpy.mockRestore();
  });

  it('a test whose quick check ran prints its row after the wait, not before', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    setup({ wait: false, bypassed: false });
    mockOpenBuild.mockResolvedValue({
      build: {
        index: 7,
        diffScopeInfo: { platforms: { ios: { quickCheck: 'RUNNING' } } },
      },
      buildRun: {
        config: { ios: { devices: [], captureScope: { full: false, storyFilePaths: ['a.tsx'] } } },
      },
    });
    let printedWhileWaiting = '';
    mockWaitForQuickCheck.mockImplementationOnce(async () => {
      printedWhileWaiting = printed(logSpy);
      return {
        runStatus: 'inProgress',
        platforms: {
          ios: {
            arrived: true,
            capture: {
              full: false,
              reason: 'src/components/Button/Button.Text.tsx changed',
              storyFiles: ['a.tsx'],
              quickCheck: 'FINISHED',
              storiesChecked: 384,
              storiesLookDifferent: 26,
              storiesCouldNotBeChecked: 51,
              storiesCaptured: 77,
              storiesReused: 307,
            },
          },
        },
      };
    });

    await stagedRun(mockOptions());

    expect(printedWhileWaiting).not.toContain('Started');
    const out = printed(logSpy);
    expect(out).toContain('Started');
    expect(out).toContain('384 checked, after src/components/Button/Button.Text.tsx changed');
    expect(out).toContain('77 captured: 26 look different, 51 could not be checked');

    logSpy.mockRestore();
  });

  it('a test closed at open for nothing to capture waits for no quick check', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    setup({ wait: false, bypassed: true });
    mockFetchServerBypassReason.mockResolvedValue({ reason: 'x', storyWaits: false });

    await stagedRun(mockOptions());

    const answers = mockWaitForQuickCheck.mock.results.map(({ value }) => value);
    await expect(Promise.all(answers)).resolves.toEqual(answers.map(() => undefined));
    expect(printed(logSpy)).not.toContain(QUICK_CHECK_WAITING_WORDS);

    logSpy.mockRestore();
  });

  it('non-bypassed --wait: Review URL prints, serverBypassed=false, ZERO extra reads', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    setup({ wait: true, bypassed: false });

    await stagedRun(mockOptions());

    const out = printed(logSpy);
    expect(out).toContain('🔗 Review: http://app/build');

    expect(mockWaitForBuildResult).toHaveBeenCalledTimes(1);
    expect(mockWaitForBuildResult.mock.calls[0][0]).toMatchObject({ serverBypassed: false });
    // Guard rail 1: a normal build makes NO extra call.
    expect(mockFetchServerBypassReason).not.toHaveBeenCalled();

    logSpy.mockRestore();
  });

  it('non-bypassed NON-wait: Review URL prints and makes ZERO extra reads', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    setup({ wait: false, bypassed: false });

    await stagedRun(mockOptions());

    const out = printed(logSpy);
    expect(out).toContain('🔗 Review: http://app/build');
    expect(mockFetchServerBypassReason).not.toHaveBeenCalled();

    logSpy.mockRestore();
  });

  it('NON-wait bypassed output is pinned', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    setup({ wait: false, bypassed: true });
    mockFetchServerBypassReason.mockResolvedValue({
      reason: 'no change reaches any story',
      storyWaits: false,
    });

    await stagedRun(mockOptions());

    // The test ends on its row, finished: no started row, no next step, no link.
    const out = printed(logSpy);
    expect(
      out.endsWith('Test 7      ✔ Finished: nothing to test: no change reaches any story')
    ).toBe(true);
    expect(out).not.toContain('Started:');
    expect(out).not.toContain('Next step');

    logSpy.mockRestore();
  });

  // Init's grammar: both endings carry the same steps and the same
  // link; without --wait the link sits in the `👉 Next step` section with the command that waits,
  // and with it the link comes LAST, after the verdict the (mocked) wait prints.
  it('non-bypassed output ends on the next step without --wait and on the link with it', async () => {
    const logA = vi.spyOn(console, 'log').mockImplementation(() => {});
    setup({ wait: false, bypassed: false });
    await stagedRun(mockOptions());
    const withoutWait = printed(logA);
    logA.mockRestore();

    vi.clearAllMocks();

    const logB = vi.spyOn(console, 'log').mockImplementation(() => {});
    setup({ wait: true, bypassed: false });
    await stagedRun(mockOptions());
    const withWait = printed(logB);
    logB.mockRestore();

    const steps = withWait.slice(0, withWait.indexOf('🔗 Review:'));
    expect(withoutWait.startsWith(steps)).toBe(true);
    expect(withWait.endsWith('🔗 Review: http://app/build\n')).toBe(true);
    expect(withoutWait).toContain(
      [
        '👉 Next step',
        '════════════',
        '',
        'Review Test 7 when it finishes',
        '   🔗 Review: http://app/build',
        '   To wait for the result: npx sherlo view 7 --wait',
      ].join('\n')
    );
  });

  /* ------------------------------------------------------------------------ *
   * THE CLOSER PRINTS THE ADDRESS ONCE, ON THE LINE WITH THE EMOJI, WHOEVER   *
   * IS READING. The `url=` line a machine used                                *
   * to get above the link is gone: the same address twice on a screen was the *
   * defect. The staged road closes with its own wording, so it needs its own  *
   * cases: the render layer's `results-url` pins say nothing about this line. *
   * ------------------------------------------------------------------------ */

  it('a person at a terminal reads the review address ONCE - no `url=` line', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    setup({ wait: false, bypassed: false });

    await stagedRun(mockOptions());

    const out = printed(logSpy);
    expect(out).toContain('🔗 Review: http://app/build');
    expect(out).not.toContain('url=http://app/build');
    // The address appears exactly once on the whole screen.
    expect(out.split('http://app/build').length - 1).toBe(1);

    logSpy.mockRestore();
  });

  it('under CI the address is printed once too - never a `url=` line', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    process.env.CI = 'true';
    setup({ wait: false, bypassed: false });

    await stagedRun(mockOptions());

    const out = printed(logSpy);
    expect(out).not.toContain('url=');
    expect(out.split('http://app/build').length - 1).toBe(1);

    logSpy.mockRestore();
  });
});
