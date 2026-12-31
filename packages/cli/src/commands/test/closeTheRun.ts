/**
 * HOW EVERY TEST THIS COMMAND STARTED ENDS ON SCREEN, in the same grammar `sherlo init` prints.
 * One place, so the staged road, the build road (the push spine,
 * ./uploadOrReuseBuildsAndRunTests), the sim road and an EAS run end the same way, and
 * on ONE section, with the review link printed once, last:
 *
 *   - with `--wait`, on the verdict (a section, see ../../render/verdictCloser) and the review link
 *     under it - the line the GitHub Action reads (actions/lib/cliOutputs.mjs) - and the wait's exit
 *     code. A wait that stopped before the verdict (it ran out, or Ctrl-C) ends like a run that did
 *     not wait; a test that failed ends on its failure and the help block, with no link;
 *   - without it, on init's `👉 Next step` section: review the test, with the command that waits
 *     for its verdict, because an agent cannot click the link - and, on a person's terminal while
 *     the project has no CI token, a second step: run Sherlo on every pull request;
 *   - a test the server closed without a device run ends on its one finished step, with no link -
 *     there is nothing to review - unless a story still waits, and then on the link.
 *
 * Every road passes the `openBuild` answer's `hasCiToken`, so a project's very first test - which
 * builds the app - suggests pull request tests too.
 */
import {
  reporting,
  EXIT_BLOCK,
  EXIT_ERROR,
  EXIT_REVIEW,
  EXIT_SIGINT,
  EXIT_TIMEOUT,
  exitAfterOutput,
  isSavedLoginCredential,
} from '../../helpers';
import waitForBuildResult, {
  fetchServerBypassReason,
  printServerBypassCloser,
} from './waitForBuildResult';
import parseWaitTimeout from '../shared/parseWaitTimeout';
import { emit, printsToATerminal } from '../../seams';
import type { PlatformRow } from '../../render';
import type { CommandParams } from '../../types';
import type { THIS_COMMAND } from './constants';

export async function closeTheRun({
  commandParams,
  buildIndex,
  url,
  serverBypassed = false,
  nothingToCapture,
  endsOnNextStep = true,
  hasCiToken,
  platformRows,
  picturesPlanned,
}: {
  commandParams: CommandParams<THIS_COMMAND>;
  /** How many pictures the test's plan takes, which sizes the default wait; unknown, 45 minutes. */
  picturesPlanned?: number;
  buildIndex: number;
  url: string;
  /** Every platform's row, which the test's first row stands under (see `rowsNotYetShown`). */
  platformRows: PlatformRow[];
  /**
   * Whether the project has a CI token, as the server's `openBuild` answer said: false, and a
   * person's run suggests running Sherlo on every pull request. Absent means unknown: nothing is
   * suggested.
   */
  hasCiToken?: boolean;
  /** The server closed the test without a device run: nothing to review, so no link. */
  serverBypassed?: boolean;
  /** What a web test the server closed says: the status read has no words for web (./captureOnWeb). */
  nothingToCapture?: string;
  /**
   * False for a split job whose test starts in the other job: its link stands alone, and the
   * next step is the other job's to print.
   */
  endsOnNextStep?: boolean;
}): Promise<void> {
  const { token, projectIndex, teamId } = commandParams.credential;
  const fromSavedLogin = isSavedLoginCredential(commandParams.credential);
  // THE ONE PLACE THAT DECIDES WHICH ROW THE PLATFORMS' ROWS STAND UNDER. A test that started on
  // devices printed them under its started row (or its waiting row, for a run that waits for
  // builds); a test the server closed at once has neither, so they stand under its finished row.
  const rowsNotYetShown = serverBypassed ? platformRows : [];

  if (commandParams.wait) {
    const exitCode = await waitForBuildResult({
      token,
      fromSavedLogin,
      buildIndex,
      projectIndex,
      teamId,
      waitTimeoutMinutes: parseWaitTimeout(commandParams.waitTimeout),
      picturesPlanned,
      serverBypassed,
      nothingToCapture,
      // This run started the test just now, so the wait's own time is how long the test ran.
      sawTheTestStart: true,
      rowsNotYetShown,
    });

    // A test the server closed with nothing waiting ends with no link; one that still has a story
    // waiting (a verdict of EXIT_BLOCK or EXIT_REVIEW) ends on the Review link like any other.
    if (!serverBypassed || exitCode === EXIT_BLOCK || exitCode === EXIT_REVIEW) {
      endAfterTheWait({ exitCode, testIndex: buildIndex, url });
    }

    // --wait mode: the exit code IS the contract. Flush telemetry then exit.
    await reporting.flush().finally(() => exitAfterOutput(exitCode));
    return;
  }

  if (serverBypassed) {
    await printBypassedCloser({
      token,
      buildIndex,
      projectIndex,
      teamId,
      url,
      rowsNotYetShown,
      nothingToCapture,
    });
    return;
  }

  if (!endsOnNextStep) {
    emit({ kind: 'results-url', url });
    return;
  }

  // A PERSON WHOSE PROJECT HAS NO CI TOKEN hears about pull request tests here, because setup does
  // not ask for CI. A log never does: a CI job already
  // runs on CI, and an agent's shell is told by setup.
  const suggestsPullRequests = hasCiToken === false && printsToATerminal();
  emit({
    kind: 'results-url',
    url,
    testIndex: buildIndex,
    ...(suggestsPullRequests ? { projectWithNoCiToken: { teamId, projectIndex } } : {}),
  });
}

