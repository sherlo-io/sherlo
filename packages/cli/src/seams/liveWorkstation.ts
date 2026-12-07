/**
 * THE LIVE HALF OF THE WORKSTATION SEAM (./workstation): the shipped answers. The package manager
 * and CocoaPods really run, and the keyboard is really read.
 */
import { execFile } from 'child_process';
import fs from 'fs';
import { createRequire } from 'module';
import path from 'path';
import { confirm, input, select } from '@inquirer/prompts';
import ansiEscapes from 'ansi-escapes';
import { runningAgent } from '../commands/feedback/runningAgent';
import { version as cliVersion } from '../../package.json';
import { installedPodsAreCurrent } from '../helpers/installedPods';
import runShellCommand from '../helpers/runShellCommand';
import { decideScenesForProject, rememberedScenesFlag } from '../helpers/scenesFlag';
import type { Workstation } from './workstation';
import { installFailure } from './installFailures';

/** Run a package install; a failure writes the whole output to setup's log file and throws it. */
async function runInstall(params: {
  command: string;
  projectRoot: string;
  env?: NodeJS.ProcessEnv;
}): Promise<void> {
  try {
    await runShellCommand(params);
  } catch (error) {
    const failure = installFailure(error as Error, error as { stdout?: string; stderr?: string });
    fs.writeFileSync(failure.logFile, `$ ${params.command}\n\n${failure.output}\n`);
    throw failure;
  }
}

/**
 * The shipped answers: the package manager and CocoaPods really run, and the keyboard is really
 * read.
 */
export const liveWorkstation: Workstation = {
  sherloVersion: () => cliVersion,

  addPackage: async ({ command, projectRoot, env }) => {
    await runInstall({ command, projectRoot, env });
  },

  // BUILD DEBT (init-for-agents Q49 A / Q50 A): adds the packages only, and a failure carries no
  // step. Build runs `installerCommand` first (a failure there is step `installer`), trims what the
  // installer added that setup does not keep (the actions addon from main.ts, cross-env and the
  // storybook:ios and storybook:android scripts, the datetimepicker plugin in app.json), sets the
  // three packages to STORYBOOK_VERSIONS, keeps the installer's `.rnstorybook/index.ts`
  // and on an app with `expo` adds the lite UI to it (its LiteUI import after the AsyncStorage one,
  // `CustomUIComponent: LiteUI` after the storage block, where the installer puts them in a bare
  // app's), names @react-native-async-storage/async-storage in package.json where the app lacks it
  // (an app on Expo 57+: as `expo install` picks it, 2.2.0 on Expo 58; Expo 56 and older and a bare
  // app get none until the version it would install declares iOS 15 or higher in its podspec, so
  // Expo 55's 2.2.0 at 13.4 is skipped and its index loses the AsyncStorage import and storage),
  // keeps a version package.json
  // already declares exactly as written and never runs `expo install` over it, on
  // pnpm writes `allowBuilds: esbuild: false` into
  // `pnpmSettingsFile`, names in package.json the react-native-reanimated and react-native-worklets
  // versions that fit the app when it has none (an app with the `expo` package, bare with
  // Expo modules included, gets its SDK's versions as `expo install` picks them, Expo 55: 4.2.1 /
  // 0.7.4; an app without it, the newest that fits its React Native, below 0.87: 4.3.4 / 0.8.3),
  // then runs the one plain install (a failure there is step `packages`). A rerun after an
  // installer that wrote part of its files must still find no Storybook and run it again.
  installStorybook: async ({ command, projectRoot }) => {
    await runInstall({ command, projectRoot });
    return { updatedPnpmSettings: false };
  },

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

  // BUILD DEBT (init-for-agents): `yarn config get npmMinimalAgeGate` in the project folder, its
  // number of minutes, null when Yarn fails or prints no number.
  readYarnAgeGateMinutes: async () => {
    throw new Error('readYarnAgeGateMinutes is not available yet.');
  },

  // BUILD DEBT (init-for-agents): `pnpm --version` in the folder, null when pnpm fails.
  readPnpmVersion: async () => {
    throw new Error('readPnpmVersion is not available yet.');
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

  askForText: ({ question }) => input({ message: question }),

  askYesOrNo: ({ question }) => confirm({ message: question }),
};
