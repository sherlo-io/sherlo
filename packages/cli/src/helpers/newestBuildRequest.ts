/**
 * THE `getNewestBuild` WIRE READ - which test of a project is the newest, on every branch or on
 * one. The seam (../seams/serverCalls) reaches it, so a pose can answer it instead of the network;
 * ../commands/view/readNewestBuild reads it once. Every field is named as the service names it.
 */
import { CodedRequestError, postGraphql } from './graphqlRequest';

// The answer's shape, written here until @sherlo/api-types carries it.
export type NewestBuild = {
  /** `null` when no searched test matches. */
  buildIndex: number | null;
  /** Nothing matched among the newest tests the service searches, and older ones were left unread. */
  olderBuildsNotSearched: boolean;
};

export type NewestBuildVariables = {
  teamId: string;
  projectIndex: number;
  /** Left out: every branch. */
  branchName?: string;
};

const NEWEST_BUILD_QUERY = `
  query getNewestBuild($teamId: String!, $projectIndex: Int!, $branchName: String) {
    getNewestBuild(teamId: $teamId, projectIndex: $projectIndex, branchName: $branchName) {
      buildIndex
      olderBuildsNotSearched
    }
  }
`;

/** The newest test, or `null` from a service older than this query: it has no such field. */
export async function fetchNewestBuild(
  endpointUrl: string,
  apiToken: string,
  variables: NewestBuildVariables,
  timeoutMs?: number
): Promise<NewestBuild | null> {
  try {
    const data = await postGraphql<{ getNewestBuild: NewestBuild }>({
      endpointUrl,
      apiToken,
      timeoutMs,
      query: NEWEST_BUILD_QUERY,
      variables,
    });

    if (!data) throw new CodedRequestError('The service sent no answer', 'requestFailed');
    return data.getNewestBuild;
  } catch (error) {
    const isUnknownQuery =
      error instanceof CodedRequestError &&
      error.graphqlErrors.some(({ message }) => message?.includes('FieldUndefined'));

    if (isUnknownQuery) return null;
    throw error;
  }
}
