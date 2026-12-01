/**
 * STEP 5 - STORYBOOK. A project that has it keeps it as it is. One that has none gets Storybook's
 * lite setup: no heavy native library. Setup runs Storybook's own installer (init-for-agents Q49 A /
 * Q50 A), at the version Sherlo tested, with its install skipped; trims what it added that setup does
 * not keep (the actions addon, cross-env with the storybook:ios and storybook:android scripts, the
 * datetimepicker plugin) and sets the three packages it keeps to the versions Sherlo tested; keeps
 * the installer's `.rnstorybook/index.ts`, with its root registration and its AsyncStorage storage
 * (D16, Q54 A), and gives an app with `expo` the lite UI the installer gives only a bare app; on a
 * bare app with Expo modules, or one renamed in its native code, registers that index under the name
 * its native code opens (./storybookRootName, Q58 A, Q68 A); names
 * async-storage in package.json, which the index imports; then installs once with the project's
 * package manager. The installer's example stories, its preview.tsx and its `.gitignore`
 * lines stay: the first test photographs those stories until the project has stories of its own.
 *
 * TWO RUNS FAIL APART: the installer, before anything setup keeps is written (the rerun runs it
 * again), and the install after the trim, with Storybook's files written (the person downloads the
 * packages with the plain install, and the rerun finds Storybook and keeps it).
 *
 * Its line names the package and version, as Sherlo's line does. It does not say "lite": that changes
 * nothing anyone does next, and the stories guide and `.rnstorybook/index.ts` say it where it matters.
 */
import fs from 'fs';
import path from 'path';
import { STORYBOOK_REACT_NATIVE_PACKAGE_NAME } from '../../../constants';
import { getCwd, spinner as createSpinner, throwError } from '../../../helpers';
import {
  renderStorybookDownloadFailed,
  renderStorybookInstallerFailed,
} from '../../../render/initFixes';
import {
  renderFailedInitStepLine,
  renderInitStepLine,
  renderPnpmSettingsLine,
  renderRunningInstallStep,
} from '../../../render/initSteps';
import { type StorybookInstallFailure, workstation } from '../../../seams/workstation';
import { addCommand, managerCommand } from '../dependencies/installSherlo';
import { printLines } from '../helpers';
import detectPackageManager from '../helpers/detectPackageManager';
import findPackageJsonPaths, { pnpmWorkspaceFile } from '../requirements/findPackageJsonPaths';
import getPackageVersion from '../requirements/getPackageVersion';
import storybookRootName from './storybookRootName';

/** Storybook's packages, each at the version Sherlo tested - never `@latest` at run time. */
export const STORYBOOK_VERSIONS = {
  '@storybook/react-native': '10.7.2',
  '@storybook/react-native-ui-lite': '10.7.2',
  storybook: '10.6.8',
};

/**
 * Storybook's installer at the version Sherlo tested, with the answers it would ask for: a React
 * Native project, no install of its own (setup installs once, after the trim), no questions.
 */
export const STORYBOOK_INSTALLER = {
  spec: 'create-storybook@10.6.8',
  // BUILD DEBT (init-for-agents Q49 A): check each flag against create-storybook 10.6.8's own help.
  flags: ['--type', 'react_native', '--skip-install', '--yes', '--disable-telemetry'],
};

