import { readFile } from 'fs/promises';
import { join } from 'path';
import {
  SHERLO_REACT_NATIVE_STORYBOOK_PACKAGE_NAME,
  STORYBOOK_REACT_NATIVE_PACKAGE_NAME,
} from '../../../constants';
import {
  getCwd,
  getErrorWithCustomMessage,
  spinner as createSpinner,
  throwError,
} from '../../../helpers';
import {
  renderInstallFailed,
  renderSherloHeldBackByYarn,
  renderSherloNotPublished,
} from '../../../render/initInstallRefusals';
import { renderStorybookPinsExactVersions } from '../../../render/initStorybookRefusals';
import { saysVersionNotPublished } from '../../../render/installOutput';
import {
  renderFailedInitStepLine,
  renderInitStepLine,
  renderRunningInstallStep,
} from '../../../render/initSteps';
import type { InstallFailure } from '../../../seams/installFailures';
import { workstation } from '../../../seams/workstation';
import { setupReader } from '../../feedback/runningAgent';
import { printLines } from '../helpers';
import detectPackageManager from '../helpers/detectPackageManager';
import getDeclaredPackageVersion from '../requirements/getDeclaredPackageVersion';
import getPackageVersion from '../requirements/getPackageVersion';
import storybookUpgrade from '../requirements/storybookUpgrade';
import { addCommand, sherloSdkPackageSpec, sherloSdkVersionRange } from './installCommands';

/**
 * Storybook for React Native 10.5.2 to 10.6.1 demand these peers at one exact version each
 * (react-native-safe-area-context 5.8.0, react-native-reanimated 4.5.1, per `npm view`); 10.6.2
 * made them loose again.
 */
const STORYBOOK_EXACT_PEERS = ['react-native-safe-area-context', 'react-native-reanimated'];

/** How Yarn 4 ends the error when its day hold (npmMinimalAgeGate) blocks every version asked for. */
const YARN_AGE_HOLD_TEXT = 'are quarantined';

export function storybookPinsExactPeers(version: string): boolean {
  // A prerelease tag after the patch number is not read.
  const [major, minor, patch] = version.split(/[.-]/).map(Number);
  const isAtLeast10_5_2 = major === 10 && (minor > 5 || (minor === 5 && patch >= 2));
  const isAtMost10_6_1 = major === 10 && (minor < 6 || (minor === 6 && patch <= 1));
  return isAtLeast10_5_2 && isAtMost10_6_1;
}

