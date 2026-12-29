/**
 * WHAT `sherlo init` PRINTS AS IT GOES: one line per step.
 *
 * Every step ends in one line, so the whole run fits on one screen, and a rerun reads as the same
 * list with each finished step marked as already done. The next steps are ./initNextSteps, the
 * feedback line ./initFeedback.
 *
 * Pure, like everything under ./: state in, print-call arguments out.
 */
import chalk from 'chalk';
import { typedInitCommand } from '../helpers';
import { renderCode } from './initLines';

/** How wide the step names are padded, so every step's detail starts in the same column. */
const STEP_NAME_WIDTH = 22;

/** The line that opens the setup, before the first step. */
export function renderSetupIntro(): string[] {
  return ['Setting up Sherlo...', ''];
}

/**
 * How one step ended:
 *
 *     done     - the step did its work in this run
 *     already  - the project already had it, so this run did nothing
 */
type StepOutcome = 'done' | 'already';

/** A setup with no step for this project and team. */
export function renderNothingToSetUp(): string[] {
  return ['There is nothing to set up in this project.'];
}

/** The one line a finished step prints: a green tick, its name, and what it did. */
export function renderStepLine({
  outcome,
  name,
  detail,
}: {
  outcome: StepOutcome;
  /** What the step did, e.g. "Installed Sherlo". */
  name: string;
  /** The fact worth seeing, e.g. the version installed or the file written. */
  detail: string;
}): string {
  // A step with nothing to add but that it was already done reads `(already done)` alone.
  const alreadyDoneMark = outcome === 'already' ? chalk.dim('(already done)') : '';
  // THE DETAIL IS SECONDARY, so it is dimmed and the step names read first.
  const shownDetail = [detail === '' ? '' : chalk.dim(detail), alreadyDoneMark]
    .filter((part) => part !== '')
    .join(' ');

  return `${chalk.green('✔')} ${name.padEnd(STEP_NAME_WIDTH)} ${shownDetail}`;
}

/**
 * The config step's line: the file alone, never the devices in it. `existed`: the app had a
 * sherlo.config.json before this run, so setup updated it.
 */
export function renderConfigLine({
  outcome,
  existed,
  file,
}: {
  outcome: StepOutcome;
  existed: boolean;
  file: string;
}): string {
  return renderStepLine({
    outcome,
    name: outcome === 'done' && existed ? 'Updated config' : 'Created config',
    detail: file,
  });
}

/**
 * The line for the pnpm settings file setup wrote so pnpm runs Storybook's install scripts: a file
 * of the person's that setup changed is named, as metro.config.js is. `had`: the file was there.
 */
export function renderPnpmSettingsLine({ had, file }: { had: boolean; file: string }): string {
  return renderStepLine({
    outcome: 'done',
    name: had ? 'Updated pnpm settings' : 'Created pnpm settings',
    detail: file,
  });
}

/** The line a step that failed prints, above the error that says why. */
export function renderFailedStepLine(name: string): string[] {
  return [`${chalk.red('✖')} ${name}`, ''];
}

/**
 * Setup's steps, by what each one did. SETUP'S STEP NAMES ARE WRITTEN HERE, with every other line
 * it prints; `sherlo test` names its own steps (./testSteps).
 */
type InitStep =
  | 'checked-the-app'
  | 'logged-in'
  | 'using-team'
  | 'using-project'
  | 'created-team'
  | 'created-project'
  | 'installed-storybook'
  | 'installed-sherlo'
  | 'updated-sherlo'
  | 'created-metro-config'
  | 'updated-metro-config'
  | 'updated-storybook-start-file'
  | 'added-github-workflow'
  | 'added-agent-skill';

/** The one line a finished step of setup prints. */
export function renderInitStepLine({
  step,
  outcome,
  detail,
}: {
  step: InitStep;
  outcome: StepOutcome;
  detail: string;
}): string {
  return renderStepLine({ outcome, name: initStepName(step), detail });
}

function initStepName(step: InitStep): string {
  switch (step) {
    case 'checked-the-app':
      // "THE APP", NOT "THE PROJECT": project is the Sherlo project the later steps create or use.
      return 'Checked the app';
    case 'logged-in':
      return 'Logged in';
    case 'using-team':
      return 'Using team';
    case 'using-project':
      return 'Using project';
    case 'created-team':
      return 'Created team';
    case 'created-project':
      return 'Created project';
    case 'installed-storybook':
      return 'Installed Storybook';
    case 'installed-sherlo':
      return 'Installed Sherlo';
    case 'updated-sherlo':
      return 'Updated Sherlo';
    case 'created-metro-config':
      return 'Created Metro config';
    case 'updated-metro-config':
      return 'Updated Metro config';
    // NAMED BY THE FILE IT CHANGED, like the config and Metro lines, short enough for the column;
    // the detail names the file (.rnstorybook/index.ts).
    case 'updated-storybook-start-file':
      return 'Updated start file';
    case 'added-github-workflow':
      return 'Added GitHub workflow';
    case 'added-agent-skill':
      return 'Added agent skill';
  }
}

/**
 * The agent skill step's line: the skill, the folders it was written in, and the files that point
 * the coding agent at it (AGENTS.md always, CLAUDE.md when the app has one that does not import
 * AGENTS.md), each told as created or updated in this run, like the config and Metro lines, and as
 * named in when this run left it as it was. Paths are from the app's folder.
 */
