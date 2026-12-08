/**
 * WHAT SETUP CHANGES IN THE FILES STORYBOOK'S INSTALLER WROTE: each function takes a file's content
 * and answers the content setup keeps. They are pure, so the live install (./liveStorybookInstall)
 * only reads and writes. The installer's own files stay as they are but for what is named here.
 */

export const ASYNC_STORAGE_PACKAGE = '@react-native-async-storage/async-storage';

const ACTIONS_ADDON = '@storybook/addon-ondevice-actions';
const DATETIMEPICKER_PLUGIN = '@react-native-community/datetimepicker';
const INSTALLER_SCRIPTS = ['storybook:ios', 'storybook:android'];
/** Setup adds async-storage itself, at the version it picks (./liveStorybookInstall). */
const INSTALLER_DEPENDENCIES = ['cross-env', ASYNC_STORAGE_PACKAGE];
const LITE_UI_IMPORT = "import { LiteUI } from '@storybook/react-native-ui-lite';";

type Dependencies = Record<string, string>;
export type PackageJson = {
  scripts?: Record<string, string>;
  dependencies?: Dependencies;
  devDependencies?: Dependencies;
  [key: string]: unknown;
};

/** The main config without the actions addon, which setup does not keep. */
export function withoutActionsAddon(main: string): string {
  const quoted = `['"]${ACTIONS_ADDON.replace(/[/@-]/g, '\\$&')}['"]`;
  return main
    .replace(new RegExp(`^[ \\t]*${quoted},?[ \\t]*\\n`, 'm'), '')
    .replace(new RegExp(`,\\s*${quoted}|${quoted}\\s*,?\\s*`), '');
}

/** What the key held, or undefined: a dependency is declared in either of the two lists. */
export function declaredVersion(packageJson: PackageJson, name: string): string | undefined {
  return packageJson.dependencies?.[name] ?? packageJson.devDependencies?.[name];
}

export type AppJson = { expo?: { plugins?: unknown[] } };

function pluginName(plugin: unknown): unknown {
  return Array.isArray(plugin) ? plugin[0] : plugin;
}

/**
 * The package.json without cross-env, async-storage and the storybook:ios and storybook:android
 * scripts the installer added: what the app's own file (from before the installer) already had
 * stays, at the app's own value.
 */
export function withoutInstallerExtras(
  packageJson: PackageJson,
  appsPackageJson: PackageJson
): PackageJson {
  const trimmed = { ...packageJson };
  for (const list of ['scripts', 'dependencies', 'devDependencies'] as const) {
    if (!trimmed[list]) continue;
    const appsEntries = appsPackageJson[list] ?? {};
    const entries = Object.entries(trimmed[list]!)
      .filter(
        ([name]) =>
          name in appsEntries ||
          !(list === 'scripts' ? INSTALLER_SCRIPTS : INSTALLER_DEPENDENCIES).includes(name)
      )
      .map(([name, value]) => [name, name in appsEntries ? appsEntries[name] : value]);
    if (Object.keys(trimmed[list]!).length === 0) continue;
    if (entries.length === 0) delete trimmed[list];
    else trimmed[list] = Object.fromEntries(entries);
  }
  return trimmed;
}

/**
 * The app.json without the datetimepicker config plugin the installer added; an app that had the
 * plugin before the installer keeps it.
 */
export function withoutDatetimepickerPlugin(appJson: AppJson, appsAppJson: AppJson): AppJson {
  const plugins = appJson.expo?.plugins;
  const appHadIt = appsAppJson.expo?.plugins?.some(
    (plugin) => pluginName(plugin) === DATETIMEPICKER_PLUGIN
  );
  if (!plugins || appHadIt) return appJson;

  const kept = plugins.filter((plugin) => pluginName(plugin) !== DATETIMEPICKER_PLUGIN);
  if (kept.length === plugins.length) return appJson;
  const { plugins: _removed, ...expo } = appJson.expo!;
  return { ...appJson, expo: kept.length > 0 ? { ...expo, plugins: kept } : expo };
}

