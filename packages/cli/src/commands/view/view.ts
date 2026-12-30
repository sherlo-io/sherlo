/**
 * `sherlo view [build]` - a read-only window onto a build.
 *
 * It opens nothing, uploads nothing and changes nothing. One read of one build's
 * status, printed: which build, what the runner did, how the review stands, the
 * check's own sentence about it, and the link. With `--wait` it hands over to
 * the SHIPPED wait loop (commands/test/waitForBuildResult) and exits under that loop's
 * exit-code contract, so watching a build somebody else opened is the same
 * experience - and the same exit codes - as watching your own.
 *
 * Without a number it looks at the newest test of the project, or with
 * `--branch <name>` the newest on that branch: one more read first
 * (./readNewestBuild) names it. The pick is made once: with `--wait` it waits for
 * that test, not for one pushed later, and with none to pick it refuses at once.
 *
 * AUTH AND CONFIG ARE RESOLVED EXACTLY AS `sherlo test` RESOLVES THEM: the same
 * `getValidatedCommandParams`, the same config file, the same token rules. One
 * consequence rides along and is worth stating rather than discovering - that
 * path also validates the config's `devices` list, so a project whose config is
 * broken in that way is refused here too. Sharing the road beats forking it: a
 * second token/config resolution is a second set of rules to keep in step.
 */
import {
  getAppBuildUrl,
  reporting,
  throwError,
  AuthError,
  type BuildStatus,
  type BuildStatusAnswer,
  isSavedLoginCredential,
  EXIT_ERROR,
  EXIT_GREEN,
  exitAfterOutput,
} from '../../helpers';
import getValidatedCommandParams from '../shared/getValidatedCommandParams';
import resolveConfigPath from '../shared/getValidatedCommandParams/getNormalizedConfig/resolveConfigPath';
import getOptionsWithDefaults from '../shared/getValidatedCommandParams/getOptionsWithDefaults';
import waitForBuildResult, { readBuildStatus, waitForTest } from '../test/waitForBuildResult';
import { WEB_DEVICES } from '../test/webRun';
import { BRANCH_OPTION, JSON_OPTION } from '../../constants';
import parseWaitTimeout from '../shared/parseWaitTimeout';
import {
  isAnyListIncomplete,
  readStoriesDiffScope,
  type StoriesOfDiffScopeByPlatform,
} from './readStoriesDiffScope';
import { readBuildReview, type BuildReviewRead } from './readBuildReview';
import {
  emit,
  printTheLogoInATerminal,
  refuseWebAppOffTheBrowserRoad,
  takesBrowserRoad,
} from '../../seams';
import { Options } from '../../types';
import { refuseRejectedLogin } from '../shared';
import { endAfterTheWait } from '../test/closeTheRun';
import { THIS_COMMAND } from './constants';
import { printBuildView, refuseBuildNotFound, type NewestPick } from './printBuildView';
import { readNewestBuild } from './readNewestBuild';

