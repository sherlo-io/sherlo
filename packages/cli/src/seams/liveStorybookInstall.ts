/**
 * THE LIVE SETUP OF STORYBOOK (./liveWorkstation's `installStorybook`), in the order it is done:
 * Storybook's own installer with its install skipped (a failure there is step `installer`, and
 * nothing setup keeps is written yet), the trim of what the installer added that setup does not
 * keep, the packages setup names in package.json, pnpm's answer for esbuild, then the one install
 * (a failure there is step `packages`, with the files written). A rerun after an installer that
 * wrote only part of its files finds no Storybook and runs the installer again.
 */
import fs from 'fs';
import path from 'path';
import {
  BARE_APP_ASYNC_STORAGE_VERSION,
  EXPO_PACKAGE_NAME,
  REACT_NATIVE_PACKAGE_NAME,
  STORYBOOK_VERSIONS,
} from '../constants';
import type { AsyncStorageRelease } from './asyncStorageRelease';
import { findInstalledPackageJsonPath } from '../commands/init/requirements/findPackageJsonPaths';
import getPackageVersion from '../commands/init/requirements/getPackageVersion';
import rootRegistration from '../commands/init/steps/rootRegistration';
import { NEWEST_STORYBOOK_FOLDER } from '../commands/init/steps/storybookFolder';
import isPackageVersionCompatible, { hasCoreVersion } from '../helpers/isPackageVersionCompatible';
import { declaredDependencies, dependsOnExpo, readProjectJson } from '../helpers/projectJson';
import { runInstall } from './liveInstall';
import {
  ASYNC_STORAGE_PACKAGE,
  type AppJson,
  type PackageJson,
  withDependencies,
  withEsbuildBuildAnswer,
  withLiteMode,
  withLiteUi,
  withoutActionsAddon,
  withoutAsyncStorage,
  withoutDatetimepickerPlugin,
  withoutInstallerExtras,
} from './storybookTrim';

/** The first iOS version Sherlo's simulators run async-storage on, so an older release is skipped. */
const MIN_ASYNC_STORAGE_IOS = 15;
/** The animation packages a lite setup needs, at the newest versions that fit React Native below 0.87. */
const ANIMATION_PACKAGES_BELOW_RN_0_87 = {
  'react-native-reanimated': '4.3.4',
  'react-native-worklets': '0.8.3',
};
/** Storybook's peer that setup adds on an Expo app, at the version the Expo SDK bundles. */
const SAFE_AREA_CONTEXT_PACKAGE = 'react-native-safe-area-context';

type InstallParams = {
  installerCommand: string;
  command: string;
  projectRoot: string;
  pnpmSettingsFile: string;
};

/** Written the way the file was: its own indent and its final line break. */
function writeJson(file: string, content: unknown): void {
  const text = fs.readFileSync(file, 'utf8');
  const indent = /^([ \t]+)"/m.exec(text)?.[1] ?? '  ';
  fs.writeFileSync(
    file,
    `${JSON.stringify(content, null, indent)}${text.endsWith('\n') ? '\n' : ''}`
  );
}

/** The folder's file by its base name, whichever extension the installer gave it, or null. */
function storybookFile(projectRoot: string, baseName: 'index' | 'main'): string | null {
  const found = ['.ts', '.tsx', '.js', '.jsx']
    .map((extension) => path.join(projectRoot, NEWEST_STORYBOOK_FOLDER, baseName + extension))
    .find((file) => fs.existsSync(file));
  return found ?? null;
}

function rewriteFile(file: string | null, rewrite: (content: string) => string): void {
  if (!file) return;
  const content = fs.readFileSync(file, 'utf8');
  const rewritten = rewrite(content);
  if (rewritten !== content) fs.writeFileSync(file, rewritten);
}

/** Expo's own versions of the native modules, as `expo install` picks them; null when not installed. */
function bundledNativeModules(projectRoot: string): Record<string, string> | null {
  const expoPackageJson = findInstalledPackageJsonPath(EXPO_PACKAGE_NAME, projectRoot);
  return expoPackageJson
    ? (readProjectJson(path.dirname(expoPackageJson), 'bundledNativeModules.json') ?? null)
    : null;
}

/** Whether React Native is older than 0.87, null when its installed version cannot be read. */
function reactNativeIsBelow0_87(projectRoot: string): boolean | null {
  const installed = getPackageVersion(REACT_NATIVE_PACKAGE_NAME, projectRoot);
  if (!installed || !hasCoreVersion(installed)) return null;
  return !isPackageVersionCompatible({ version: installed, minVersion: '0.87.0' });
}

/**
 * The packages setup names in package.json beside Storybook's own. async-storage only where the app
 * declares none: the pinned version on a bare app, the SDK's pick on an Expo app when it declares
 * iOS 15 or higher; the animation packages
 * only where the app has none. `skippedAsyncStorage` says the index must go without it.
 */
