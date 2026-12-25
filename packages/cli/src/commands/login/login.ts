/**
 * `sherlo login` - sign this terminal in to Sherlo through the browser, once.
 *
 *   1. A saved login the service still accepts ends here: "Already logged in", exit 0.
 *   2. Otherwise it picks up the pending login an earlier run left, while that one has not
 *      expired, or starts a new one and keeps it. Either way it says the browser is opening,
 *      prints the authorize link on its own line, and opens the browser on it.
 *   3. It asks the service about every two seconds until the person answers, or until the pending
 *      login's own expiry, which the service set.
 *   4. Authorize: the login is saved and the person's email printed, exit 0. Cancel, or nobody
 *      before the expiry: it says which, exit 1. The pending login is forgotten in every one of
 *      these endings, and kept in no other - so a run that was killed, or lost the service, leaves
 *      it for the next run to wait on.
 *
 * EVERYTHING THIS COMMAND TOUCHES IS A SEAM - the service (../../seams/serverCalls), the browser
 * (../../seams/browser), the saved and pending logins (../../seams/savedLogins) and the clock
 * (../../seams/surroundings) - so a pose draws every screen it prints. The token the service hands
 * over is saved and never printed.
 */
import printSherloIntro from '../../seams/printSherloIntro';
import { spinner, throwError } from '../../helpers';
import { AccountDisabledError } from '../../helpers/accountDisabled';
import { getEndpointUrl } from '../../helpers/buildStatusRequest';
import { emit } from '../../seams/transcriptSink';
import { renderLoginNotFinished } from '../../render/initAccountRefusals';
import { renderFailedInitStepLine } from '../../render/initSteps';
import { renderLoginWaitingSpinner } from '../../render/login';
import { printLines } from '../init/helpers';
import { printsToATerminal } from '../../seams/terminal';
import refuseFailedServiceCall from '../init/project/refuseFailedServiceCall';
import { browser } from '../../seams/browser';
import {
  hasExpired,
  savedLogins,
  type PendingLogin,
  type SavedLogin,
} from '../../seams/savedLogins';
import { serverCalls } from '../../seams/serverCalls';
import { surroundings } from '../../seams/surroundings';
import { LOGIN_COMMAND } from '../../constants';

/** How long the wait pauses between two questions to the service. */
const POLL_INTERVAL_MS = 2000;

async function login(): Promise<void> {
  printSherloIntro();

  const serviceAddress = getEndpointUrl();

  const savedLogin = savedLogins().read(serviceAddress);
  if (savedLogin && (await serviceAcceptsToken(savedLogin.token))) {
    emit({ kind: 'already-logged-in', email: savedLogin.email });
    return;
  }

  const newLogin = await logInThroughTheBrowser(serviceAddress);
  emit({ kind: 'logged-in', email: newLogin.email });
}

export default login;

/**
 * THE WHOLE BROWSER LOGIN, for every command that needs one: pick up the pending login an earlier
 * run left under `serviceAddress`, or start and keep a new one; print its link and open the
 * browser on it; wait for the person; and save the login under `serviceAddress`. Answers the saved
 * login. A login that ends without a token is refused, exit 1.
 *
 * It prints the link and the wait, and nothing after them: what a finished login means is the
 * calling command's to say.
 */
export async function logInThroughTheBrowser(
  serviceAddress: string,
  { insideSetup = false }: { insideSetup?: boolean } = {}
): Promise<SavedLogin> {
  const refuseFailedCall = (error: Error) => refuseFailedLoginCall(error, { insideSetup });

  const pendingLogin =
    savedLogins().readPending(serviceAddress) ??
    (await startNewLogin(serviceAddress).catch(refuseFailedCall));

  emit({ kind: 'login-link', authorizeUrl: pendingLogin.authorizeUrl });
  await browser().open(pendingLogin.authorizeUrl);

  // Caught once the wait is gone, so the red step line sits under the wait, as for a login that
  // ended unfinished.
  const answer = await whileShowingTheWait(() => waitForTheAnswer(pendingLogin)).catch(
    refuseFailedCall
  );

  // Collected, cancelled, expired or used: the pending login is spent in every one of them.
  savedLogins().removePending(serviceAddress);

  if (answer.status !== 'approved') {
    refuseUnfinishedLogin(answer.status, { insideSetup });
  }

  const newLogin: SavedLogin = { token: answer.token, email: answer.email };
  savedLogins().save(serviceAddress, newLogin);

  return newLogin;
}

