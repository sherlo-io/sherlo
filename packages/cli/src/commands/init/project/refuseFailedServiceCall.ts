/**
 * A team or project call setup made that the service refused or could not answer. A refusal of a
 * login the service no longer takes is answered the way every command answers it - log in again
 * (../../shared/refuseRejectedLogin) - a disabled account with its own line (it is not a dead login:
 * logging in again would be refused the same way), and anything else with the service's own words,
 * then to try again in a few minutes when the failure passes with time.
 *
 * A REFUSAL ALONE DOES NOT SAY WHOSE IT IS: the service's authorizer answers a dead login and a team
 * the person can't reach with the same "Unauthorized". The
 * calls that name no team - the team list and a new team - are the login's; for the others the team
 * list tells them apart ({@link whyRefused}).
 */
import { throwError } from '../../../helpers';
import { letAccountDisabledThrough } from '../../../helpers/accountDisabled';
import { getEndpointUrl } from '../../../helpers/buildStatusRequest';
import { type InitRefusal } from '../../../render/initRefusal';
import {
  renderLoginRejected,
  renderProjectNameTooLong,
  renderServiceFailed,
  renderServiceUnreachable,
} from '../../../render/initAccountRefusals';
import { type FailedInitStep, renderFailedInitStepLine } from '../../../render/initSteps';
import { serverCalls } from '../../../seams/serverCalls';
import { printLines } from '../helpers';
import {
  CreateProjectAuthError,
  CreateProjectNameTooLongError,
} from '../../projectCreate/createProjectRequest';
import { ListProjectsAuthError } from '../../projectList/listProjectsRequest';
import { CreateTeamAuthError } from '../../teamCreate/createTeamRequest';
import { ListTeamsAuthError } from '../../teamList/listTeamsRequest';

/**
 * Whose refusal a failed call was: the login's (`dead-login`), or the team's or project's while the
 * login still works (`no-access`). Null for a failure that is no refusal, or one the team list could
 * not judge because it failed some other way - then the service's own words stand.
 *
 * The team list's own refusal and a new team's are the login's without asking again: neither names
 * a team.
 */
export async function whyRefused(
  error: unknown,
  personalToken: string
): Promise<'dead-login' | 'no-access' | null> {
  if (error instanceof ListTeamsAuthError || error instanceof CreateTeamAuthError) {
    return 'dead-login';
  }
  if (!isRefusedCall(error)) return null;

  return serverCalls()
    .listTeams({ personalToken })
    .then(
      () => 'no-access' as const,
      (teamListError: unknown) =>
        teamListError instanceof ListTeamsAuthError ? 'dead-login' : null
    );
}

/**
 * `failedStep` is the step that stopped, e.g. `choosing-a-team`. `personalToken` is the
 * login the call spent; null for a call that spent none - the browser login's own calls, made before
 * there is a login - and for one whose refusal the caller already told apart. `noAccessScreen` is
 * the call's own screen for a refusal while the login works, asked before the red line as it may
 * call the service itself.
 */
async function refuseFailedServiceCall(
  error: Error,
  failedStep: FailedInitStep,
  personalToken: string | null,
  noAccessScreen?: () => Promise<InitRefusal>
): Promise<never> {
  // Asked BEFORE the red line: the question is a call of its own, and the line comes last.
  const refusal = personalToken === null ? null : await whyRefused(error, personalToken);
  const noAccess = refusal === 'no-access' && noAccessScreen ? await noAccessScreen() : null;

  // LIKE EVERY STOP, the step that stopped is marked red above the error, whatever the error.
  printLines(renderFailedInitStepLine(failedStep));

  // A disabled account is no refusal of the login: the service would refuse a new one the same way.
  letAccountDisabledThrough(error);

  if (refusal === 'dead-login') {
    throwError({ ...renderLoginRejected(), errorToReport: error });
  }

  if (noAccess) throwError({ ...noAccess, errorToReport: error });

  // A project name over the service's limit, by the service's own code: the limit, and a shorter
  // name made the way that keeps the app's own.
  if (error instanceof CreateProjectNameTooLongError) {
    throwError({ ...renderProjectNameTooLong(error.asked), errorToReport: error });
  }

  // A call that never reached the service carries the network's own code (ENOTFOUND, ECONNREFUSED):
  // the fix is the connection, said with that code, not a bug report.
  const networkCode = networkErrorCode(error);
  if (networkCode) {
    throwError({
      // node-fetch names no host, so the host is the address every call goes to.
      ...renderServiceUnreachable({ host: new URL(getEndpointUrl()).hostname, code: networkCode }),
      errorToReport: error,
    });
  }

  // Whatever is left says the service's words: a project a config names and a new project each
  // have a screen of their own, handed in as `noAccessScreen`.
  return throwError({
    ...renderServiceFailed({ reason: error.message, passing: isPassingFailure(error) }),
    errorToReport: error,
  });
}

/* ========================================================================== */

/** Whether the service answered a team or project call by refusing it, for whichever reason. */
function isRefusedCall(error: unknown): boolean {
  return error instanceof ListProjectsAuthError || error instanceof CreateProjectAuthError;
}

/** The error itself and the `networkError` the Sherlo client keeps under it: both can carry the cause. */
function raisedErrors(error: Error): unknown[] {
  return [error, (error as { networkError?: unknown }).networkError];
}

/**
 * Whether the failure passes with time: a 5xx or a timeout. The team and project calls raise a
 * status the service answered as `HTTP <status>: <text>` (listTeamsRequest, listProjectsRequest,
 * createTeamRequest, createProjectRequest), the Sherlo client under Apollo as `statusCode` on
 * `networkError`, and node-fetch its timeout as type `request-timeout`. A GraphQL error is the
 * service's answer to this request (it comes as `<call>:<reason>`, such as
 * `createProject:tooLongName`), so the same request gets it again.
 */
function isPassingFailure(error: Error): boolean {
  if (/^HTTP 5\d\d\b/.test(error.message)) return true;
  return raisedErrors(error).some((candidate) => {
    const { type, statusCode } = (candidate ?? {}) as { type?: unknown; statusCode?: unknown };
    return type === 'request-timeout' || (typeof statusCode === 'number' && statusCode >= 500);
  });
}

/**
 * The network's own code when the call never reached the service. Both ways setup calls the service
 * fetch through node-fetch 2: the team and project calls directly, the Sherlo client through
 * isomorphic-fetch under Apollo, which keeps the fetch's error on `networkError`. node-fetch marks
 * an error of the system under it (DNS, refused connection, reset) as `type: 'system'` with that
 * code on `code` (node-fetch 2 lib/index.js, FetchError).
 */
function networkErrorCode(error: Error): string | undefined {
  for (const candidate of raisedErrors(error)) {
    const { type, code } = (candidate ?? {}) as { type?: unknown; code?: unknown };
    if (type === 'system' && typeof code === 'string') return code;
  }
  return undefined;
}

export default refuseFailedServiceCall;
