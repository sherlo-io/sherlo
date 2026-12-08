/**
 * THE LIVE HALF OF THE WORKSTATION SEAM (./workstation): the shipped answers. The package manager
 * and CocoaPods really run, and the keyboard is really read.
 */
import { execFile } from 'child_process';
import { createRequire } from 'module';
import path from 'path';
import { select } from '@inquirer/prompts';
import ansiEscapes from 'ansi-escapes';
import { runningAgent } from '../commands/feedback/runningAgent';
import { version as cliVersion } from '../../package.json';
import { installedPodsAreCurrent } from '../helpers/installedPods';
import { hasCoreVersion } from '../helpers/isPackageVersionCompatible';
import runShellCommand from '../helpers/runShellCommand';
import { decideScenesForProject, rememberedScenesFlag } from '../helpers/scenesFlag';
import type { Workstation } from './workstation';
import { readAsyncStorageRelease } from './asyncStorageRelease';
import { runInstall } from './liveInstall';
import { installStorybookOnDisk } from './liveStorybookInstall';

/** A package manager's setting or version prints at once; past this it is read as none. */
const SETTING_READ_TIME_LIMIT_MS = 10_000;

/**
 * The shipped answers: the package manager and CocoaPods really run, and the keyboard is really
 * read.
 */
export const liveWorkstation: Workstation = {
  sherloVersion: () => cliVersion,

  addPackage: async ({ command, projectRoot, env }) => {
    await runInstall({ command, projectRoot, env });
  },

  // The installer, the trim, the packages setup names and the one install: ./liveStorybookInstall.
  installStorybook: (params) =>
    installStorybookOnDisk(params, (version) => liveWorkstation.readAsyncStorageRelease(version)),

  readAsyncStorageRelease,

  // CocoaPods fails with `Unicode Normalization not appropriate for ASCII-8BIT` when no locale is
  // set, as on a CI machine. So an environment naming no locale gets UTF-8 for both, and one that
  // names a locale through either variable is passed as it is.
  installPods: async ({ command, projectRoot, sherloBuildUnset }) => {
    const environmentNamesALocale = Boolean(process.env.LANG || process.env.LC_ALL);
    // The command's environment is merged over the ambient one, so an undefined value is what
    // takes SHERLO_BUILD out of it.
    await runShellCommand({
      command,
      projectRoot,
      env: {
        ...(environmentNamesALocale ? process.env : { LANG: 'en_US.UTF-8', LC_ALL: 'en_US.UTF-8' }),
        ...(sherloBuildUnset ? { SHERLO_BUILD: undefined } : {}),
      },
    });
  },

  podsAreCurrent: (iosFolder) => installedPodsAreCurrent(iosFolder),

  scenesFlag: rememberedScenesFlag,
  // BUILD DEBT (init-for-agents): remembered from the same listTeams answer as scenes
  // (helpers/scenesFlag reads `featureFlags.agentSkills` beside `scenes`); off until then.
  agentSkillsFlag: () => undefined,
  askScenesFlag: decideScenesForProject,
  // BUILD DEBT (init-for-agents): helpers/scenesFlag keeps `listedFlags` when setup has them and
  // asks only when it has none, with the `personalToken` passed in (not the saved login), answering
  // both flags and rejecting a failed call; until then it asks every time, for scenes.
  settleTeamFlags: (configProject) => decideScenesForProject(configProject),

  readGit: ({ command, projectRoot }) => runShellCommand({ command, projectRoot }),

  // No shell: the host comes from the project's git remote, so it is passed as one argument, after
  // `--` so a host starting with `-` is never read as an option.
  readSshHostName: (host) =>
    new Promise((resolve) => {
      execFile('ssh', ['-G', '--', host], { timeout: 5000 }, (error, stdout) => {
        resolve(error ? null : (/^hostname (\S+)$/m.exec(stdout)?.[1] ?? null));
      });
    }),

  // `yarn config get npmMinimalAgeGate` prints the setting in minutes; null when Yarn fails or
  // prints no number.
  readYarnAgeGateMinutes: async (projectRoot) => {
    const printed = await runShellCommand({
      command: 'yarn config get npmMinimalAgeGate',
      projectRoot,
      timeoutMs: SETTING_READ_TIME_LIMIT_MS,
    }).catch(() => null);
    return printed !== null && /^\d+$/.test(printed) ? Number(printed) : null;
  },

  readPnpmVersion: async (folder) => {
    const printed = await runShellCommand({
      command: 'pnpm --version',
      projectRoot: folder,
      timeoutMs: SETTING_READ_TIME_LIMIT_MS,
    }).catch(() => null);
    return printed !== null && hasCoreVersion(printed) ? printed : null;
  },

  storybookLoader: (projectRoot) =>
    createRequire(path.join(projectRoot, 'package.json'))('storybook/internal/common'),

  readExpoConfig: (projectRoot) =>
    runShellCommand({ command: 'npx expo config --json --type public', projectRoot }),

  /**
   * Is there a human at the keyboard who could actually press Enter? `isTTY` alone is not enough:
   * automation runs the CLI under a pseudo-terminal (`docker run -t`, `script(1)`, expect) where
   * stdin IS a tty and nobody is watching, and its EOF arrives as the byte `readEnterPress` reads
   * as CTRL+D, a deliberate cancel - so setup would fail with "Setup cancelled". `CI` is the
   * standard opt-out for exactly this (GitHub Actions, GitLab, CircleCI, Travis, Buildkite). A
   * coding agent's shell is a tty too with nobody to press Enter, so an agent its harness's
   * environment names (`runningAgent`) is nobody at the keyboard either.
   */
  somebodyIsAtTheKeyboard: () => Boolean(process.stdin.isTTY) && !process.env.CI && !runningAgent(),

  readEnterPress: (showPrompt) => {
    process.stdin.setRawMode(true);
    showPrompt();

    // A key typed before raw mode turned on is already waiting in the input. Take it out now so
    // it counts like a key pressed after.
    const keyAlreadyWaiting: Buffer | null = process.stdin.read();

    return new Promise<void>((resolve, reject) => {
      const cleanup = () => {
        process.stdin.setRawMode(false);
        process.stdin.pause();
        process.stdin.removeListener('data', handleKeypress);
      };

      const handleKeypress = (key: Buffer) => {
        const keyCode = key[0];
        const killCodes = [3, 4, 26, 28]; // CTRL+C, CTRL+D, CTRL+Z, CTRL+\

        if (killCodes.includes(keyCode)) {
          cleanup();
          reject();
          return;
        }

        // Enter. A terminal still in line mode turns the key's carriage return (13) into a line
        // feed (10), so an Enter that arrives early comes in as 10.
        if (keyCode === 13 || keyCode === 10) {
          cleanup();
          resolve();
        } else {
          process.stdout.write(ansiEscapes.beep);
        }
      };

      process.stdin.on('data', handleKeypress);

      // Put the waiting key back so it reaches the handler as a 'data' event, the same way a key
      // pressed later does: however Enter arrives, the prompt ends through one path.
      if (keyAlreadyWaiting) process.stdin.unshift(keyAlreadyWaiting);
      process.stdin.resume();
    });
  },

  // A person who presses Ctrl+C at one of these makes it reject, and the setup is cancelled.
  chooseOne: ({ question, choices }) => select({ message: question, choices }),
};
