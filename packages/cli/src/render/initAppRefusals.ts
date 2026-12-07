/**
 * WHAT `sherlo init` PRINTS WHEN IT STOPS BECAUSE OF THE APP: where it is, what it holds, and what is installed in it.
 *
 * Pure, like everything under ./: state in, the `message` and `below` that `throwError` prints.
 * What every refusal ends on, and how it is built, is ./initRefusal.
 */
import typedInitCommand from '../commands/init/typedInitCommand';
import { renderCode } from './initLines';
import type { FeedbackReader } from './initFeedback';
import type { InitRefusal } from './initRefusal';
import { commandLine, plainWords, rerunLines, makeRefusal, goToFolderLines } from './initRefusal';

/** The folder has no package.json at all. */
export function renderNotInAnApp({ folder }: { folder: string }): InitRefusal {
  return makeRefusal(
    `No package.json in ${folder}`,
    goToFolderLines("your app's folder", '<your app folder>')
  );
}

/**
 * The folder is a monorepo's root. `appFolders` are the workspaces that hold an app - react-native
 * in their dependencies and an app.json, or both native folders - relative to the root, so the fix
 * names the very folder to go to.
 */
export function renderMonorepoRoot({ appFolders }: { appFolders: string[] }): InitRefusal {
  const fix =
    appFolders.length === 1
      ? goToFolderLines("the app's folder", appFolders[0])
      : appFolders.length > 1
        ? [
            plainWords('Apps found:'),
            ...appFolders.map((folder) => commandLine(folder)),
            '',
            plainWords('Go to the one to test and run setup again:'),
            // A placeholder, not the first app: a real folder here reads as setup's own pick.
            commandLine('cd <your app folder>'),
            commandLine(typedInitCommand()),
          ]
        : // NO APP IN ANY WORKSPACE: a folder placeholder would send the reader looking for one
          // here, so the screen says none was found and where setup runs instead.
          [
            plainWords("No React Native app was found in this workspace's packages."),
            plainWords("Run setup inside your React Native app's folder:"),
            commandLine(typedInitCommand()),
          ];

  return makeRefusal('This folder is a monorepo root', fix);
}

/**
 * The monorepo root's `workspaces` is not a list of folders (npm, Yarn, Bun) nor Yarn's
 * `{ "packages": [...] }`, e.g. the string `"apps/*"`. The fix prints the value it holds, then one
 * example of the right shape: a fix built from the value would need a form per wrong shape (a
 * string, a "packages" string, a number), each a branch no common mistake earns. The package
 * manager links the listed folders only when it installs, so `installCommand` (the app's own, e.g.
 * `npm install`) comes before the rerun.
 */
export function renderWorkspacesWrongShape({
  file,
  value,
  installCommand,
}: {
  file: string;
  value: unknown;
  installCommand: string;
}): InitRefusal {
  return makeRefusal(`"workspaces" in ${file} isn't a list of folders`, [
    plainWords('It holds:'),
    commandLine(`"workspaces": ${JSON.stringify(value)}`),
    plainWords("Change it to a list of your apps' folders, like:"),
    commandLine('"workspaces": ["apps/*"]'),
    '',
    plainWords('Install your dependencies, then run setup again:'),
    commandLine(installCommand),
    commandLine(typedInitCommand()),
  ]);
}

/** package.json does not list react-native. */
export function renderNoReactNative(): InitRefusal {
  return makeRefusal(
    "package.json doesn't list react-native",
    goToFolderLines("your React Native app's folder", '<your app folder>')
  );
}

/**
 * No lockfile and no `packageManager` field say which package manager the app uses. Naming one would
 * be a guess, so the fix names none: the person's own manager writes the lockfile setup reads.
 */
export function renderNoPackageManager(): InitRefusal {
  return makeRefusal("Can't tell which package manager this app uses", [
    plainWords('Install your dependencies with your package manager, so it writes its lockfile.'),
    ...rerunLines(),
  ]);
}

/**
 * Lockfiles of two package managers lie side by side and no `packageManager` field picks one:
 * setup would run whichever its detector finds first, which may not be the person's. `lockfiles`
 * are named from the app's folder, e.g. `yarn.lock`, `../../package-lock.json`; `managers` are the
 * managers those lockfiles belong to, e.g. `yarn`, `npm`, each offered as the field's value. The
 * version is the one placeholder left: no file of the app says which version of a manager the person
 * runs, only the manager itself does.
 */
export function renderTwoLockfiles({
  lockfiles,
  managers,
}: {
  lockfiles: string[];
  managers: string[];
}): InitRefusal {
  return makeRefusal("Can't tell which package manager this app uses", [
    plainWords('Lockfiles of more than one package manager:'),
    ...lockfiles.map((lockfile) => commandLine(lockfile)),
    '',
    plainWords("Delete the lockfile of the one you don't use, or name yours in package.json:"),
    ...managers.map((manager) => `  ${renderCode(`"packageManager": "${manager}@<version>"`)}`),
    plainWords(
      `<version> is what ${managers.map((manager) => `\`${manager} --version\``).join(' or ')} prints.`
    ),
    ...rerunLines(),
  ]);
}

/**
 * A package package.json lists is not in node_modules: the dependencies were never installed.
 * `installCommand` is the project's own package manager's, e.g. `yarn install`.
 */
export function renderPackagesNotInstalled({
  packageName,
  installCommand,
}: {
  packageName: string;
  installCommand: string;
}): InitRefusal {
  return makeRefusal(`${packageName} isn't installed`, [
    plainWords('Install your dependencies, then run setup again:'),
    commandLine(installCommand),
    commandLine(typedInitCommand()),
  ]);
}