/** Answers whether this run installed Storybook, which decides the example-stories next step. */
async function storybook({
  hasStorybook,
}: {
  hasStorybook: boolean;
}): Promise<{ installedNow: boolean }> {
  // A project's own Storybook prints no line: "Installed Storybook" would read as if setup had
  // installed or changed it.
  if (hasStorybook) {
    return { installedNow: false };
  }

  const projectRoot = getCwd();
  const tool = await detectPackageManager(projectRoot);
  // pnpm reads its settings only from the workspace root's file, never from an app folder's.
  const { monorepoRoot } = await findPackageJsonPaths();
  const workspaceSettingsFile = monorepoRoot && pnpmWorkspaceFile(path.dirname(monorepoRoot));
  const pnpmSettingsFile =
    workspaceSettingsFile && fs.existsSync(workspaceSettingsFile)
      ? workspaceSettingsFile
      : pnpmWorkspaceFile(projectRoot);
  const installerCommand = managerCommand(tool, 'execute', [
    STORYBOOK_INSTALLER.spec,
    ...STORYBOOK_INSTALLER.flags,
  ]);
  const command = addCommand(
    tool,
    Object.entries(STORYBOOK_VERSIONS).map(([name, version]) => `${name}@${version}`)
  );

  // The longest step: a spinner in a terminal, and one line for an agent reading a pipe, so neither
  // takes the wait for a hang.
  const spinner = createSpinner(renderRunningInstallStep('installing-storybook')).start();

  // Read before the install writes it, so the line says Created for a file that was not there, as
  // the Metro config's does.
  const hadPnpmSettings = fs.existsSync(pnpmSettingsFile);
  // Read before the install too: the packages it adds beside Storybook's own (the animation
  // packages a lite setup needs, safe-area-context) are named, as every change setup makes is.
  const dependenciesBefore = declaredDependencies(projectRoot);
  let updatedPnpmSettings = false;
  try {
    // Only `--json` lets Yarn 2+ tell an error from a warning (../../../render/installOutput).
    ({ updatedPnpmSettings } = await workstation().installStorybook({
      installerCommand,
      command: tool === 'yarn@berry' ? `${command} --json` : command,
      projectRoot,
      pnpmSettingsFile,
    }));
  } catch (error) {
    const { step, output, logFile } = error as StorybookInstallFailure;
    // The install after the trim fails with Storybook's files written, and the rerun keeps them as
    // they are, so their registration is finished before the refusal.
    if (step === 'packages') storybookRootName();

    spinner.stop();
    printLines(renderFailedInitStepLine('installing-storybook'));

    // The tool picks the package manager's output and log. A failed download names the plain
    // install: package.json already names every package, at the versions Sherlo tested.
    throwError({
      ...(step === 'installer'
        ? renderStorybookInstallerFailed({ command: installerCommand, tool, output, logFile })
        : renderStorybookDownloadFailed({
            command: managerCommand(tool, 'install', []),
            tool,
            output,
            logFile,
          })),
      errorToReport: error as Error,
    });
  }

  storybookRootName();
  spinner.stop();
  const addedBesideStorybook = Object.entries(declaredDependencies(projectRoot)).filter(
    ([name]) => !(name in dependenciesBefore) && !(name in STORYBOOK_VERSIONS)
  );
  printLines([
    renderInitStepLine({
      step: 'installed-storybook',
      outcome: 'done',
      // NEVER A NULL VERSION: where no package.json of it is on disk to read (Yarn 4 keeps packages
      // in its own store), the version is the exact one the install just added.
      detail: `${STORYBOOK_REACT_NATIVE_PACKAGE_NAME} ${
        getPackageVersion(STORYBOOK_REACT_NATIVE_PACKAGE_NAME) ??
        STORYBOOK_VERSIONS['@storybook/react-native']
      }`,
    }),
    // The version installed, read from node_modules; the range package.json declares where none
    // is on disk to read.
    ...addedBesideStorybook.map(([name, declaredRange]) =>
      renderInitStepLine({
        step: 'added-for-storybook',
        outcome: 'done',
        detail: `${name} ${getPackageVersion(name) ?? declaredRange}`,
      })
    ),
    ...(updatedPnpmSettings
      ? [
          renderPnpmSettingsLine({
            had: hadPnpmSettings,
            file: path.relative(projectRoot, pnpmSettingsFile),
          }),
        ]
      : []),
  ]);

  return { installedNow: true };
}

/** The packages the project's package.json declares, by name, with the range each asks for. */
function declaredDependencies(projectRoot: string): Record<string, string> {
  const packageJson = JSON.parse(fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf-8'));
  return { ...packageJson.devDependencies, ...packageJson.dependencies };
}

export default storybook;
