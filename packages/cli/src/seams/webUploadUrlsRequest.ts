/**
 * THE BROWSER ROAD'S UPLOAD SLOTS - its own query, so the new `web` fields are asked for only here
 * and a service without them never refuses another project's request.
 */
import type { StagedPresignedUploadUrl } from '@sherlo/api-types';
import { SETUP_REQUEST_TIMEOUT_MS } from '../constants';
import { authTokenFor, getEndpointUrl, postGraphql } from '../helpers';
import type { WebTheme } from './webApp';

// TEMPORARY SHAPES: replace both with the ones of the next packed @sherlo/api-types.
export type StagedWebUploadUrls = {
  site: StagedPresignedUploadUrl;
  scenes: StagedPresignedUploadUrl;
  manifest?: StagedPresignedUploadUrl | null;
};
export type WebBuildRunConfig = {
  devices: { id: string; osVersion: string; osTheme: WebTheme; osLocale: string }[];
  siteS3Key: string;
  scenesS3Key: string;
  /** The module map, for Diff Scope; without it every scene is captured. */
  manifestS3Key?: string;
};

const QUERY = `
  mutation getStagedUploadUrls(
    $platforms: [Platform]!
    $projectIndex: Int!
    $teamId: String!
    $web: Boolean
  ) {
    getStagedUploadUrls(
      platforms: $platforms
      projectIndex: $projectIndex
      teamId: $teamId
      web: $web
    ) {
      stagedPresignedUploadUrls {
        web {
          site {
            s3Key
            url
          }
          scenes {
            s3Key
            url
          }
          manifest {
            s3Key
            url
          }
        }
      }
    }
  }
`;

export default async function webUploadUrlsRequest({
  token,
  projectIndex,
  teamId,
}: {
  token: string;
  projectIndex: number;
  teamId: string;
}): Promise<StagedWebUploadUrls | undefined> {
  const data = await postGraphql<{
    getStagedUploadUrls: { stagedPresignedUploadUrls: { web?: StagedWebUploadUrls } };
  }>({
    endpointUrl: getEndpointUrl(),
    apiToken: authTokenFor(token),
    query: QUERY,
    variables: { platforms: [], projectIndex, teamId, web: true },
    timeoutMs: SETUP_REQUEST_TIMEOUT_MS,
  });

  return data?.getStagedUploadUrls.stagedPresignedUploadUrls.web;
}