/**
 * The link a wait ends on, by how the wait ended - shared by `sherlo test --wait` and
 * `sherlo view <n> --wait`, so both end the same way:
 *
 *   - a verdict (exit 0, 1 or 4): the link alone, under the verdict section;
 *   - the waiting stopped while the test runs on (exit 3, or 130 on Ctrl-C): the `👉 Next step`
 *     section, with the command that goes on waiting;
 *   - the test failed (exit 2): nothing - the run ends on its failure and the help block.
 */
export function endAfterTheWait({
  exitCode,
  testIndex,
  url,
}: {
  exitCode: number;
  testIndex: number;
  url: string;
}): void {
  if (exitCode === EXIT_ERROR) return;

  const waitingStopped = exitCode === EXIT_TIMEOUT || exitCode === EXIT_SIGINT;
  emit(waitingStopped ? { kind: 'results-url', url, testIndex } : { kind: 'results-url', url });
}

/**
 * Non-wait closer for a server-bypassed build. Sources the server's
 * verbatim reason with a single getBuildStatus read (the build is already closed,
 * so it returns immediately - a read, not a wait) and prints the finished step.
 *
 * Best-effort, so that a cosmetic read never fails a finished run: if the reason cannot be fetched (network, auth, timeout,
 * older API with no per-platform prose), fall back to the review link rather than
 * a step with nothing after the colon. A working link beats silence, and a build
 * that succeeded is never reported failed over this cosmetic query
 * (fetchServerBypassReason swallows every error).
 */
async function printBypassedCloser({
  token,
  buildIndex,
  projectIndex,
  teamId,
  url,
  rowsNotYetShown,
  nothingToCapture,
}: {
  token: string;
  buildIndex: number;
  projectIndex: number;
  teamId: string;
  url: string;
  rowsNotYetShown: PlatformRow[];
  nothingToCapture: string | undefined;
}): Promise<void> {
  const {
    reason = nothingToCapture,
    storyWaits,
    build,
  } = await fetchServerBypassReason({ token, buildIndex, projectIndex, teamId });

  // The same finished step the wait loop ends a bypassed test on, naming the test.
  if (reason) {
    printServerBypassCloser(reason, buildIndex, rowsNotYetShown, build);
  }
  // A story that still waits needs the link; so does a read that gave no reason to print.
  if (storyWaits || !reason) {
    emit({ kind: 'results-url', url });
  }
}
