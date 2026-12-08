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
import { EXPO_PACKAGE_NAME, REACT_NATIVE_PACKAGE_NAME, STORYBOOK_VERSIONS } from '../constants';
import type { AsyncStorageRelease } from './asyncStorageRelease';
import { runInstall } from './liveInstall';
import {
  ASYNC_STORAGE_PACKAGE,
  declaredVersion,
  type PackageJson,
  withDependencies,
  withEsbuildBuildAnswer,
  withLiteUi,
  withoutActionsAddon,
  withoutAsyncStorage,
  withoutDatetimepickerPlugin,
  withoutInstallerExtras,
} from './storybookTrim';

const STORYBOOK_FOLDER = '.rnstorybook';
/** The first iOS version Sherlo's simulators run async-storage on, so an older release is skipped. */
const MIN_ASYNC_STORAGE_IOS = 15;
/** The animation packages a lite setup needs, at the newest versions that fit React Native below 0.87. */
const ANIMATION_PACKAGES_BELOW_RN_0_87 = {
  'react-native-reanimated': '4.3.4',
  'react-native-worklets': '0.8.3',
};

type InstallParams = {
  installerCommand: string;
  command: string;
  projectRoot: string;
  pnpmSettingsFile: string;
};

function readJson<Shape>(file: string): Shape | null {
  return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')) as Shape) : null;
}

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
    .map((extension) => path.join(projectRoot, STORYBOOK_FOLDER, baseName + extension))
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
  return readJson(
    path.join(projectRoot, 'node_modules', EXPO_PACKAGE_NAME, 'bundledNativeModules.json')
  );
}

/** Whether React Native is older than 0.87, null when its installed version cannot be read. */
function reactNativeIsBelow0_87(projectRoot: string): boolean | null {
  const installed = readJson<{ version?: string }>(
    path.join(projectRoot, 'node_modules', REACT_NATIVE_PACKAGE_NAME, 'package.json')
  );
  const minor = /^0\.(\d+)\./.exec(installed?.version ?? '')?.[1];
  return minor === undefined ? null : Number(minor) < 87;
}

/**
 * The packages setup names in package.json beside Storybook's own. async-storage only when the
 * release setup would add declares iOS 15 or higher; the animation packages only where the app has
 * none. `skippedAsyncStorage` says the index must go without it.
 */
async function packagesToAdd(
  packageJson: PackageJson,
  projectRoot: string,
  readRelease: (version: string) => Promise<AsyncStorageRelease | null>
): Promise<{ added: Record<string, string>; skippedAsyncStorage: boolean }> {
  const bundled = declaredVersion(packageJson, EXPO_PACKAGE_NAME)
    ? bundledNativeModules(projectRoot)
    : null;
  const added: Record<string, string> = {};

  // An app with expo gets the version its SDK picks, a bare app the newest release.
  const wanted = bundled ? bundled[ASYNC_STORAGE_PACKAGE] : 'latest';
  const release = wanted ? await readRelease(wanted.replace(/^[~^]/, '')) : null;
  const addsAsyncStorage =
    release !== null && parseFloat(release.iosMinimum) >= MIN_ASYNC_STORAGE_IOS;
  if (addsAsyncStorage) added[ASYNC_STORAGE_PACKAGE] = bundled ? wanted : `^${release.version}`;

  const animation = bundled
    ? Object.fromEntries(
        Object.keys(ANIMATION_PACKAGES_BELOW_RN_0_87).flatMap((name) =>
          bundled[name] ? [[name, bundled[name]]] : []
        )
      )
    : reactNativeIsBelow0_87(projectRoot)
      ? ANIMATION_PACKAGES_BELOW_RN_0_87
      : {};
  for (const [name, version] of Object.entries(animation)) {
    if (!declaredVersion(packageJson, name)) added[name] = version;
  }

  return { added, skippedAsyncStorage: !addsAsyncStorage };
}

/** The app's own async-storage line put back as it was: the installer may have named it too. */
function withAppsAsyncStorage(trimmed: PackageJson, appsPackageJson: PackageJson): PackageJson {
  const result = { ...trimmed };
  for (const list of ['dependencies', 'devDependencies'] as const) {
    const entries = Object.entries(trimmed[list] ?? {}).filter(
      ([name]) => name !== ASYNC_STORAGE_PACKAGE
    );
    const appsVersion = appsPackageJson[list]?.[ASYNC_STORAGE_PACKAGE];
    const restored =
      appsVersion === undefined ? entries : [...entries, [ASYNC_STORAGE_PACKAGE, appsVersion]];
    if (restored.length > 0) result[list] = Object.fromEntries(restored);
    else delete result[list];
  }
  return result;
}

export async function installStorybookOnDisk(
  { installerCommand, command, projectRoot, pnpmSettingsFile }: InstallParams,
  readRelease: (version: string) => Promise<AsyncStorageRelease | null>
): Promise<{ updatedPnpmSettings: boolean }> {
  const packageJsonFile = path.join(projectRoot, 'package.json');
  const appsPackageJson = readJson<PackageJson>(packageJsonFile) ?? {};
  const appsAsyncStorage = declaredVersion(appsPackageJson, ASYNC_STORAGE_PACKAGE) !== undefined;

  await runInstall({ command: installerCommand, projectRoot, step: 'installer' });

  rewriteFile(storybookFile(projectRoot, 'main'), withoutActionsAddon);
  const appJsonFile = path.join(projectRoot, 'app.json');
  const appJson = readJson<{ expo?: { plugins?: unknown[] } }>(appJsonFile);
  const trimmedAppJson = appJson && withoutDatetimepickerPlugin(appJson);
  if (trimmedAppJson !== appJson) writeJson(appJsonFile, trimmedAppJson);

  let packageJson = withoutInstallerExtras(readJson<PackageJson>(packageJsonFile) ?? {});
  packageJson = withAppsAsyncStorage(packageJson, appsPackageJson);
  const hasExpo = declaredVersion(packageJson, EXPO_PACKAGE_NAME) !== undefined;

  // An app that declares async-storage keeps its line and its index, on every package manager.
  const { added, skippedAsyncStorage } = appsAsyncStorage
    ? { added: {}, skippedAsyncStorage: false }
    : await packagesToAdd(packageJson, projectRoot, readRelease);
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
