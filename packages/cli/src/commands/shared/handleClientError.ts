import refuseRejectedLogin, { refuseWrongProject } from './refuseRejectedLogin';
import { printLink, getEndpointUrl, getAppDomain, throwError } from '../../helpers';
import { savedLogins, serverCalls } from '../../seams';

/**
 * `token` is the one the failed request was sent with. When it is the login saved on this
 * computer, a refusal says to log in again rather than to check a token nobody typed - unless the
 * login still lists its teams, when the project is the wrong one and the login is fine.
 */
async function handleClientError(error: any, token?: string): Promise<never> {
  if (error.networkError?.statusCode === 401) {
    const savedLogin = savedLogins().read(getEndpointUrl());

    if (token !== undefined && token === savedLogin?.token) {
      const loginStillWorks = await serverCalls()
        .listTeams({ personalToken: token })
        .then(
          () => true,
          () => false
        );
      if (loginStillWorks) refuseWrongProject();
      refuseRejectedLogin();
    }

    throwError({
      message:
        'Invalid token\n\n' +
        'Please:\n' +
        '- Make sure you copied it correctly, or\n' +
        `- Generate a new one at ${printLink(getAppDomain())}\n`,
    });
  }

  if (error.message === 'snapshotsLimitIsExceeded') {
    throwError({
      type: 'default',
      message: 'Snapshots limit is exceeded. Contact the team owner to upgrade the plan.',
    });
  }

  if (error.message === 'planIsInactive') {
    throwError({
      type: 'default',
      message: 'Your plan is inactive. Contact the team owner to update the payment.',
    });
  }

  // Web apps are the one such feature a push can ask for.
  if (error.message?.includes('featureNotEnabledForTeam')) {
    throwError({ type: 'default', message: "Web apps are not on for this project's team." });
  }

  throwError({ type: 'unexpected', error });
}

export default handleClientError;
