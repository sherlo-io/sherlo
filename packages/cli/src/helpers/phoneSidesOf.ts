/**
 * THE PHONE SIDES OF A PUSH - one per platform it uploads, built from what the project already
 * tells the CLI: the app's id (../seams/deviceStateAppId; when the project's files name none, the
 * id the built app carries, read through the native build seam) and the SDK's sherlo-core.js as the installed
 * package carries it.
 *
 * The built app read is the one the push holds: the app build it just made or took from the cache
 * and is about to upload. A platform that keeps its stored app build holds none on this machine, so
 * the local build cache's twin of it is read, kept for the platform's base fingerprint and build
 * settings; a fresh CI machine has no twin.
 *
 * Never silent, and never failing the push: each platform asked gets its phone side or the reason
 * it has none, which the test start carries as `phoneSideMissing`. No line is printed, so a push's
 * screen is the same with or without one.
 */
import fs from 'fs';
import path from 'path';
import type { PhoneSideMissingReason, Platform } from '@sherlo/api-types';
import { cachedAppBuildOf } from '../commands/test/appBuild/appBuildCacheKeys';
import { type BuildFlags, readBuildSettings } from '../commands/test/appBuild/buildSettings';
import { localBuildCacheFolder } from '../commands/test/appBuild/cacheFolder';
import { findSdkPackageJsonPath } from '../commands/test/readBundledSdkProtocolVersion';
import { appIdOf } from '../seams/deviceStateAppId';
import { nativeBuild } from '../seams/nativeBuild';
import { buildPhoneSide, type PhoneSide } from '../seams/phoneSide';
import type { BaseFingerprints } from './fingerprint';

/** One platform's phone side, or the reason (@sherlo/api-types' closed list) it has none. */
export type PhoneSideOrReason = PhoneSide | { phoneSideMissing: PhoneSideMissingReason };

/** Where the installed SDK package lays sherlo-core.js, per platform (scripts/packSealedCore.js). */
const CORE_PATH_IN_SDK: Record<Platform, string> = {
  ios: 'ios/Resources/assets/sherlo-core.js',
  android: 'android/src/main/assets/sherlo-core.js',
};

/** The push's params this reads: its project, its `build` block and its `--build-cache` folder. */
type PushParams = { projectRoot: string } & Pick<BuildFlags, 'buildCache'>;

export async function phoneSidesOf(
  commandParams: PushParams,
  platforms: Platform[],
  fingerprints: BaseFingerprints,
  /** The app builds the push holds, per platform: none for a platform on its stored app build. */
  appBuildPaths: Partial<Record<Platform, string>> = {}
): Promise<Partial<Record<Platform, PhoneSideOrReason>>> {
  const { projectRoot } = commandParams;
  const sdkPackageJson = findSdkPackageJsonPath(projectRoot);
  const phoneSides: Partial<Record<Platform, PhoneSideOrReason>> = {};

  for (const platform of platforms) {
    const corePath =
      sdkPackageJson && path.join(path.dirname(sdkPackageJson), CORE_PATH_IN_SDK[platform]);
    const coreSource =
      corePath && fs.existsSync(corePath) ? fs.readFileSync(corePath, 'utf8') : undefined;
    if (!coreSource) {
      phoneSides[platform] = { phoneSideMissing: 'no-core-file' };
      continue;
    }

    // An id the project's files name wins; the built app is read only when they name none.
    const namedId = appIdOf(platform, projectRoot);
    const builtApp = namedId
      ? undefined
      : (appBuildPaths[platform] ??
        cachedTwinOf(commandParams, platform, fingerprints[platform].hash));
    const appIdentity =
      namedId ??
      (builtApp && (await nativeBuild().readBuiltAppId(platform, builtApp, projectRoot)));
    phoneSides[platform] = appIdentity
      ? buildPhoneSide({ platform, appIdentity, coreSource })
      : { phoneSideMissing: builtApp ? 'no-app-id' : 'no-built-app' };
  }
  return phoneSides;
}

/** The app build the local build cache keeps for this push's platform, its stored app build's twin. */
function cachedTwinOf(
  commandParams: PushParams,
  platform: Platform,
  baseFingerprint: string | null | undefined
): string | undefined {
  if (!baseFingerprint) return undefined;
  return cachedAppBuildOf({
    baseFingerprint,
    platform,
    settings: readBuildSettings(commandParams),
    cacheDir: localBuildCacheFolder(commandParams.buildCache),
  });
}
