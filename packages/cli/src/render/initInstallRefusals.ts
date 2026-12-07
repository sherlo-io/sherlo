/**
 * WHAT `sherlo init` PRINTS WHEN IT STOPS BECAUSE AN INSTALL FAILED: the package install and Storybook's own installer.
 *
 * Pure, like everything under ./: state in, the `message` and `below` that `throwError` prints.
 * What every refusal ends on, and how it is built, is ./initRefusal.
 */
import chalk from 'chalk';
import type { Agent } from 'package-manager-detector';
import typedInitCommand from '../commands/init/typedInitCommand';
import { pickInstallOutput } from './installOutput';
import type { InitRefusal } from './initRefusal';
import { commandLine, plainWords, rerunLines, makeRefusal } from './initRefusal';

/** A package install setup ran itself failed: what the screen needs of it. */
export type FailedInstall = {
  /** The package manager's command as a person types it, with no flag setup added for itself. */
  command: string;
  /** As package-manager-detector names it: Yarn 2 and newer is `yarn@berry`. */
  tool: Agent;
  /** Everything the package manager printed. */
  output: string;
  /** Setup's own log file, which holds that whole output. */
  logFile: string;
};

/**
 * The package manager's cause, picked by ./installOutput, then where the whole output is. Sherlo's
 * refusal then gives the command to run alone - the same one setup ran, so a person who fixes the
 * cause can check it.
 */
function installOutput(failed: FailedInstall): string[] {
  const { lines, toolLogFiles } = pickInstallOutput(failed);
  const toolName = failed.tool.split('@')[0];

  return [
    ...(lines.length > 0 ? [chalk.dim(lines.join('\n')), ''] : []),
    plainWords(`Full output: ${failed.logFile}`),
    ...toolLogFiles.map((logFile) => plainWords(`${toolName}'s own log: ${logFile}`)),
  ];
}

/** The package manager adding Sherlo failed. */
export function renderInstallFailed(failed: FailedInstall): InitRefusal {
  return makeRefusal("Sherlo couldn't be installed", [
    ...installOutput(failed),
    '',
    plainWords('Fix the error, or install Sherlo yourself:'),
    commandLine(failed.command),
    ...rerunLines(),
  ]);
}

/**
 * The package manager found no Sherlo matching this setup's version (./installOutput
 * saysVersionNotPublished): setup is out before the package it installs. NO HAND INSTALL: the same
 * command would find nothing either, and no fix of the person's helps, so the screen keeps the
 * manager's own lines, says the version is not out yet, and gives the rerun for later.
 */
export function renderSherloNotPublished({
  version,
  failed,
}: {
  version: string;
  failed: FailedInstall;
}): InitRefusal {
  return makeRefusal(`Sherlo ${version} isn't published yet`, [
    ...installOutput(failed),
    '',
    plainWords('Run setup again later:'),
    commandLine(typedInitCommand()),
  ]);
}

/**
 * Modern Yarn found no Sherlo for the CLI's major in the first days of that major: Yarn holds back
 * a version younger than its npmMinimalAgeGate, and the major has no older one. Every retry fails
 * until then, so the screen gives no fix, only when Yarn installs it, why (the setting, read with
 * `yarn config get npmMinimalAgeGate`, so the wait named is this project's own), and the rerun. It
 * never says to change the setting: it guards the app against a bad release. When Yarn could not
 * say the setting, no wait is named.
 */
export function renderSherloHeldBackByYarn({
  version,
  ageGateMinutes,
}: {
  version: string;
  ageGateMinutes: number | null;
}): InitRefusal {
  const wait = ageGateMinutes === null ? null : durationInWords(ageGateMinutes);
  return makeRefusal(
    wait === null
      ? `Yarn installs Sherlo ${version} once it is old enough`
      : `Yarn installs Sherlo ${version} once it is ${wait} old`,
    [
      plainWords(
        wait === null
          ? 'Yarn holds new packages back (its npmMinimalAgeGate setting).'
          : `Yarn holds new packages back for ${wait} (its npmMinimalAgeGate setting).`
      ),
      '',
      plainWords('Run setup again then:'),
      commandLine(typedInitCommand()),
    ]
  );
}

/** A number of minutes as a person says it, in the largest whole unit: "a day", "3 days", "90 minutes". */
function durationInWords(minutes: number): string {
  const units: Array<[name: string, minutes: number, one: string]> = [
    ['week', 7 * 24 * 60, 'a week'],
    ['day', 24 * 60, 'a day'],
    ['hour', 60, 'an hour'],
    ['minute', 1, 'a minute'],
  ];
  const [name, size, one] =
    units.find(([, unitMinutes]) => minutes % unitMinutes === 0) ?? units[units.length - 1];
  const count = minutes / size;
  return count === 1 ? one : `${count} ${name}s`;
}

/**
 * Storybook's own installer (create-storybook) failed, before setup trimmed
 * or installed anything. NO HAND COMMAND: setup runs the installer with its own flags and trims what
 * it adds, so the installer run by hand leaves the setup Sherlo trims. The one fix is the error, and
 * the rerun runs the installer again.
 */
export function renderStorybookInstallerFailed(failed: FailedInstall): InitRefusal {
  return makeRefusal("Storybook's installer failed", [
    ...installOutput(failed),
    '',
    plainWords('Fix the error shown above, then run setup again:'),
    commandLine(typedInitCommand()),
  ]);
}

/**
 * The one install after the installer and the trim failed: Storybook's files
 * are written and package.json names every package setup adds, so the project's plain install
 * (`failed.command`) downloads them, and the rerun finds Storybook and keeps it as it is.
 */
export function renderStorybookDownloadFailed(failed: FailedInstall): InitRefusal {
  return makeRefusal("Storybook's packages couldn't be downloaded", [
    ...installOutput(failed),
    '',
    plainWords("Storybook's files are written. Download its packages yourself:"),
    commandLine(failed.command),
    ...rerunLines(),
  ]);
}