/**
 * The app's packages are installed by Yarn Plug'n'Play, with no node_modules folder for setup or
 * Storybook's Metro to read. Yarn's own setting puts node_modules back. `yarnrc` is named from the
 * app's folder, e.g. `.yarnrc.yml`, `../../.yarnrc.yml`. `pnpLine` is the line that file already
 * holds, e.g. `nodeLinker: pnp`, to be changed rather than added beside; null when it has none.
 * `yarnrcExists` is false when there is no such file yet, so the fix says to create it.
 */
export function renderPlugNPlay({
  yarnrc,
  pnpLine,
  yarnrcExists,
}: {
  yarnrc: string;
  pnpLine: string | null;
  yarnrcExists: boolean;
}): InitRefusal {
  return makeRefusal("Setup can't read packages installed with Yarn Plug'n'Play", [
    ...(pnpLine
      ? [plainWords(`Change this line in ${yarnrc}:`), commandLine(pnpLine), plainWords('to:')]
      : yarnrcExists
        ? [plainWords(`Add this line to ${yarnrc}:`)]
        : [plainWords(`Create ${yarnrc} with this line:`)]),
    commandLine('nodeLinker: node-modules'),
    '',
    plainWords('Install your dependencies, then run setup again:'),
    commandLine('yarn install'),
    commandLine(typedInitCommand()),
  ]);
}

/**
 * React Native is older than Sherlo supports. An upgrade changes the whole app, so the person
 * decides it: an agent reads one more line saying it upgrades only with the user's OK. The commands
 * are Expo's and React Native's own, and both land on the oldest supported version: the smallest
 * jump breaks the least.
 */
export function renderReactNativeTooOld({
  current,
  min,
  isExpo,
  expoSdk,
  minExpoSdk,
  addReactNativeCommand,
  reader = 'person',
}: {
  current: string;
  min: string;
  isExpo: boolean;
  /** An Expo app's SDK major, e.g. 54: an Expo user knows the SDK number, not the React Native one. */
  expoSdk?: number;
  minExpoSdk: number;
  /** The project's package manager adding the oldest supported React Native, e.g. `yarn add react-native@0.82.0`. */
  addReactNativeCommand: string;
  reader?: FeedbackReader;
}): InitRefusal {
  const title =
    isExpo && expoSdk !== undefined
      ? `Expo SDK ${expoSdk} is too old: Sherlo needs Expo SDK ${minExpoSdk} or newer`
      : `React Native ${current} is too old: Sherlo needs ${min} or newer`;
  return makeRefusal(title, [
    ...(reader === 'agent'
      ? [plainWords("AI agents upgrade it only with the user's OK."), '']
      : []),
    ...(isExpo
      ? [
          plainWords('Upgrade Expo, then run setup again:'),
          commandLine(`npx expo install expo@^${minExpoSdk}.0.0`),
          commandLine('npx expo install --fix'),
          commandLine(typedInitCommand()),
        ]
      : [
          plainWords(
            "Make the native changes React Native's Upgrade Helper lists for your versions:"
          ),
          commandLine('https://react-native-community.github.io/upgrade-helper'),
          '',
          plainWords('Then upgrade the package and run setup again:'),
          commandLine(addReactNativeCommand),
          commandLine(typedInitCommand()),
        ]),
  ]);
}

/** A JSON file setup reads is not valid JSON; `reason` is the parser's own "line 12 column 3". */
export function renderInvalidJson({ path, reason }: { path: string; reason: string }): InitRefusal {
  return makeRefusal(`${path} isn't valid JSON`, [
    plainWords(reason),
    '',
    plainWords('Fix the file, then run setup again:'),
    commandLine(typedInitCommand()),
  ]);
}

/**
 * A file of the app setup could not read or write: `file` is named from the app's folder. The fix
 * is the person's. The `cause` is a `blocker` when setup found what is in the way by looking at the
 * path, named with its fix, e.g. ".github is a file, not a folder: rename or remove it": it stands
 * in for the system's words, which name a call, not the thing to change. When nothing on the path
 * is in the way (no permission, a full disk), it is the `reason`: the system's own words without the
 * path they name, e.g. "EACCES: permission denied", or a parser's.
 */
export function renderFileAccessFailed({
  access,
  file,
  cause,
}: {
  access: 'read' | 'write';
  file: string;
  cause: { blocker: string } | { reason: string };
}): InitRefusal {
  return makeRefusal(
    `Setup can't ${access} ${file}`,
    'blocker' in cause
      ? [plainWords(cause.blocker), ...rerunLines()]
      : [
          plainWords(cause.reason),
          '',
          plainWords('Fix the error, then run setup again. It picks up where it stopped:'),
          commandLine(typedInitCommand()),
        ]
  );
}

/**
 * An installed package's package.json setup could not read: `unreadable` is the file, or the
 * version it holds when that is not one setup can compare ("react-native's version (0.88)");
 * `reason` is the read's or the parser's own words. A plain install skips a package it believes is
 * unchanged, so its folder is deleted first; the install command is the project's own package
 * manager's, which writes it again.
 */
export function renderInstalledPackageUnreadable({
  unreadable,
  packageFolder,
  reason,
  installCommand,
}: {
  unreadable: string;
  packageFolder: string;
  reason: string;
  installCommand: string;
}): InitRefusal {
  return makeRefusal(`Can't read ${unreadable}`, [
    plainWords(reason),
    '',
    plainWords(`Delete the ${packageFolder} folder, then reinstall and run setup again:`),
    commandLine(installCommand),
    commandLine(typedInitCommand()),
  ]);
}
