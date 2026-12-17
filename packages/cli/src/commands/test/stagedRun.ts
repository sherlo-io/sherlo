/**
 * The STAGED ROAD of `sherlo test` - the JS-only fast path, taken whenever the
 * config declares no simulation (see ./test.ts for the routing).
 *
 * It asks ONE question first: can this commit be tested without a native
 * rebuild? The gate answers from the source fingerprint alone, BEFORE anything
 * is built. On "no" the tool builds the refused platforms itself and pushes
 * them (./appBuild/buildThenPush.ts); nothing is bundled for the staged road.
 *
 * On "yes" it builds a production plain-JS bundle + assets via the project's
 * canonical bundler, re-asks the gate with the REAL bundle-derived identity
 * (the fingerprint probe cannot know the engine class, bundle format or asset
 * inventory without bundling), uploads the bundle to staged S3 slots, and opens
 * a staged build. The server-side gate may still refuse at openBuild with a
 * machine-parseable STAGED_GATE_REFUSAL payload; that is the same answer,
 * arriving later, and is published the same way.
 *
 * Upload-slot decision: staged runs use getStagedUploadUrls (NOT
 * getBuildUploadUrls) - a bundled run has no native binary, so the per-platform
 * config carries the ASYNC_UPLOAD_S3_KEY_PLACEHOLDER for `s3Key` (mirrored
 * server-side) alongside the real jsBundleS3Key / assetsS3Key.
 */
import { GateMetadataByPlatform, Platform } from '@sherlo/api-types';
import { ASYNC_UPLOAD_S3_KEY_PLACEHOLDER } from '@sherlo/shared';
import chalk from 'chalk';
import { Options } from '../../types';
import {
  getAppBuildUrl,
  getBuildRunConfig,
  getGitInfo,
  getPlatformsToTest,
  getValidatedCommandParams,
  reporting,
  throwError,
} from '../../helpers';
import { computeBaseFingerprint, type GateMetadataInput } from '../../helpers/fingerprint';
import { baseFingerprintsOf } from '../../helpers/fingerprint/baseFingerprintsOf';
import type { GitInfo } from '../../helpers/getGitInfo';
import { readHoldingSegments } from '../../helpers/transcriptSink';
import { appBuildThePushHolds, phoneSidesOf } from '../../helpers/phoneSidesOf';
import exitAfterOutput from '../../helpers/exitAfterOutput';
import { THIS_COMMAND } from './constants';
import type { BundleResult } from './buildBundle';
import { checkGate, type GateAnswers } from './askTheStagedGate';
import { parseStagedGateRefusal } from './stagedGateRefusal';
import { buildThenPush, splitRunKeyOf } from './appBuild/buildThenPush';
import {
  type BuildFlags,
  buildSettingsDigestsOf,
  readBuildSettings,
} from './appBuild/buildSettings';
import {
  applyBundleToPlatformConfig,
  realBundleUploadEffects,
  StagedSlotMissingError,
  uploadBundles,
} from './uploadBundles';
import type { StagedUploadKeys } from './uploadStagedArtifacts';
import { buildBundles } from './bundleAndPreview';
import { emitBundleDir } from './emitBundleDir';
import { resolveBaseFingerprintForSuppliedBundle } from './recordedBaseFingerprint';
import { resolveSuppliedBundles } from './suppliedBundle';
import { collectModuleManifests } from './readModuleManifest';
import { printPlatformRowInALog } from './platformRows';
import { openAndEndTheTest } from './startTheTest';

/**
 * The ONLY gate metadata the pre-bundle probe may send: the `none` derivation
 * marker, and nothing else. Nothing has been built at that point, so the probe
 * must not fabricate a single binary-identity dimension it cannot know without
 * opening an APK. SHERLO-1761 excludes none-marked dimensions from the identity
 * diff, so the gate rests this decision on the fingerprint match alone.
 */
const PROBE_GATE_METADATA: GateMetadataInput = { derivedFrom: 'none' };

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

