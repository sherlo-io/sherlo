/**
 * WHAT THE NATIVE BUILD SEAM (./nativeBuild) ANSWERS, and the machine a posed run installed in place
 * of the real one. It stands below the seam so that the staged upload (./uploadStagedArtifacts),
 * which the live half is made of, can send through the machine in force too.
 */
import { Platform, StagedPlatformUploadUrls } from '@sherlo/api-types';
import type { BaseFingerprints, GateMetadataInput } from '../helpers/fingerprint';
import type { LocalBinariesInfo } from '../helpers/getValidatedBinariesInfoAndNextBuildIndex/getBinariesInfoAndNextBuildIndex/getLocalBinariesInfo';
import type { BundleResult } from './buildBundle';
import type { PhoneSide } from './phoneSide';

export type StagedUploadKeys = {
  jsBundleS3Key: string;
  assetsS3Key?: string;
  /** S3 key of the uploaded module manifest (SHERLO-1894). Absent unless a manifest was uploaded. */
  manifestS3Key?: string;
  /** S3 key of the uploaded phone side. Absent unless the file was uploaded. */
  phoneSideS3Key?: string;
};

/** Every read of the machine a real push makes, and every byte it sends up. */
export type NativeBuild = {
  /** The instant a reuse line's "N minutes ago" is measured against. */
  now(): Date;
  /** What the binaries handed to the command say about themselves. */
  readBinaries(params: {
    paths: { android?: string; ios?: string };
    platforms: Platform[];
    projectRoot: string;
  }): Promise<LocalBinariesInfo>;
  /** The bytes of one binary, and the size the upload line announces. */
  readBinaryForUpload(
    buildPath: string,
    platform: Platform,
    projectRoot: string
  ): Promise<{ data: Buffer; sizeMb: string }>;
  /** PUT one binary to its presigned slot. */
  putBinary(
    uploadUrl: string,
    data: Buffer
  ): Promise<{ ok: boolean; status: number; text: () => Promise<string> }>;
  /** Per platform, the hash over its native inputs that names the base this push registers. */
  computeFingerprint(projectRoot: string, command: string): Promise<BaseFingerprints>;
  /** The gate metadata read out of one binary. */
  extractGateMetadataFor(params: {
    binaryPath: string;
    platform: Platform;
    projectRoot: string;
    bundlePath: string;
  }): Promise<GateMetadataInput>;
  /** PUT one platform's fresh bundle, assets and manifest to their staged slots. */
  uploadStagedArtifacts(params: {
    platform: Platform;
    bundleResult: BundleResult;
    urls: StagedPlatformUploadUrls;
    phoneSide?: PhoneSide;
  }): Promise<StagedUploadKeys>;
};

let installed: NativeBuild | undefined;

/** The machine a posed run or a test installed; undefined when the real one is in force. */
export function installedNativeBuild(): NativeBuild | undefined {
  return installed;
}

/** Install a machine for the duration of one posed run; the returned function undoes it. */
export function installNativeBuild(next: NativeBuild): () => void {
  const previous = installed;
  installed = next;
  return () => {
    installed = previous;
  };
}