/** The package.json with these packages declared at these versions, its dependencies in order. */
export function withDependencies(packageJson: PackageJson, added: Dependencies): PackageJson {
  const dependencies = Object.fromEntries(
    Object.entries({ ...packageJson.dependencies, ...added }).sort(([first], [second]) =>
      first.localeCompare(second)
    )
  );
  // A package is in one list: the one the install adds it to.
  const devEntries = Object.entries(packageJson.devDependencies ?? {}).filter(
    ([name]) => !(name in added)
  );

  // Every other key keeps its place in the file.
  const result: PackageJson = {};
  for (const [key, value] of Object.entries(packageJson)) {
    if (key === 'dependencies') result.dependencies = dependencies;
    else if (key !== 'devDependencies') result[key] = value;
    else if (devEntries.length > 0) result.devDependencies = Object.fromEntries(devEntries);
  }
  if (!packageJson.dependencies) result.dependencies = dependencies;
  return result;
}

/**
 * The index with the lite UI, which the installer writes only for a bare app: its import after the
 * AsyncStorage import (or the last import), and `CustomUIComponent: LiteUI` after the storage block
 * (or the last option). An index that already has it is kept as it is.
 */
export function withLiteUi(index: string): string {
  if (index.includes('LiteUI')) return index;

  const imports = [...index.matchAll(/^import\b[^\n]*;[ \t]*$/gm)];
  const asyncStorageImport = imports.find((match) => match[0].includes(ASYNC_STORAGE_PACKAGE));
  const importAfter = asyncStorageImport ?? imports[imports.length - 1];
  const withImport = importAfter
    ? `${index.slice(0, importAfter.index! + importAfter[0].length)}\n${LITE_UI_IMPORT}${index.slice(importAfter.index! + importAfter[0].length)}`
    : `${LITE_UI_IMPORT}\n${index}`;

  const optionsStart = withImport.indexOf('getStorybookUI({');
  const optionsEnd = /\n([ \t]*)\}\);/.exec(withImport.slice(optionsStart));
  if (optionsStart === -1 || !optionsEnd) return withImport;

  const closingLine = optionsStart + optionsEnd.index + 1;
  const lastOption = withImport.slice(0, closingLine).trimEnd();
  const comma = /[,{]$/.test(lastOption) ? '' : ',';
  return `${lastOption}${comma}\n${optionsEnd[1]}  CustomUIComponent: LiteUI,\n${withImport.slice(closingLine)}`;
}

/**
 * The index without async-storage: its import and its `storage` block go, and the selection is no
 * longer remembered (`shouldPersistSelection: false`), as storing it needs the package.
 */
export function withoutAsyncStorage(index: string): string {
  const withoutImport = index.replace(
    /^import\s+AsyncStorage\s+from\s+['"]@react-native-async-storage\/async-storage['"];?[ \t]*\n/m,
    ''
  );
  const storageBlock = /^([ \t]*)storage:\s*\{[^}]*\},?[ \t]*\n/m;
  const persistsSelection = /shouldPersistSelection:\s*\w+/;
  if (persistsSelection.test(withoutImport)) {
    return withoutImport
      .replace(storageBlock, '')
      .replace(persistsSelection, 'shouldPersistSelection: false');
  }
  return withoutImport.replace(storageBlock, '$1shouldPersistSelection: false,\n');
}

/**
 * pnpm's settings file with the answer for esbuild, whose install script Storybook brings and the
 * app does not need: without an answer pnpm stops the install. Null when the file already has one.
 */
export function withEsbuildBuildAnswer(settings: string | null): string | null {
  if (settings !== null && /^\s+esbuild:/m.test(settings)) return null;

  const answer =
    '  # Added by Sherlo: Storybook brings esbuild, whose install script your app does not need.\n  # Without an answer here, pnpm stops the install.\n  esbuild: false\n';
  if (settings === null || settings.trim() === '') return `allowBuilds:\n${answer}`;
  if (/^allowBuilds:[ \t]*$/m.test(settings)) {
    return settings.replace(/^allowBuilds:[ \t]*\n/m, `allowBuilds:\n${answer}`);
  }
  return `${settings.endsWith('\n') ? settings : `${settings}\n`}\nallowBuilds:\n${answer}`;
}
