/**
 * Uploads the staged JS bundle (and, when present, the assets archive) to the
 * presigned S3 URLs returned by getStagedUploadUrls, and returns the S3 keys
 * to mirror into the openBuild buildRunConfig.
 *
 * - jsBundle: the single plain-JS bundle file is PUT verbatim.
 * - assets:   the Metro --assets-dest output directory is packed into a single
 *             gzipped tar (one S3 object) and PUT. Only when the bundler
 *             actually produced assets (bundleResult.assetsDest is set).
 *
 * Each PUT goes through the native-build seam's `putBinary` (./nativeBuild) - the same
 * door the binary upload uses - wrapped in its own retry loop, so a posed run sends nothing real.
 */
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import { Platform, StagedPlatformUploadUrls, StagedPresignedUploadUrl } from '@sherlo/api-types';
import { PLATFORM_LABEL } from '../constants';
import logWarning from './logWarning';
import { reporting } from '../helpers';
import { putWithRetries, REAL_BINARY_UPLOAD_EFFECTS } from './uploadBuild';
import { installedNativeBuild, type StagedUploadKeys } from './nativeBuildInstalled';
import type { PhoneSide } from './phoneSide';
import type { BundleResult } from './buildBundle';
import type { ValidatedModuleManifest } from './readModuleManifest';

/**
 * getStagedUploadUrls with the `manifest` slot a newer server offers.
 * The slot is OPTIONAL here on purpose: the published
 * @sherlo/api-types this repo typechecks against does not carry it yet, and the
 * published sdk-client's GraphQL query does not select it, so at runtime it is
 * simply absent until both republish. A missing slot is a bail-open case, never an
 * error (old CLI vs new API and vice versa). Local forward-compat extension - drop
 * this and use the published type once api-types republishes with the slot.
 */
export type StagedUploadUrlsWithManifest = StagedPlatformUploadUrls & {
  manifest?: StagedPresignedUploadUrl;
  /** Same bail-open rule as the manifest: an older service offers no phone side slot. */
  phoneSide?: StagedPresignedUploadUrl;
};

async function uploadStagedArtifacts({
  platform,
  bundleResult,
  urls,
  phoneSide,
}: {
  platform: Platform;
  bundleResult: BundleResult;
  urls: StagedUploadUrlsWithManifest;
  phoneSide?: PhoneSide;
}): Promise<StagedUploadKeys> {
  // 1. Upload the JS bundle verbatim.
  const bundleBuffer = fs.readFileSync(bundleResult.bundlePath);
  await putBuffer({
    platform,
    label: 'JS bundle',
    uploadUrl: urls.jsBundle.url,
    buffer: bundleBuffer,
  });

  const keys: StagedUploadKeys = { jsBundleS3Key: urls.jsBundle.s3Key };

  // 2. Upload the assets archive - only when the bundler produced assets.
  if (bundleResult.assetsDest) {
    // A folder of its own, so a second push of the same platform on this machine never
    // shares (or removes) this archive.
    const archiveFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-staged-assets-'));
    const archivePath = path.join(archiveFolder, 'assets.tar.gz');
    try {
      // Pack the assets dir into a single gzipped tar (one S3 object). Use the
      // system tar via execFileSync (no shell) - the same approach buildBundle
      // uses to shell out to the bundler.
      execFileSync('tar', ['-czf', archivePath, '-C', bundleResult.assetsDest, '.'], {
        stdio: ['pipe', 'pipe', 'pipe'],
      });

      const assetsBuffer = fs.readFileSync(archivePath);
      await putBuffer({
        platform,
        label: 'assets',
        uploadUrl: urls.assets.url,
        buffer: assetsBuffer,
      });

      keys.assetsS3Key = urls.assets.s3Key;
    } finally {
      fs.rmSync(archiveFolder, { recursive: true, force: true });
    }
  }

  // 3. Upload the gzipped module manifest - only when the build produced one AND the
  //    server offered a `manifest` slot.
  if (bundleResult.moduleManifest) {
    const manifestS3Key = await uploadModuleManifest({
      platform,
      moduleManifest: bundleResult.moduleManifest,
      slot: urls.manifest,
    });
    if (manifestS3Key) keys.manifestS3Key = manifestS3Key;
  }

  // 4. Upload the phone side - only when one was made AND the service offered a phoneSide
  //    slot. BAIL-OPEN exactly like the manifest: no slot is skipped silently, a failed upload
  //    is warned and swallowed, and the push goes on.
  if (phoneSide && urls.phoneSide) {
    try {
      await putBuffer({
        platform,
        label: 'phone side',
        uploadUrl: urls.phoneSide.url,
        buffer: Buffer.from(JSON.stringify(phoneSide), 'utf8'),
      });
      keys.phoneSideS3Key = urls.phoneSide.s3Key;
    } catch (error) {
      logWarning({
        message:
          `Failed to upload the ${PLATFORM_LABEL[platform]} phone side ` +
          `(${error instanceof Error ? error.message : String(error)}); ` +
          'continuing without it.',
      });
    }
  }

  return keys;
}

export default uploadStagedArtifacts;

/* ========================================================================== */

type OfferedSlot = StagedPresignedUploadUrl | null | undefined;

/**
 * Uploads a module map, gzipped, and answers its staged key; undefined when the service offers no
 * slot for it (an older service) or the upload fails. BAIL-OPEN: a failure is a warning, never an
 * error, and the run goes on without the map.
 */
export async function uploadModuleManifest({
  platform,
  moduleManifest,
  slot,
}: {
  platform: Platform | 'web';
  moduleManifest: ValidatedModuleManifest;
  /** A promise that fails is warned about like the upload. */
  slot: OfferedSlot | Promise<OfferedSlot>;
}): Promise<string | undefined> {
  const name = `${platform === 'web' ? 'web' : PLATFORM_LABEL[platform]} module manifest`;
  try {
    const offered = await slot;
    if (!offered) return undefined;

    await putBuffer({
      ...(platform === 'web' ? { label: name } : { platform, label: 'module manifest' }),
      uploadUrl: offered.url,
      buffer: zlib.gzipSync(moduleManifest.raw),
    });
    return offered.s3Key;
  } catch (error) {
    logWarning({
      message:
        `Failed to upload the ${name} ` +
        `(${error instanceof Error ? error.message : String(error)}); ` +
        'continuing without it.',
    });
    return undefined;
  }
}

/**
 * PUTs a buffer to a presigned S3 URL through the native-build seam's `putBinary`
 * (./nativeBuild), retrying on failure. Exported so other staged-upload producers (e.g.
 * the standard road's module-manifest pass, and the sim road's world + manifest
 * pass, ../commands/test/simRun) reuse the exact same upload mechanics instead of re-implementing the retry loop.
 */
export async function putBuffer({
  platform,
  label,
  uploadUrl,
  buffer,
}: {
  /** Left out by an upload that belongs to no app platform: `label` alone names it. */
  platform?: Platform;
  label: string;
  uploadUrl: string;
  buffer: Buffer;
}): Promise<void> {
  reporting.addBreadcrumb({
    category: 'api',
    message: 'Uploading staged artifact to S3',
    data: { platform, label, bytes: buffer.length },
    level: 'info',
  });

  // The machine IN FORCE, not a fetch of its own - a posed run installs its own
  // (./nativeBuild), so a posed sim/staged upload sends nothing real.
  await putWithRetries({
    what: platform ? `${PLATFORM_LABEL[platform]} ${label}` : label,
    uploadUrl,
    buildData: buffer,
    effects: installedNativeBuild() ?? REAL_BINARY_UPLOAD_EFFECTS,
  });
}
