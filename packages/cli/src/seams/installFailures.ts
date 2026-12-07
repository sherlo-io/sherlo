/**
 * WHAT A FAILED PACKAGE INSTALL THROWS, live or posed: everything the package manager printed, and
 * setup's own log file that holds it. Both halves of the workstation seam (./workstation) build the
 * failure here, so the two throw one shape.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

/**
 * What a failed package install throws, live or posed: everything the package manager printed,
 * and setup's own log file that holds it.
 */
export type InstallFailure = Error & { output: string; logFile: string };

/**
 * Storybook's setup failing at one of its two runs: `installer`, Storybook's own installer, before
 * setup keeps anything; `packages`, the install after the trim, with Storybook's files written.
 */
export type StorybookInstallFailure = InstallFailure & { step: 'installer' | 'packages' };

let runLogFolder: string | undefined;

/**
 * Setup's log of a failed install, one per run: in a folder of the run's own under the system's
 * temp folder, made the first time an install fails, so two runs at once never share a path.
 */
function installLogFile(): string {
  runLogFolder ??= fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-init-'));
  return path.join(runLogFolder, 'install.log');
}

export function installFailure(
  error: Error,
  { stdout, stderr }: { stdout?: string; stderr?: string }
): InstallFailure {
  // BUILD DEBT (init-for-agents decision 6): the two streams in the order they were printed;
  // runShellCommand keeps them apart, so stdout comes first here.
  const output = [stdout, stderr].filter((stream) => stream && stream.trim() !== '').join('\n');
  return Object.assign(error, { output, logFile: installLogFile() });
}

/** A posed failure of one of Storybook's two runs, as the real one throws it. */
export function storybookInstallFailure(failed: {
  step: StorybookInstallFailure['step'];
  stdout: string;
  stderr: string;
}): StorybookInstallFailure {
  return Object.assign(installFailure(new Error(`Storybook's ${failed.step} run failed`), failed), {
    step: failed.step,
  });
}