async function installSherlo(): Promise<void> {
  const spinner = createSpinner(renderRunningInstallStep('installing-sherlo')).start();

  let packageJson;
  const packageJsonPath = join(getCwd(), 'package.json');
  try {
    packageJson = JSON.parse(await readFile(packageJsonPath, 'utf-8'));
  } catch (error) {
    spinner.fail();

    console.log();

    throwError({
      type: 'unexpected',
      error: getErrorWithCustomMessage(error, `Invalid ${packageJsonPath}`),
    });
  }

  // An SDK the app already depends on (the step before this one left it alone when it is at this
  // tool's version) is at another version: it gets the newest its range allows, and the line says
  // Updated.
  const hadSdk = Boolean(
    packageJson.dependencies?.[SHERLO_REACT_NATIVE_STORYBOOK_PACKAGE_NAME] ??
    packageJson.devDependencies?.[SHERLO_REACT_NATIVE_STORYBOOK_PACKAGE_NAME]
  );
  // A sibling app's SDK, hoisted to the monorepo root, is not this app's: not read as installed.
  const versionBeforeInstall = await getDeclaredPackageVersion(
    SHERLO_REACT_NATIVE_STORYBOOK_PACKAGE_NAME
  );

  const sherloVersion = workstation().sherloVersion();
  const packageSpec = sherloSdkPackageSpec(
    process.env.SHERLO_SDK_PATH,
    process.env.SHERLO_SDK_VERSION,
    sherloVersion
  );

  // Detected FROM THE PROJECT, not from wherever the process happens to be standing - the project
  // is what the manager will be run in, and it is what a pose lays out in `files`.
  const tool = await detectPackageManager(getCwd());
  const commandToRun = addCommand(tool, [packageSpec]);

  try {
    // Through the workstation seam - the one place `sherlo init` acts on the machine it runs on -
    // so a posed run answers the install from its `workstation` and never starts a real manager.
    await workstation().addPackage({
      packageSpec,
      // Only `--json` lets Yarn 2+ tell an error from a warning (../../../render/installOutput).
      command: tool === 'yarn@berry' ? `${commandToRun} --json` : commandToRun,
      projectRoot: getCwd(),
      env: tool.startsWith('yarn') ? { YARN_ENABLE_IMMUTABLE_INSTALLS: 'false' } : undefined,
    });
  } catch (error) {
    spinner.stop();
    printLines(renderFailedInitStepLine('installing-sherlo'));

    const { output, logFile } = error as InstallFailure;

    // npm alone refuses a peer it cannot meet (Yarn, pnpm and Bun warn and go on), so only npm
    // stops on the exact versions these Storybook releases demand, and installing Sherlo again would
    // stop the same way: the way out is Storybook's. Only when npm itself names a Storybook package
    // as the one demanding the peer - any other conflict is the usual install refusal.
    const storybookVersion = await getDeclaredPackageVersion(STORYBOOK_REACT_NATIVE_PACKAGE_NAME);
    const unmetPeer = tool === 'npm' ? unmetPeerOfNpm(output) : null;
    if (
      unmetPeer !== null &&
      isStorybookPackage(unmetPeer.requirer) &&
      STORYBOOK_EXACT_PEERS.includes(unmetPeer.peer) &&
      storybookVersion !== null &&
      storybookPinsExactPeers(storybookVersion)
    ) {
      throwError({
        ...renderStorybookPinsExactVersions({
          current: storybookVersion,
          pinnedPackages: STORYBOOK_EXACT_PEERS,
          upgrade: await storybookUpgrade(),
          reader: setupReader(),
        }),
        errorToReport: error,
      });
    }

    // A NEW MAJOR'S FIRST DAYS ON MODERN YARN: Yarn holds back a version younger than its
    // npmMinimalAgeGate (default a day), and the major has no older version yet, so every version
    // the range allows is held and the install fails the same way until then. No fix helps before
    // then, so the screen says when Yarn installs it instead, with the project's own setting. Yarn says so in its own words (YN0016 'All versions satisfying "^3" are quarantined',
    // spike yarn-age-hold-error); YN0016 alone is any resolution error (the install-failed fix), and
    // YN0082 "No candidates found" is a range nothing was ever published for (the not-published
    // screen below).
    if (
      tool === 'yarn@berry' &&
      packageSpec.endsWith(`@${sherloSdkVersionRange(sherloVersion)}`) &&
      output.includes(YARN_AGE_HOLD_TEXT)
    ) {
      throwError({
        ...renderSherloHeldBackByYarn({
          version: sherloVersion,
          ageGateMinutes: await workstation().readYarnAgeGateMinutes(getCwd()),
        }),
        errorToReport: error,
      });
    }

    // SETUP IS OUT BEFORE ITS PACKAGE: the registry has no Sherlo the range allows, so the same
    // command fails the same way and no fix of the person's helps - only time does.
    if (
      packageSpec.endsWith(`@${sherloSdkVersionRange(sherloVersion)}`) &&
      saysVersionNotPublished({
        tool,
        output,
        packageName: SHERLO_REACT_NATIVE_STORYBOOK_PACKAGE_NAME,
      })
    ) {
      throwError({
        ...renderSherloNotPublished({
          version: sherloVersion,
          failed: { command: commandToRun, tool, output, logFile },
        }),
        errorToReport: error,
      });
    }

    // The fix line names the same package the install asked for, so the person's retry gets what
    // setup would have installed.
    throwError({
      ...renderInstallFailed({
        command: commandToRun,
        tool,
        output,
        logFile,
      }),
      errorToReport: error,
    });
  }

  // The version the manager actually chose, read back from node_modules: on the day this CLI's
  // version comes out, Yarn 4 refuses a version under a day old and installs the one before it.
  // A project with no node_modules (Yarn Plug'n'Play) has nothing to read, so the line names the
  // range that was asked for.
  const installedVersion =
    getPackageVersion(SHERLO_REACT_NATIVE_STORYBOOK_PACKAGE_NAME) ??
    packageSpec.slice(SHERLO_REACT_NATIVE_STORYBOOK_PACKAGE_NAME.length + 1);

  spinner.stop();
  // AN INSTALL THAT CHANGED NOTHING IS ALREADY DONE: on the day this CLI's version comes out, a
  // rerun on Yarn 4 asks for the range again and keeps the version the first run installed.
  const versionUnchanged = versionBeforeInstall === installedVersion;
  printLines([
    renderInitStepLine({
      step: hadSdk && !versionUnchanged ? 'updated-sherlo' : 'installed-sherlo',
      outcome: versionUnchanged ? 'already' : 'done',
      detail: installedVersion,
    }),
  ]);
}

/**
 * The peer npm's ERESOLVE could not meet, and the package that demands it, read off the line npm
 * prints under "Could not resolve dependency:" (npm 7 and newer, arborist's explain-eresolve):
 * `npm error peer react-native-reanimated@"4.5.1" from @storybook/react-native@10.6.1` - `npm ERR!`
 * before npm 10.4. Null when the output holds no such line.
 */
export function unmetPeerOfNpm(output: string): { peer: string; requirer: string } | null {
  const match = output.match(
    /Could not resolve dependency:\r?\n(?:npm (?:error|ERR!) )?(?:peer|peerOptional) (\S+?)@"[^"]*" from (\S+?)@\S+/
  );
  return match ? { peer: match[1], requirer: match[2] } : null;
}

function isStorybookPackage(name: string): boolean {
  return name === 'storybook' || name.startsWith('@storybook/');
}

export default installSherlo;
