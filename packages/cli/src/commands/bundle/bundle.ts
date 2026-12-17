/**
 * `sherlo bundle --platform <android|ios> --out <dir>` - bundle one platform's JavaScript and write
 * the bundle, its assets, its module map and its sidecar into `<dir>`, and push nothing.
 *
 * The same writer `sherlo test --emit-bundle-dir` writes with (../test/emitBundleDir), over the
 * same bundler a test run bundles with (../../seams/bundler), so the folder is the one
 * `--bundle-dir` accepts. It needs no token: it reads no login, and nothing leaves the machine.
 * Like `sherlo test`, it installs nothing: the caller installs the app's packages first.
 *
 * Why it exists: Sherlo's own tests need a real app's bundle without a login, a made-up token or
 * a test run around it. `--keep-bundles` keeps each bundle made and takes it again while nothing
 * it was made from changed (./keptBundle, and its honest limit there).
 */
import fs from 'fs';
import path from 'path';
import type { Platform } from '@sherlo/api-types';
import getCommandParams from '../../helpers/getValidatedCommandParams/getCommandParams';
import getNormalizedConfig from '../../helpers/getValidatedCommandParams/getNormalizedConfig';
import getNormalizedOptions from '../../helpers/getValidatedCommandParams/getNormalizedOptions';
import getOptionsWithDefaults from '../../helpers/getValidatedCommandParams/getOptionsWithDefaults';
import throwError from '../../helpers/throwError';
import { emit } from '../../helpers/transcriptSink';
import { BUNDLE_COMMAND } from '../../constants';
import { bundler } from '../../seams/bundler';
import { nativeBuild } from '../../seams/nativeBuild';
import { readBuildSettings } from '../test/appBuild/buildSettings';
import { keptBundlesFolder } from '../test/appBuild/cacheFolder';
import { endOnBundlingFailure } from '../test/bundleAndPreview';
import { emitBundleDir } from '../test/emitBundleDir';
import { keepBundle, keptBundleKey, takeKeptBundle } from './keptBundle';

type BundleOptions = {
  platform?: string;
  out?: string;
  config?: string;
  projectRoot?: string;
  /** `--keep-bundles [dir]`: true when given with no folder. */
  keepBundles?: string | true;
};

async function bundle(passedOptions: BundleOptions): Promise<void> {
  if (passedOptions.platform === undefined) {
    throwError({ message: '`npx sherlo bundle` needs `--platform android` or `--platform ios`.' });
  }

  // The config is read, and an unknown `--platform` refused, as `sherlo test` does both
  // (getCommandParams); no credential is asked for.
  const options = getNormalizedOptions(getOptionsWithDefaults(passedOptions as never));
  const commandParams = getCommandParams(options, getNormalizedConfig(options));
  const bundleDir = writableFolder(passedOptions.out);
  const platform = passedOptions.platform as Platform;
  const buildSettings = readBuildSettings(commandParams);

  // `--keep-bundles`: the key is read before any bundler or fingerprint runs (./keptBundle).
  const storeDir = passedOptions.keepBundles ? keptBundlesFolder(passedOptions.keepBundles) : null;
  const keptKey = storeDir
    ? keptBundleKey({
        projectRoot: options.projectRoot,
        platform,
        buildSettings,
        leaveOut: [bundleDir, storeDir],
      })
    : null;
  if (
    storeDir &&
    keptKey &&
    takeKeptBundle({ storeDir, key: keptKey, platform, outDir: bundleDir })
  ) {
    emit({ kind: 'platform-bundle-kept', platform, bundleDir });
    return;
  }

  await emitBundleDir({
    projectRoot: options.projectRoot,
    platformsToTest: [platform],
    bundleDir,
    baseFingerprints: await nativeBuild().computeFingerprint(options.projectRoot, BUNDLE_COMMAND),
    buildSettings,
    // A failed bundle is worded and ended as `sherlo test` ends one (endOnBundlingFailure).
    bundleFor: async (root, platform, settings) => {
      try {
        return await bundler().bundleFor(root, platform, settings);
      } catch (error) {
        await endOnBundlingFailure(error);
        throw error;
      }
    },
  });

  if (storeDir && keptKey) keepBundle({ storeDir, key: keptKey, platform, outDir: bundleDir });
}

export default bundle;

/**
 * The folder `--out` names, made and proved writable before the bundler runs: a bundle that takes
 * minutes is never made only to find it has nowhere to go.
 */
function writableFolder(out: string | undefined): string {
  if (out === undefined) {
    throwError({
      message: '`npx sherlo bundle` needs `--out <dir>`, the folder to write the bundle into.',
    });
  }

  const bundleDir = path.resolve(out);
  try {
    fs.mkdirSync(bundleDir, { recursive: true });
    fs.accessSync(bundleDir, fs.constants.W_OK);
  } catch (error) {
    throwError({
      message: `The bundle cannot be written into ${bundleDir}: ${(error as Error).message}`,
    });
  }
  return bundleDir;
}