async function view(
  buildArgument: string | undefined,
  passedOptions: Options<THIS_COMMAND>
): Promise<void> {
  // `--json` prints the record and nothing else, so no logo even in a terminal.
  if (passedOptions[JSON_OPTION] !== true) printTheLogoInATerminal();

  const branch = passedOptions[BRANCH_OPTION];
  const givenIndex = resolveBuildIndex(buildArgument, branch);

  // A web project's config names no devices, exactly as on `sherlo test` (../test/webRun).
  const { projectRoot, config } = getOptionsWithDefaults(passedOptions);
  const isWeb = await takesBrowserRoad(projectRoot, resolveConfigPath({ projectRoot, config }));
  if (!isWeb) refuseWebAppOffTheBrowserRoad(projectRoot);

  const commandParams = await getValidatedCommandParams({
    command: THIS_COMMAND,
    passedOptions,
    ...(isWeb && { webDevices: WEB_DEVICES }),
  });

  // On a project token the team and project come from the token; on a person's credential, from
  // the config's `projectId` - both resolved before any request (getValidatedCommandParams).
  const { token, projectIndex, teamId } = commandParams.credential;
  const fromSavedLogin = isSavedLoginCredential(commandParams.credential);

  const buildIndex =
    givenIndex ?? (await readNewestBuild({ token, fromSavedLogin, projectIndex, teamId, branch }));

  reporting.setTag('build_index', String(buildIndex));

  // ONE read before anything is printed - but its miss means two different
  // things depending on whether `--wait` was asked for, so only ONE of them
  // treats a miss as final.
  //
  // Without `--wait`, a miss IS the answer: the caller named a build they
  // believe already exists, so refusing here rather than guessing is the
  // whole point of this read.
  //
  // With `--wait`, a miss proves nothing. `sherlo view <index> --wait` is
  // meant to be chainable straight after whatever opened that build - a `git
  // push` that fires a CI run which checks out, installs, builds and only
  // THEN calls `sherlo test` to open the build this command is asked to read.
  // Minutes, not a network round trip, separate "pushed" from "the build
  // exists at Sherlo" - so a single miss here says nothing about whether the
  // index was ever real. `waitForBuildResult` already answers exactly this
  // ("build not found, retrying...") for every later poll in the loop, bound
  // by the caller's own `--wait-timeout`; a `--wait` miss on THIS read hands
  // straight over to it instead of refusing, so a mistyped index costs the
  // patience the caller asked `--wait` for, and nothing more.
  //
  // A refused saved login is answered the way every command answers it - log in again - and a
  // token somebody gave keeps the read's own refusal.
  const build = await readBuildStatus({
    token,
    buildIndex,
    projectIndex,
    teamId,
  }).catch((error: Error) => {
    if (error instanceof AuthError && fromSavedLogin) refuseRejectedLogin();
    throw error;
  });

  const url = getAppBuildUrl({ buildIndex, projectIndex, teamId });

  const printJson = passedOptions[JSON_OPTION] === true;

  const newest: NewestPick | undefined =
    givenIndex === undefined
      ? {
          branch: branch ?? build?.gitInfo?.branchName ?? null,
          askedByBranch: branch !== undefined,
        }
      : undefined;

  // `--json --wait` waits, then prints the record - and only the record - on stdout, the way
  // `eas build --json --wait` does: a script reads a test back with one command.
  if (commandParams.wait && printJson) {
    const { exitCode, lastRead } = await waitForTest({
      token,
      fromSavedLogin,
      buildIndex,
      projectIndex,
      teamId,
      waitTimeoutMinutes: parseWaitTimeout(commandParams.waitTimeout),
      json: true,
    });

    // The wait's last read is the test as the wait left it: finished, or - when the wait ran out -
    // still running. A test that never appeared has no record to print.
    // The stories are read now, after the wait: a test that ended in time is final, so no story
    // is still waiting for its quick check.
    let storiesOfDiffScope: StoriesOfDiffScopeByPlatform = {};
    if (lastRead) {
      const record = await readForTheRecord({ token, buildIndex, projectIndex, teamId }, lastRead);
      storiesOfDiffScope = record.storiesOfDiffScope;
      printBuildView({ build: lastRead, buildIndex, url, printJson: true, newest, ...record });
    }

    // The exit code is the wait's, exactly as on `--wait` alone - or an error when a list of
    // stories could not be read whole.
    await reporting
      .flush()
      .finally(() =>
        exitAfterOutput(
          exitCode === EXIT_GREEN && isAnyListIncomplete(storiesOfDiffScope) ? EXIT_ERROR : exitCode
        )
      );

    return;
  }

  if (commandParams.wait) {
    // The verdict belongs to the wait loop from here on, so the tally and the
    // status sentence are NOT printed first: they would describe a build that is
    // still moving, and be contradicted by the closer a minute later.
    //
    // No header names a `runStatus` when the eager read above missed - there
    // is none to name yet. The loop's own "build not found, retrying..." line
    // says exactly that until the build appears.
    if (newest) emit({ kind: 'build-view-newest', buildIndex, ...newest });
    if (build) {
      emit({ kind: 'build-view-header', buildIndex, runStatus: build.runStatus });
    }

    const exitCode = await waitForBuildResult({
      token,
      fromSavedLogin,
      buildIndex,
      projectIndex,
      teamId,
      waitTimeoutMinutes: parseWaitTimeout(commandParams.waitTimeout),
    });

    await printWhatEndedWithoutAPicture({ token, buildIndex, projectIndex, teamId });

    // The link prints once, last - under the verdict, or in the next step when the waiting stopped
    // first - exactly as `sherlo test --wait` ends (../test/closeTheRun).
    endAfterTheWait({ exitCode, testIndex: buildIndex, url });

    // --wait mode: the exit code IS the contract. Flush telemetry then exit.
    await reporting.flush().finally(() => exitAfterOutput(exitCode));

    // Unreachable - the line above ends the process. Written out so a reader
    // never has to prove that to know the block below is not printed too.
    return;
  }

  if (!build) {
    refuseBuildNotFound(buildIndex);
  }

  // The stories of each platform and their review are read for `--json` only: the words a person
  // reads stay as they were, and so does the number of reads behind them.
  const record = printJson
    ? await readForTheRecord({ token, buildIndex, projectIndex, teamId }, build)
    : undefined;
  printBuildView({ build, buildIndex, url, printJson, newest, ...record });

  if (record && isAnyListIncomplete(record.storiesOfDiffScope)) process.exitCode = EXIT_ERROR;
}

