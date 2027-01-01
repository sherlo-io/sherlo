/**
 * THE LIVE HALF OF THE WORKSTATION SEAM (./workstation): the shipped answers. The package manager
 * really runs, and the keyboard is really read.
 */
import { getRepositoryDefaultBranch } from '../helpers/getDefaultBranch';
import { execFile } from 'child_process';
import { createRequire } from 'module';
import path from 'path';
import { runningAgent } from './runningAgent';
import { version as cliVersion } from '../../package.json';
import { hasCoreVersion, runExpoConfig, runShellCommand } from '../helpers';
import {
  decideScenesForProject,
  rememberedAgentSkillsFlag,
  rememberedScenesFlag,
  settleTeamFlags,
} from './scenesFlag';
import type { Workstation } from './workstationType';
import { readAsyncStorageRelease } from './asyncStorageRelease';
import { runInstall } from './liveInstall';
import { installStorybookOnDisk } from './liveStorybookInstall';

/** A package manager's setting or version prints at once; past this it is read as none. */
const SETTING_READ_TIME_LIMIT_MS = 10_000;

/**
 * How long a person waits for git before the command goes on without it. Git counts the changed lines
 * of each commit at 4 to 5 ms, so this reads about 2,000 commits; a shorter limit would leave
 * busy projects with no history.
 */
const GIT_READ_TIME_LIMIT_MS = 10_000;

/** What a command printed, when it ran in time and `isValid` takes it; null when it failed or printed something else. */
async function readSetting(
  command: string,
  projectRoot: string,
  isValid: (printed: string) => boolean
): Promise<string | null> {
  const printed = await runShellCommand({
    command,
    projectRoot,
    timeoutMs: SETTING_READ_TIME_LIMIT_MS,
  }).catch(() => null);
  return printed !== null && isValid(printed) ? printed : null;
}

/**
 * The shipped answers: the package manager really runs, and the keyboard is really read.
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

  scenesFlag: rememberedScenesFlag,
  agentSkillsFlag: rememberedAgentSkillsFlag,
  askScenesFlag: decideScenesForProject,
  settleTeamFlags,

  readDefaultBranch: (root) => getRepositoryDefaultBranch(runShellCommand, root, 2000),

  readGit: ({ command, projectRoot }) =>
    runShellCommand({ command, projectRoot, timeoutMs: GIT_READ_TIME_LIMIT_MS }),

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
    const printed = await readSetting('yarn config get npmMinimalAgeGate', projectRoot, (text) =>
      /^\d+$/.test(text)
    );
    return printed === null ? null : Number(printed);
  },

  readPnpmVersion: (folder) => readSetting('pnpm --version', folder, hasCoreVersion),

  storybookLoader: (projectRoot) =>
    createRequire(path.join(projectRoot, 'package.json'))('storybook/internal/common'),

  readExpoConfig: runExpoConfig,

  /**
   * Is there a human at the keyboard who could actually answer? `isTTY` alone is not enough:
   * automation runs the CLI under a pseudo-terminal (`docker run -t`, `script(1)`, expect) where
   * stdin IS a tty and nobody is watching. `CI` is the standard opt-out for exactly this (GitHub
   * Actions, GitLab, CircleCI, Travis, Buildkite). A coding agent's shell is a tty too with nobody
   * to answer, so an agent its harness's environment names (`runningAgent`) is nobody at the
   * keyboard either.
   */
  somebodyIsAtTheKeyboard: () => Boolean(process.stdin.isTTY) && !process.env.CI && !runningAgent(),
};