async function stagedRun(passedOptions: Options<THIS_COMMAND>): Promise<{ url: string }> {
  // 1. Validate params.
  const commandParams = await getValidatedCommandParams({ command: THIS_COMMAND, passedOptions });

  // The two bundle-supply roads. They are opposites and only one can run, so the
  // combination is refused rather than resolved by precedence - a caller who passed
  // both is asking for two different things and should be told, not guessed at.
  const bundleDir = passedOptions.bundleDir;
  const emitBundleDirPath = passedOptions.emitBundleDir;
  if (bundleDir !== undefined && emitBundleDirPath !== undefined) {
    throwError({
      message:
        '`--bundle-dir` accepts a prebuilt bundle and `--emit-bundle-dir` produces one, ' +
        'so they cannot be combined. Pass whichever one this run is doing.',
    });
  }

  // 2. Determine which platforms have devices configured. Unreachable in
  //    practice - validateDevices above already refuses an empty/unknown device
  //    list - but a misconfiguration is a TOOL ERROR, not a routing outcome: it
  //    exits without writing any `native-needed` key, because building natively
  //    would not make this project testable either.
  const platformsToTest = getPlatformsToTest(commandParams.devices);
  if (platformsToTest.length === 0) {
    console.log(
      chalk.yellow(
        'No devices configured. Add devices in sherlo.config.json to test on specific platforms.'
      )
    );
    await reporting.flush().finally(() => exitAfterOutput(1));
  }

  // 3. Compute the base fingerprint - identifies which app build to stage
  //    against. A null hash means this project has no staged fast path to take:
  //    every platform goes to the build road (step 4b).
  //    A run that supplies its bundle takes the fingerprint the bundle recorded
  //    when this tree's native inputs still match - the machine that accepts a
  //    bundle has no install to compute one with. See ./recordedBaseFingerprint.
  //    Each platform has its own: a native change rebuilds its platform alone.
  const fingerprints =
    bundleDir !== undefined
      ? await resolveBaseFingerprintForSuppliedBundle({
          bundleDir,
          projectRoot: commandParams.projectRoot,
          platforms: platformsToTest,
          command: THIS_COMMAND,
        })
      : await computeBaseFingerprint(commandParams.projectRoot, { command: THIS_COMMAND });
  /** Each tested platform's base fingerprint, where it could be computed. */
  const baseFingerprints = baseFingerprintsOf(fingerprints, platformsToTest);

  // 5-emit. --emit-bundle-dir: bundle for real, write the triple + sidecar, STOP.
  //   It runs before the routing gate on purpose - producing a bundle directory is
  //   not a test run and asks the server nothing, so it needs no token, opens no
  //   build, and publishes no routing output. See ./emitBundleDir.
  if (emitBundleDirPath !== undefined) {
    await emitBundleDir({
      projectRoot: commandParams.projectRoot,
      platformsToTest,
      bundleDir: emitBundleDirPath,
      baseFingerprints: fingerprints,
      buildSettings: readBuildSettings(commandParams),
    });
    return { url: '' };
  }

  // 4. The credential and its project, resolved before any request (getValidatedCommandParams).
  //    The endpoint every call this road makes is resolved inside the server seam itself
  //    (../../seams/serverCalls), from the token this road hands it.
  const { token, projectIndex, teamId } = commandParams.credential;

  /** A platform the gate refused needs a new app build, and the tool builds it itself. */
  const buildTheRefusedPlatforms = (
    { refusals, storedBuildIndexOf }: Pick<GateAnswers, 'refusals' | 'storedBuildIndexOf'>,
    /** The git read the gate's ask made, when it made one: handed on so git is read once. */
    gitInfo?: GitInfo,
    /** True when no gate question has been asked, so the build road proves login and project first. */
    proveLoginFirst?: boolean
  ): Promise<{ url: string }> =>
    buildThenPush({
      gitInfo,
      proveLoginFirst,
      passedOptions,
      credential: commandParams.credential,
      platformsToTest,
      refusals,
      storedBuildIndexOf,
      fingerprints,
    });

  // 4b. Without a fingerprint no stored app build can be matched to this one, so when a tested
  //    platform has none, every platform goes to the build road (./appBuild), as if the gate had
  //    refused it.
  const aPlatformHasNoFingerprint = platformsToTest.some(
    (platform) => baseFingerprints[platform] === undefined
  );
  if (aPlatformHasNoFingerprint) {
    return buildTheRefusedPlatforms(
      {
        refusals: platformsToTest.map((platform) => ({
          outcome: 'not-stageable',
          platform,
          diff: [],
        })),
        storedBuildIndexOf: {},
      },
      undefined,
      true
    );
  }

  // 6. THE ROUTING GATE, before anything is built (SHERLO-1692). The fingerprint
  //    alone answers "can this commit reuse the registered base?", so a commit
  //    that needs a native build costs a single API call and no bundler run.
  const probeAnswers = await checkGate({
    token,
    platformsToTest,
    baseFingerprints,
    buildSettings: readBuildSettings(commandParams),
    gateMetadata: () => PROBE_GATE_METADATA,
    projectIndex,
    teamId,
  });

  //    A refused platform needs a new app build, and the tool builds it itself (./appBuild).
  if (probeAnswers.refusals.length > 0) {
    return buildTheRefusedPlatforms(probeAnswers);
  }

  // 7. Get the bundle + assets for each platform, and construct gate metadata
  //    from it. Either the bundler produces them here, or the caller already
  //    produced them and `--bundle-dir` accepts them after checking they belong to
  //    this project. Both roads end at the SAME BundleResult, so nothing below
  //    this point knows or cares which one ran.
  let bundles: Partial<Record<Platform, BundleResult>>;
  let gateMetadata: { android?: GateMetadataInput; ios?: GateMetadataInput };

  if (bundleDir !== undefined) {
    ({ results: bundles, gateMetadata } = await resolveSuppliedBundles({
      bundleDir,
      projectRoot: commandParams.projectRoot,
      platformsToTest,
      baseFingerprints,
      // The source-derived metadata was derived beside the bundle, on the machine
      // that had the install to derive it; the acceptor verified the source it
      // came from, so it is sent as recorded.
      gateMetadataFor: async (_platform, _bundleResult, recorded) => recorded,
    }));
  } else {
    ({ results: bundles, gateMetadata } = await buildBundles({
      projectRoot: commandParams.projectRoot,
      platformsToTest,
      buildSettings: readBuildSettings(commandParams),
    }));
  }

  // 8. Re-ask the gate with the REAL bundle-derived identity. Step 6 could only
  //    compare fingerprints; only a built bundle carries the engine class, bundle format,
  //    asset inventory and SDK protocol version the gate diffs. A refusal here is just better informed.
  //    It also names each bundle and the branch: the service alone decides whether the branch's last
  //    test already ran this very code. The branch is read once here; step 11 sends the same object.
  //
  //    The run config is built here too, for its devices: the service compares them with the last
  //    test's. ONE JOB OF A SPLIT CI RUN joins the run its CI run shares instead of opening one
  //    (./appBuild), and its config names every device of the test: the platform the other job
  //    brings carries the async-upload placeholder, so the run waits for it.
  //    What the read says about git (a refused history fetch) is held, and printed where the
  //    transcript puts it: after the platform rows, or before the line that ends the run.
  const { result: gitInfo, release: printGitNotes } = await readHoldingSegments(() =>
    getGitInfo(commandParams.projectRoot, { branchOverride: commandParams.gitBranch })
  );
  const joinKey = splitRunKeyOf(passedOptions as BuildFlags);
  const buildRunConfig = getBuildRunConfig({
    commandParams,
    ...(joinKey ? { wholeTest: true } : {}),
  });
  const identityAnswers = await checkGate({
    token,
    platformsToTest,
    baseFingerprints,
    buildSettings: readBuildSettings(commandParams),
    // Unreachable fallback (buildBundles fills every tested platform or exits): the marker says
    // "I know nothing about this bundle's identity" - never a fabricated dimension.
    gateMetadata: (platform) => gateMetadata[platform] ?? PROBE_GATE_METADATA,
    sameCode: {
      gitBranch: gitInfo.branchName,
      bundleHashOf: (platform) => bundles[platform]?.bundleHash,
      devicesOf: (platform) => buildRunConfig[platform]?.devices,
      include: buildRunConfig.include,
      exclude: buildRunConfig.exclude,
    },
    projectIndex,
    teamId,
  });

  if (identityAnswers.refusals.length > 0) {
    printGitNotes();
    return buildTheRefusedPlatforms(identityAnswers, gitInfo);
  }

  //    Every tested platform points at the same earlier test: this push is that test's code, so
  //    nothing is uploaded and no run starts. The line is content's (cli-same-code-words).
  const sameCodeBuildIndexes = platformsToTest.map(
    (platform) => identityAnswers.sameCodeBuildIndexOf[platform]
  );
  const sameCodeBuildIndex = sameCodeBuildIndexes[0];
  //    A split CI job sees only its own platform, so it never ends here: the other job's platform
  //    may have changed, and that job would wait for this one's build.
  if (
    !joinKey &&
    sameCodeBuildIndex !== undefined &&
    sameCodeBuildIndexes.every((index) => index === sameCodeBuildIndex)
  ) {
    const url = getAppBuildUrl({ buildIndex: sameCodeBuildIndex, projectIndex, teamId });
    printGitNotes();
    console.log(
      `Nothing changed since the last test on this branch, so no new test started. See that test: ${url}`
    );
    return { url };
  }

  //    Both checks said every platform takes its stored app build: each platform's row says which
  //    test it came from (./platformRows).
  const platformRows = platformsToTest.map((platform) =>
    printPlatformRowInALog({
      platform,
      appBuild: 'reused-from-test',
      testIndex: identityAnswers.storedBuildIndexOf[platform],
    })
  );
  printGitNotes();

  // 9. Upload each platform's bundle (+ assets) to staged slots (getStagedUploadUrls - NOT
  //    getBuildUploadUrls), with the phone side read from the app build the push holds: on this
  //    road each stored build's twin. The SAME upload step the standard road runs; ./uploadBundles.
  const heldAppBuildOf = appBuildThePushHolds(commandParams, fingerprints);
  let stagedKeys: Partial<Record<Platform, StagedUploadKeys>>;
  try {
    stagedKeys = await uploadBundles({
      platformsToTest,
      bundles,
      projectIndex,
      teamId,
      phoneSides: await phoneSidesOf(commandParams, platformsToTest, heldAppBuildOf),
      effects: realBundleUploadEffects(token),
    });
  } catch (error) {
    if (!(error instanceof StagedSlotMissingError)) throw error;

    console.log(chalk.red(`\n${error.message}`));
    await reporting.flush().finally(() => exitAfterOutput(1));
    return { url: '' }; // unreachable - satisfies control flow when exit is stubbed
  }

  // 10. Git info was captured before step 8 - IDENTICAL to the standard road (same helper, same override).
  // 11. Put each platform's bundle on the run config built before step 8. This road
  //     uploaded no binary, so `s3Key` carries the async-upload placeholder: the
  //     server mirrors it back and the runner splices the bundle into the
  //     registered base instead.
  for (const platform of platformsToTest) {
    const platformConfig = buildRunConfig[platform];
    const keys = stagedKeys[platform];
    const bundleResult = bundles[platform];
    if (!platformConfig || !keys || !bundleResult) continue;

    platformConfig.s3Key = ASYNC_UPLOAD_S3_KEY_PLACEHOLDER;
    applyBundleToPlatformConfig({
      platformConfig,
      keys,
      bundleSizeMb: bundleResult.bundleSizeMb,
      bundleHash: bundleResult.bundleHash,
    });
  }

  // 12. Open the staged build. The server gate may refuse with a
  //    STAGED_GATE_REFUSAL payload we translate for the user.
  reporting.addBreadcrumb({
    category: 'api',
    message: 'Calling openBuild API (staged)',
    data: { teamId, projectIndex, command: THIS_COMMAND },
    level: 'info',
  });

  // Through the server seam (../../seams/serverCalls), so a pose answers this call instead of
  // the network. The payload is the one this run composed, unchanged; the push facts, the join, the
  // test's row and its ending are the ones every bundled road shares (./startTheTest).
  return openAndEndTheTest({
    passedOptions,
    commandParams,
    platformsToTest,
    joinKey,
    request: {
      teamId,
      projectIndex,
      buildRunConfig,
      gitInfo,
      message: commandParams.message,
      baseFingerprints,
      buildSettingsDigests: buildSettingsDigestsOf(
        readBuildSettings(commandParams),
        platformsToTest
      ),
      gateMetadata: gateMetadata as GateMetadataByPlatform,
    },
    moduleManifests: collectModuleManifests(bundles, platformsToTest),
    platformRows,
    // Safety net: the server gate may still refuse at openBuild even though the
    // checks above said fast (e.g. a base registered between calls). It is the
    // SAME routing answer, so it is published the SAME way.
    refusedAtOpen: (error) => {
      const refusal = parseStagedGateRefusal(error);
      return refusal
        ? buildTheRefusedPlatforms(
            { refusals: [refusal], storedBuildIndexOf: identityAnswers.storedBuildIndexOf },
            gitInfo
          )
        : undefined;
    },
  });
}

export default stagedRun;
