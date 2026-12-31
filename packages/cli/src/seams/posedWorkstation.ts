/**
 * THE POSED HALF OF THE WORKSTATION SEAM (./workstation): the answers a pose states. It never
 * prints; the seam's own words say why.
 */
import fs from 'fs';
import { createRequire } from 'module';
import path from 'path';
import { packageNameOfSpecifier, versionOfSpecifier } from '../helpers';
import { version as cliVersion } from '../../package.json';
import { flagWord, readTeamFlags } from './scenesFlag';
import type { TeamFeatureFlags } from '../render';
import { type PosedFiles, writePosedFile } from './projectFiles';
import type { Workstation } from './workstationType';
import { installFailure, storybookInstallFailure } from './installFailures';

/** An act the pose could not answer, and the reason - recorded the way an unscripted call is. */
type UnansweredAct = { call: string; problem: string };

/** The acts `sherlo init` performs on the machine, as a pose states them. */
export type PosedWorkstation = {
  /**
   * The version of the Sherlo CLI the pose runs as, e.g. `"3.0.1"`. Left out: the version this CLI
   * really is. Stated, setup asks for the SDK this version asks for, so one pose holds every number
   * of an install: the CLI's version, the range it asks for, and the version the manager chose.
   */
  cli?: string;
  /**
   * What the package manager answered when asked to add Sherlo: the package it installed, with the
   * version it chose (`"@sherlo/react-native-storybook@3.1.4"`), or the bare name for the CLI's own
   * version (`cli`), the one a manager takes on any day but the day it comes out. The name is checked
   * against the package the command asked for, so a pose cannot answer an install the command
   * never made, and the package is laid into the project's node_modules at that version.
   */
  install: {
    package: string;
    /**
     * What the package manager printed when the install failed, on each stream. Left out for an
     * install that worked; stated, the install fails the way a real one does, with this output.
     */
    failed?: { stdout: string; stderr: string };
  };
  /**
   * The Storybook files setup wrote, for a project that had no Storybook: relative path ->
   * content, laid into the project folder the way the pose's `files` are, so the steps after it
   * read the project as the Storybook step left it. Left out for a project that already has Storybook,
   * where setup never runs it; stated for one that does not, it is refused.
   */
  storybook?: {
    wrote: PosedFiles;
    /**
     * A failed run, and what it printed on each stream. `step: "installer"` is Storybook's own
     * installer failing: no Storybook file is laid. `step: "packages"` is the install after the
     * trim failing: `wrote` is laid first, as the files are written before that install.
     */
    failed?: { step: 'installer' | 'packages'; stdout: string; stderr: string };
  };
  /**
   * Whether the service has scenes on for the project's team, for a command that asks nothing
   * (open, capture). Left out: nothing answers. Setup asks the pose's `api` instead (its team list),
   * so a setup that reaches the team's flags with this stated is a refusal of the pose.
   */
  scenes?: 'on' | 'off';
  /**
   * Whether somebody was at the keyboard: `nobody` is no terminal, or `CI` set, as when an agent or
   * a CI job runs setup; the other two words say a person sat there.
   *
   * Optional: setup asks nothing, so a pose of it states none.
   */
  enter?: 'pressed' | 'closed' | 'nobody';
  /**
   * What this machine's SSH config maps each host name to, as `ssh -G <host>` prints it in its
   * `hostname` line: `{ "github-work": "github.com" }` for a remote `git@github-work:acme/app.git`.
   * A host left out is answered as SSH answers a host no Host block names: the host itself. A host
   * mapped to null is one ssh could not answer for (ssh missing, or `ssh -G` failed).
   */
  sshHostNames?: Record<string, string | null>;
  /**
   * What `yarn config get npmMinimalAgeGate` prints: modern Yarn's hold on a new version, in
   * minutes (Yarn's default `1d` prints 1440). Left out: Yarn could not answer.
   */
  yarnAgeGateMinutes?: number;
  /** What `pnpm --version` prints, e.g. `"10.4.0"`. Left out: pnpm could not answer. */
  pnpmVersion?: string;
};

/**
 * Whether a manager asked for `range` may install `version`, for the ranges setup asks for: a major
 * (`^3` allows 3.x.y, never a prerelease), an exact version, or a local file or folder (anything).
 */
function rangeAllowsVersion(range: string, version: string): boolean {
  if (/^(?:file:|portal:)/.test(range)) return true;
  const caretMajor = /^\^(\d+)$/.exec(range)?.[1];
  if (caretMajor !== undefined) {
    return version.split('.')[0] === caretMajor && !version.includes('-');
  }
  return range === version;
}

/**
 * The workstation a pose declares. A pose with no `workstation` running `init` is a terminal
 * nobody sits at: the install is refused and the prompt is refused, and neither of them reaches a
 * real package manager or a real keyboard.
 */
