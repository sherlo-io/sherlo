import type { Platform } from '@sherlo/api-types';
import {
  serverCalls,
  type ValidatedModuleManifest,
  type StagedUploadUrlsWithManifest,
  uploadModuleManifest,
} from '../../seams';

/**
 * A MODULE MAP STAGED WHERE THE SERVICE OFFERS IT, so the run captures only what changed and the
 * service counts the stories before any phone starts. Uploaded the way every other staged module
 * map is (../../seams/uploadStagedArtifacts). Answers the staged key, or undefined when there is no map or
 * no slot for it.
 *
 * BAIL-OPEN, as on every road: a missing or broken map, or one that fails to upload, costs the run
 * its narrowing - it captures every story - and never fails the command.
 */
export async function stageTheModuleMap({
  moduleMap,
  platform,
  ticket,
  teamId,
  projectIndex,
}: {
  /** The module map the platform's build wrote; none when there is none to stage. */
  moduleMap: ValidatedModuleManifest | null | undefined;
  platform: Platform;
  ticket: string;
  teamId: string;
  projectIndex: number;
}): Promise<string | undefined> {
  if (!moduleMap) return undefined;

  const findSlot = async () => {
    const { stagedPresignedUploadUrls } = await serverCalls().getStagedUploadUrls({
      token: ticket,
      platforms: [platform],
      projectIndex,
      teamId,
    });
    return (stagedPresignedUploadUrls[platform] as StagedUploadUrlsWithManifest | undefined)
      ?.manifest;
  };

  return uploadModuleManifest({ platform, moduleManifest: moduleMap, slot: findSlot() });
}
