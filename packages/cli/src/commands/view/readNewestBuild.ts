import { AuthError } from '../../helpers';
import { serverCalls } from '../../seams';
import { refuseRejectedLogin } from '../shared';
import { readBuildStatus } from '../test/waitForBuildResult';
import { refuseNewestUnknownToService, refuseNoNewestBuild } from './printBuildView';

/**
 * The number of the newest test of the project, or of `branch`; a refusal when there is none to
 * give.
 *
 * A service older than the query turns it away in one of two ways: it says it has no such field
 * (`null` here), or its authorizer, which denies what it does not list, refuses it exactly as it
 * refuses a bad token. A read that every service knows tells the second from a bad token.
 */
export async function readNewestBuild({
  token,
  fromSavedLogin,
  projectIndex,
  teamId,
  branch,
}: {
  token: string;
  fromSavedLogin: boolean;
  projectIndex: number;
  teamId: string;
  branch: string | undefined;
}): Promise<number> {
  const newest = await serverCalls()
    .getNewestBuild({ token, projectIndex, teamId, branchName: branch })
    .catch(async (error: Error) => {
      if (!(error instanceof AuthError)) throw error;

      const isTokenAccepted = await readBuildStatus({
        token,
        buildIndex: 1,
        projectIndex,
        teamId,
      }).then(
        () => true,
        (probeError: Error) => {
          if (probeError instanceof AuthError) return false;
          throw probeError;
        }
      );
      if (isTokenAccepted) return null;

      if (fromSavedLogin) refuseRejectedLogin();
      throw error;
    });

  if (!newest) refuseNewestUnknownToService();
  if (newest.buildIndex === null) refuseNoNewestBuild(branch, newest.olderBuildsNotSearched);

  return newest.buildIndex;
}