export function posedWorkstation(
  posed: PosedWorkstation | undefined
): Workstation & { refusals(): UnansweredAct[] } {
  const refusals: UnansweredAct[] = [];
  let settledFlags: TeamFeatureFlags | undefined;
  const sherloVersion = posed?.cli ?? cliVersion;

  function refuse(call: string, problem: string): Error {
    refusals.push({ call, problem });
    return new Error(`the pose cannot answer \`${call}\`: ${problem}`);
  }

  return {
    refusals: () => refusals,

    sherloVersion: () => sherloVersion,

    addPackage: async ({ packageSpec, projectRoot }) => {
      if (!posed) {
        // Recorded, not thrown - see this file's header for why the run carries on from here.
        refuse(
          'addPackage',
          'the pose states no `workstation`, and the command ran the package manager - an init ' +
            'needs one'
        );
        return;
      }

      const installedPackage = posed.install.package;
      if (packageNameOfSpecifier(installedPackage) !== packageNameOfSpecifier(packageSpec)) {
        refuse(
          'addPackage',
          `the pose answers the install with \`${installedPackage}\`, and the command asked the ` +
            `package manager for \`${packageSpec}\``
        );
        return;
      }

      // NO VERSION THE REQUEST NEVER ALLOWED: a manager asked for `^3` cannot answer 2.0.2, so a
      // pose cannot draw it.
      const installedName = packageNameOfSpecifier(installedPackage);
      const installedVersion = versionOfSpecifier(installedPackage) || sherloVersion;
      const askedRange = versionOfSpecifier(packageSpec);
      if (!rangeAllowsVersion(askedRange, installedVersion)) {
        refuse(
          'addPackage',
          `the pose answers the install with version ${installedVersion}, and the command asked ` +
            `the package manager for \`${packageSpec}\`, which does not allow it`
        );
        return;
      }

      // A failed install ends the way a real one does: an error carrying what the manager printed
      // and the log file a real run writes it to (a pose writes no file).
      if (posed.install.failed) {
        throw installFailure(new Error('the package manager failed'), posed.install.failed);
      }

      // The package lands in node_modules the way a real install leaves it, so what setup reads
      // back afterwards is the version the pose says the manager chose.
      const installedPackageFolder = path.join(projectRoot, 'node_modules', installedName);
      fs.mkdirSync(installedPackageFolder, { recursive: true });
      fs.writeFileSync(
        path.join(installedPackageFolder, 'package.json'),
        `${JSON.stringify({ name: installedName, version: installedVersion }, null, 2)}\n`
      );
    },

    installStorybook: async ({ projectRoot, pnpmSettingsFile }) => {
      if (!posed?.storybook) {
        // Recorded, not thrown, exactly like an unanswered `addPackage` - see this file's header.
        refuse(
          'installStorybook',
          'the project has no Storybook, so the command set Storybook up - say what it wrote ' +
            'in `"storybook": {"wrote": {...}}` in the workstation of the pose'
        );
        return { updatedPnpmSettings: false };
      }

      // A failed run ends the way addPackage's failed install does, naming which run it was. The
      // installer fails before any file setup keeps is written; the install after the trim fails
      // with them written, so `wrote` is laid first.
      const { failed } = posed.storybook;
      if (failed?.step === 'installer') {
        throw storybookInstallFailure(failed.step, failed);
      }

      let updatedPnpmSettings = false;
      for (const [relativePath, content] of Object.entries(posed.storybook.wrote)) {
        const filePath = path.join(projectRoot, relativePath);
        // pnpm reads its settings from one file only, so a pose that writes them anywhere else
        // depicts a setup pnpm would ignore.
        if (path.basename(filePath) === 'pnpm-workspace.yaml') {
          if (filePath !== pnpmSettingsFile) {
            refuse(
              'installStorybook',
              `the pose writes pnpm's settings to \`${relativePath}\`, and pnpm reads them from ` +
                `\`${path.relative(projectRoot, pnpmSettingsFile)}\``
            );
          }
          updatedPnpmSettings = true;
        }
        writePosedFile(filePath, content);
      }

      if (failed?.step === 'packages') {
        throw storybookInstallFailure(failed.step, failed);
      }

      return { updatedPnpmSettings };
    },

    // A pose writes the Storybook files itself (`wrote`), so setup never asks the registry.
    readAsyncStorageRelease: async () => null,

    scenesFlag: () => (settledFlags ? flagWord(settledFlags.scenes) : posed?.scenes),
    agentSkillsFlag: () => settledFlags && flagWord(settledFlags.agentSkills),
    askScenesFlag: async () => {},
    settleTeamFlags: async (configProject, listedFlags, personalToken) => {
      if (posed?.scenes) {
        // Recorded, not thrown, exactly like an unanswered `addPackage` - see this file's header.
        refuse(
          'settleTeamFlags',
          "setup reads the team's flags from the service, and the pose states `scenes` in its " +
            "workstation - say them as the team's `featureFlags` in the pose's `listTeams` answer"
        );
      }
      settledFlags = await readTeamFlags(configProject, listedFlags, personalToken);
    },

    // A pose states no git history: a read of it fails as in a folder that is not a git folder.
    readDefaultBranch: async () => undefined,
    readGit: () => Promise.reject(new Error('the pose holds no git history')),

    // A host the pose maps nowhere is answered as SSH answers a host no Host block names: itself.
    // A host mapped to null is one ssh could not answer for.
    readSshHostName: async (host) => {
      const named = posed?.sshHostNames?.[host];
      return named === undefined ? host : named;
    },

    readYarnAgeGateMinutes: async () => posed?.yarnAgeGateMinutes ?? null,
    readPnpmVersion: async () => posed?.pnpmVersion ?? null,

    // A posed project has no installed packages, so the pose's main config is loaded by the
    // Storybook this repository installs: the same loader, reading the pose's real files.
    storybookLoader: () => createRequire(__filename)('storybook/internal/common'),

    // A pose runs no Expo command: init then keeps today's devices.
    readExpoConfig: () => Promise.reject(new Error('the pose runs no Expo command')),

    // `nobody` is the run with no keyboard behind it; any other word of `enter` says somebody sat
    // there. A pose that says nothing is refused when a command asks.
    somebodyIsAtTheKeyboard: () => {
      if (!posed) {
        throw refuse(
          'somebodyIsAtTheKeyboard',
          'the pose states no `workstation`, and the command asked whether anybody is at the ' +
            'keyboard - say so with `enter`'
        );
      }

      return posed.enter !== 'nobody';
    },
  };
}