async function packagesToAdd(
  packageJson: PackageJson,
  projectRoot: string,
  hasExpo: boolean,
  readRelease: (version: string) => Promise<AsyncStorageRelease | null>
): Promise<{ added: Record<string, string>; skippedAsyncStorage: boolean }> {
  const bundled = hasExpo ? bundledNativeModules(projectRoot) : null;
  const declared = declaredDependencies(packageJson);
  const added: Record<string, string> = {};

  // An app that declares async-storage keeps its line and its index, on every package manager.
  // Otherwise an app with expo gets the version its SDK picks, a bare app the version Sherlo tested
  // (the registry is not read for it).
  const appsAsyncStorage = ASYNC_STORAGE_PACKAGE in declared;
  const wanted = bundled?.[ASYNC_STORAGE_PACKAGE];
  const release =
    !appsAsyncStorage && wanted ? await readRelease(wanted.replace(/^[~^]/, '')) : null;
  const addsAsyncStorage = bundled
    ? release !== null && parseFloat(release.iosMinimum) >= MIN_ASYNC_STORAGE_IOS
    : !appsAsyncStorage;
  if (addsAsyncStorage) {
    added[ASYNC_STORAGE_PACKAGE] = wanted ?? BARE_APP_ASYNC_STORAGE_VERSION;
  }

  const animation = bundled
    ? Object.fromEntries(
        [SAFE_AREA_CONTEXT_PACKAGE, ...Object.keys(ANIMATION_PACKAGES_BELOW_RN_0_87)].flatMap(
          (name) => (bundled[name] ? [[name, bundled[name]]] : [])
        )
      )
    : reactNativeIsBelow0_87(projectRoot)
      ? ANIMATION_PACKAGES_BELOW_RN_0_87
      : {};
  for (const [name, version] of Object.entries(animation)) {
    if (!declared[name]) added[name] = version;
  }

  return { added, skippedAsyncStorage: !appsAsyncStorage && !addsAsyncStorage };
}

export async function installStorybookOnDisk(
  { installerCommand, command, projectRoot, pnpmSettingsFile }: InstallParams,
  readRelease: (version: string) => Promise<AsyncStorageRelease | null>
): Promise<{ updatedPnpmSettings: boolean }> {
  const packageJsonFile = path.join(projectRoot, 'package.json');
  const appsPackageJson: PackageJson = readProjectJson(projectRoot, 'package.json') ?? {};
  const appsAppJson: AppJson | undefined = readProjectJson(projectRoot, 'app.json');
  const hasExpo = dependsOnExpo(projectRoot);

  // NO FORCED COLOR FOR THE INSTALLER: with its install skipped it downloads the renderer from the
  // registry `yarn config get registry` prints, and Yarn 1 under a forced color starts that line
  // with escape codes the URL cannot parse ("0", since Yarn 1 reads "false" as forcing it).
  await runInstall({
    command: installerCommand,
    projectRoot,
    env: { FORCE_COLOR: '0' },
    step: 'installer',
  });

  rewriteFile(storybookFile(projectRoot, 'main'), withoutActionsAddon);
  // A bare app with Expo modules keeps the bundler config as the installer wrote it: its native code
  // opens its own name, which an Expo app's never does.
  const isBareWithExpoModules = hasExpo && rootRegistration(projectRoot).registers === 'named';
  const metroConfigFile = path.join(projectRoot, 'metro.config.js');
  if (!isBareWithExpoModules && fs.existsSync(metroConfigFile)) {
    rewriteFile(metroConfigFile, withLiteMode);
  }
  const appJsonFile = path.join(projectRoot, 'app.json');
  const appJson: AppJson | undefined = readProjectJson(projectRoot, 'app.json');
  const trimmedAppJson = appJson && withoutDatetimepickerPlugin(appJson, appsAppJson ?? appJson);
  if (trimmedAppJson !== appJson) writeJson(appJsonFile, trimmedAppJson);

  const packageJson = withoutInstallerExtras(
    readProjectJson(projectRoot, 'package.json') ?? {},
    appsPackageJson
  );

  const { added, skippedAsyncStorage } = await packagesToAdd(
    packageJson,
    projectRoot,
    hasExpo,
    readRelease
  );
  writeJson(packageJsonFile, withDependencies(packageJson, { ...added, ...STORYBOOK_VERSIONS }));

  rewriteFile(storybookFile(projectRoot, 'index'), (index) => {
    const withUi = hasExpo ? withLiteUi(index) : index;
    return skippedAsyncStorage ? withoutAsyncStorage(withUi) : withUi;
  });

  let updatedPnpmSettings = false;
  if (command.startsWith('pnpm')) {
    const before = fs.existsSync(pnpmSettingsFile)
      ? fs.readFileSync(pnpmSettingsFile, 'utf8')
      : null;
    const after = withEsbuildBuildAnswer(before);
    if (after !== null) fs.writeFileSync(pnpmSettingsFile, after);
    updatedPnpmSettings = after !== null;
  }

  await runInstall({ command, projectRoot, step: 'packages' });
  return { updatedPnpmSettings };
}
