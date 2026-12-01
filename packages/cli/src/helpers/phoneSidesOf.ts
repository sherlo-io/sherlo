/**
 * THE PHONE SIDES OF A PUSH - one per platform it uploads, built from what the project already
 * tells the CLI: the app's id (../seams/deviceStateAppId; when the project's files name none, the
 * id the app build carries, read through the native build seam) and the SDK's sherlo-core.js as the installed
 * package carries it.
 *
 * The app build read is the one the local build cache keeps for the platform's base fingerprint and
 * build settings: the one this push built or took from the cache, or on the staged road the twin of
 * the stored app build it reuses. A machine whose cache holds none (a fresh CI machine on the
 * staged road) reads no id from it.
 *
 * Bail-open and silent: a platform missing any input gets no phone side and the push goes on as
 * before. No line is printed, so a push's screen is the same with or without one.
 */
import fs from 'fs';
import path from 'path';
import type { Platform } from '@sherlo/api-types';
import { cachedAppBuildOf } from '../commands/test/appBuild/appBuildCacheKeys';
import { type BuildFlags, readBuildSettings } from '../commands/test/appBuild/buildSettings';
import { localBuildCacheFolder } from '../commands/test/appBuild/cacheFolder';
import { findSdkPackageJsonPath } from '../commands/test/readBundledSdkProtocolVersion';
import { appIdOf } from '../seams/deviceStateAppId';
import { nativeBuild } from '../seams/nativeBuild';
import { buildPhoneSide, type PhoneSide } from '../seams/phoneSide';
import type { BaseFingerprints } from './fingerprint';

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
  fingerprints: BaseFingerprints
): Promise<Partial<Record<Platform, PhoneSide>>> {
  const { projectRoot } = commandParams;
  const sdkPackageJson = findSdkPackageJsonPath(projectRoot);
  const phoneSides: Partial<Record<Platform, PhoneSide>> = {};

  for (const platform of platforms) {
    const corePath =
      sdkPackageJson && path.join(path.dirname(sdkPackageJson), CORE_PATH_IN_SDK[platform]);
    const coreSource =
      corePath && fs.existsSync(corePath) ? fs.readFileSync(corePath, 'utf8') : undefined;
    const { hash, preimage } = fingerprints[platform];
    if (!coreSource || !preimage) continue;

    // An id the project's files name wins; the app build is read only when they name none.
    const appIdentity =
      appIdOf(platform, projectRoot) ??
      (await idInTheCachedAppBuild(commandParams, platform, hash));
    // Here a platform with no id gets no phone side, silently: a line saying so belongs here.
    if (!appIdentity) continue;

    phoneSides[platform] = buildPhoneSide({
      platform,
      appIdentity,
      coreSource,
    });
  }
  return phoneSides;
}

/** The app's id inside the app build the local build cache keeps for this push's platform. */
async function idInTheCachedAppBuild(
  commandParams: PushParams,
  platform: Platform,
  baseFingerprint: string | null | undefined
): Promise<string | undefined> {
  if (!baseFingerprint) return undefined;
  const appBuild = cachedAppBuildOf({
    baseFingerprint,
    platform,
    settings: readBuildSettings(commandParams),
    cacheDir: localBuildCacheFolder(commandParams.buildCache),
  });
  return appBuild && nativeBuild().readBuiltAppId(platform, appBuild, commandParams.projectRoot);
}