export function renderAgentSkillLine({
  outcome,
  skillsFolders,
  pointerFiles,
}: {
  outcome: StepOutcome;
  /** The folders the guide is in: `.agents/skills`, `.claude/skills`. */
  skillsFolders: string[];
  pointerFiles: Array<{ file: string; change: 'created' | 'updated' | 'none' }>;
}): string {
  const filesThat = (change: 'created' | 'updated' | 'none') =>
    pointerFiles.filter((pointer) => pointer.change === change).map(({ file }) => file);
  const told = [
    { words: 'created', files: filesThat('created') },
    { words: 'updated', files: filesThat('updated') },
    { words: 'named in', files: filesThat('none') },
  ].filter(({ files }) => files.length > 0);
  return renderInitStepLine({
    step: 'added-agent-skill',
    outcome,
    detail: [
      `sherlo-tests in ${skillsFolders.join(' and ')}`,
      ...told.map(({ words, files }) => `${words} ${files.join(' and ')}`),
    ].join(', '),
  });
}

/**
 * The line of a scenes start file setup could not write, with what to do, for a team with scenes
 * on: a scene launch opens the app from Storybook's start file, so scenes can't start until it is
 * fixed. `rerun`: the setup command to run again.
 */
export function renderScenesCantStartLine({
  reason,
  startFile,
}: {
  reason: 'not-one-registration' | 'no-app-entry';
  /** The start file, from the app's folder, as setup looked for it: `.rnstorybook/index.ts`. */
  startFile: string;
}): string {
  // The rerun is the command as typed, as every refusal names it (./initRefusal).
  const rerun = renderCode(typedInitCommand());
  const fix =
    reason === 'not-one-registration'
      ? `${startFile} must register its root once, in a line of its own: fix it`
      : `"main" in package.json names no file and the app has no index file: set "main" to your app's entry file`;
  return `${chalk.yellow('◦')} ${"Scenes can't start yet".padEnd(STEP_NAME_WIDTH)} ${fix}, then run ${rerun}`;
}

/** The workflow step's line when the code is not on GitHub, so setup writes no workflow. */
export function renderNoGithubWorkflowLine(): string {
  return renderStepLine({
    outcome: 'done',
    name: 'No GitHub workflow',
    detail: 'the code is not on GitHub',
  });
}

/**
 * The workflow step's line when the repository's workflow already tests another app of the
 * monorepo: setup leaves that file as it is, and says plainly this app gets no test on pull
 * requests from it. `testedFolders`: the app folders the file runs Sherlo in, read from it; empty
 * when it could not be read, so no folder is named.
 */
export function renderWorkflowTestsAnotherAppLine({
  workflowFile,
  testedFolders,
}: {
  /** The workflow, from the app's folder: `../../.github/workflows/sherlo.yml`. */
  workflowFile: string;
  testedFolders: string[];
}): string {
  const tested =
    testedFolders.length > 0 ? `${testedFolders.join(' and ')}, not this app` : 'another app';
  return `${chalk.yellow('◦')} ${'No GitHub workflow'.padEnd(STEP_NAME_WIDTH)} ${workflowFile} tests ${tested}, so this app gets no test on pull requests yet`;
}

/** Setup's steps that can stop the run, by what each one was doing. */
export type FailedInitStep =
  | 'checking-the-app'
  | 'logging-in'
  | 'finding-the-project'
  | 'choosing-a-team'
  | 'creating-a-team'
  | 'creating-the-project'
  | 'installing-storybook'
  | 'installing-sherlo'
  | 'creating-config'
  | 'updating-config'
  | 'reading-team-features'
  | 'creating-metro-config'
  | 'updating-metro-config'
  | 'adding-github-workflow';

/** The red line of a setup step that stopped, above the error that says why. */
export function renderFailedInitStepLine(step: FailedInitStep): string[] {
  return renderFailedStepLine(`${initStepActivity(step)} failed`);
}

/** The spinner's words while one of setup's two installs runs, the longest waits it has. */
export function renderRunningInstallStep(
  step: 'installing-storybook' | 'installing-sherlo'
): string {
  return `${initStepActivity(step)}...`;
}

function initStepActivity(step: FailedInitStep): string {
  switch (step) {
    case 'checking-the-app':
      return 'Checking the app';
    case 'logging-in':
      return 'Logging in';
    case 'finding-the-project':
      return 'Finding the project';
    case 'choosing-a-team':
      return 'Choosing a team';
    case 'creating-a-team':
      return 'Creating a team';
    case 'creating-the-project':
      return 'Creating the project';
    case 'installing-storybook':
      return 'Installing Storybook';
    case 'installing-sherlo':
      return 'Installing Sherlo';
    case 'creating-config':
      return 'Creating config';
    case 'updating-config':
      return 'Updating config';
    case 'reading-team-features':
      return "Reading the team's features";
    case 'creating-metro-config':
      return 'Creating Metro config';
    case 'updating-metro-config':
      return 'Updating Metro config';
    case 'adding-github-workflow':
      return 'Adding GitHub workflow';
  }
}

/**
 * A saved login the service refused, said while setup logs in again in the same run: the blank
 * line and the sentence, which the terminal erases once Authorize is clicked. Setup logs in again
 * itself, so it does not list the causes the other commands' refusal names
 * (`REJECTED_LOGIN_MESSAGE`), whose reader must log in by hand.
 */
export function renderSavedLoginRejected(): string[] {
  // WHAT IS KNOWN, NOT WHY: a 401 says the login no longer works, never that it expired.
  return ['', 'Your saved login no longer works. Log in again to continue.'];
}