/* ========================================================================== */

/** How a pending login ended: with a token, or with the reason it has none. */
type FinishedLogin =
  | { status: 'approved'; email: string; token: string }
  | { status: 'cancelled' | 'expired' | 'used' };

/**
 * Whether the service still accepts a saved login's token. One call that lists the person's teams
 * decides it: any refusal means the saved login is spent, and a fresh one replaces it.
 */
async function serviceAcceptsToken(personalToken: string): Promise<boolean> {
  return serverCalls()
    .listTeams({ personalToken })
    .then(
      () => true,
      (error: Error) => {
        // A disabled account is not a spent login: a new login would be refused the same way.
        if (error instanceof AccountDisabledError) throw error;
        return false;
      }
    );
}

/**
 * Start a pending login on the service, and keep it under `serviceAddress` straight away, so a run
 * that is killed while it waits leaves it for the next run.
 */
async function startNewLogin(serviceAddress: string): Promise<PendingLogin> {
  const pendingLogin = await serverCalls().startCliLogin();

  savedLogins().savePending(serviceAddress, pendingLogin);

  return pendingLogin;
}

/**
 * Run `wait` while the wait is shown. On a terminal it is a spinner, cleared when the wait ends so
 * the result takes its place under the link's own blank line; anywhere else - a log, a pipe, an
 * agent's shell - it is the plain waiting line, which stays, with one blank line under it.
 */
async function whileShowingTheWait<Answer>(wait: () => Promise<Answer>): Promise<Answer> {
  if (!printsToATerminal()) {
    emit({ kind: 'login-waiting' });
    try {
      return await wait();
    } finally {
      // However the wait ended, the result sits one blank line below the waiting lines.
      emit({ kind: 'blank-line' });
    }
  }

  // Enabled outright: whether this is a terminal was just decided, and the spinner's own guess
  // would also read a CI variable.
  const waitingSpinner = spinner({ text: renderLoginWaitingSpinner(), isEnabled: true }).start();
  try {
    return await wait();
  } finally {
    waitingSpinner.stop();
  }
}

/**
 * Ask the service until the person has answered the pending login. A login still pending once its
 * `expiresAt` has passed - or whose `expiresAt` is not a time at all - ends as expired, without
 * asking again.
 */
async function waitForTheAnswer(pendingLogin: PendingLogin): Promise<FinishedLogin> {
  const { loginId, pollSecret } = pendingLogin;

  for (;;) {
    const answer = await serverCalls().pollCliLogin({ loginId, pollSecret });

    if (answer.status === 'approved') return answer;
    if (answer.status !== 'pending') return { status: answer.status };

    if (hasExpired(pendingLogin)) return { status: 'expired' };

    await surroundings().sleep(POLL_INTERVAL_MS);
  }
}

/**
 * A login call the service refused or could not answer. INSIDE SETUP, LIKE EVERY STOP THERE: the
 * step is marked red, and a call that never reached the service says so, in the words setup's
 * other service calls use (../init/project/refuseFailedServiceCall). A login call spends no saved
 * login - there is none yet - so its failure is never read as a dead one.
 */
async function refuseFailedLoginCall(
  error: Error,
  { insideSetup }: { insideSetup: boolean }
): Promise<never> {
  if (insideSetup) return refuseFailedServiceCall(error, 'logging-in', null);

  return throwError({ message: error.message, errorToReport: error });
}

/** A login that ended without a token: the person cancelled it, or nobody answered in time. */
function refuseUnfinishedLogin(
  status: 'cancelled' | 'expired' | 'used',
  { insideSetup }: { insideSetup: boolean }
): never {
  const sentence = {
    cancelled: 'The login was canceled in the browser.',
    // No time: a clock time reads wrong on another person's clock, and the next step is the same.
    expired: 'The login link expired before anyone clicked Authorize.',
    used: 'This login was already collected by another run.',
  }[status];

  // INSIDE SETUP, LIKE EVERY STOP THERE: the step is marked red, and the fix is setup again.
  if (insideSetup) {
    printLines(renderFailedInitStepLine('logging-in'));
    throwError(renderLoginNotFinished({ sentence }));
  }

  throwError({
    message: `${sentence}\n  Run \`npx sherlo ${LOGIN_COMMAND}\` to start a new one.`,
  });
}