export default view;

/* ========================================================================== */

/**
 * What `--json` reads beside the test itself, side by side: what people said about its stories,
 * and the stories of each platform. A test with no stories has nothing to review.
 */
async function readForTheRecord(
  test: { token: string; buildIndex: number; projectIndex: number; teamId: string },
  build: BuildStatus
): Promise<{
  reviewRead: BuildReviewRead | undefined;
  storiesOfDiffScope: StoriesOfDiffScopeByPlatform;
}> {
  const [reviewRead, storiesOfDiffScope] = await Promise.all([
    build.stories?.length ? readBuildReview(test) : undefined,
    readStoriesDiffScope(test, build),
  ]);

  return { reviewRead, storiesOfDiffScope };
}

/**
 * Under the verdict: the screens that ended with no picture, or why the run failed. The wait loop
 * prints the verdict and keeps no read of its own to hand back, so the test is read once more, now
 * that it has ended. A read that fails adds nothing.
 */
async function printWhatEndedWithoutAPicture(test: {
  token: string;
  buildIndex: number;
  projectIndex: number;
  teamId: string;
}): Promise<void> {
  const ended: BuildStatusAnswer | null = await readBuildStatus(test).catch(() => null);
  const { noPicture, runFailure } = ended ?? {};
  if (noPicture && noPicture.length > 0) emit({ kind: 'no-picture-list', entries: noPicture });
  if (runFailure) emit({ kind: 'run-failure', failure: runFailure });
}

/**
 * The number that was given, or `undefined` for the newest test. A number names one test, so it
 * is refused beside `--branch`, which picks one.
 */
function resolveBuildIndex(
  buildArgument: string | undefined,
  branch: string | undefined
): number | undefined {
  if (branch === '') {
    throwError({ message: '`--branch` needs the name of a branch, e.g. `--branch main`.' });
  }
  if (buildArgument === undefined) return undefined;

  if (branch !== undefined) {
    throwError({ message: "Give either a test's number or `--branch`, not both." });
  }

  const buildIndex = Number(buildArgument);

  if (!Number.isInteger(buildIndex) || buildIndex < 1) {
    throwError({
      message: `\`${buildArgument}\` is not a build index. Pass the build's number, e.g. \`npx sherlo view 7\`.`,
    });
  }

  return buildIndex;
}
