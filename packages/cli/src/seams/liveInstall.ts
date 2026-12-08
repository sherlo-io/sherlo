/**
 * THE LIVE PACKAGE INSTALL (./liveWorkstation's `addPackage` and ./liveStorybookInstall's two runs):
 * the command really runs, and a failure is thrown as ./installFailures builds it, with the whole
 * output written to setup's log file.
 */
import fs from 'fs';
import runShellCommand from '../helpers/runShellCommand';
import {
  installFailure,
  storybookInstallFailure,
  type StorybookInstallFailure,
} from './installFailures';

/** Far past any install that is still working, so a hung one fails with its output and log file. */
const INSTALL_TIME_LIMIT_MS = 20 * 60_000;

/**
 * Run a package install. A failure writes the whole output, under the command, to setup's log
 * file and throws it; with a `step` it is a failure of that one of Storybook's two runs.
 */
export async function runInstall(params: {
  command: string;
  projectRoot: string;
  env?: NodeJS.ProcessEnv;
  step?: StorybookInstallFailure['step'];
}): Promise<void> {
  const { step, ...shellCommand } = params;
  try {
    await runShellCommand({
      ...shellCommand,
      timeoutMs: INSTALL_TIME_LIMIT_MS,
      keepPrintedOrder: true,
    });
  } catch (error) {
    const failure = step
      ? storybookInstallFailure(step, error as Error)
      : installFailure(error as Error, error as { stdout?: string; stderr?: string });
    fs.writeFileSync(failure.logFile, `$ ${params.command}\n\n${failure.output}\n`);
    throw failure;
  }
}
