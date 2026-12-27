/**
 * WHAT `sherlo init` PRINTS WHEN IT STOPS BECAUSE OF STORYBOOK: its version, its folder and the Metro config that loads it.
 *
 * Pure, like everything under ./: state in, the `message` and `below` that `throwError` prints.
 * What every refusal ends on, and how it is built, is ./initRefusal.
 */

import { renderCode, renderStorybookIndexFile, renderStorybookMainFile } from "./initLines";
import type { FeedbackReader } from "./initFeedback";
import type { InitRefusal } from "./initRefusal";
import { commandLine, plainWords, choiceName, rerunLines, makeRefusal } from "./initRefusal";

/**
 * What git knows of a folder gone from the project:
 *
 *     in-last-commit  - the last commit still holds it: it was deleted and the deletion not committed
 *     deleted         - a commit deleted it, with that commit's short hash
 *     never           - git's history never held it
 *     unknown         - no repository, or the git read failed: nothing is known either way
 */
export type FolderHistory =
  | { held: "in-last-commit" }
  | { held: "deleted"; commit: string }
  | { held: "never" }
  | { held: "unknown" };

/** The app's own withStorybook call: the config it wraps, and every option but configPath. */
export type WithStorybookCall = { config: string; otherOptions: string[] };

/**
 * The Storybook upgrade both Storybook refusals end on (../commands/init/requirements/storybookUpgrade):
 * a remove and an add, or the add alone, in the app's own package manager.
 */
export type StorybookUpgrade = {
  commands: string[];
  /**
   * Where to run them, relative to the app's folder, and the way back to the app's folder from
   * there; null when it is the app's folder itself.
   */
  folder: { there: string; back: string } | null;
};

/**
 * After the upgrade no file needs a change by hand. Like any upgrade, an agent makes it only with
 * the user's OK. Storybook held in a workspace root's package.json is upgraded there: the commands
 * start with the `cd` to it, and the rerun with the `cd` back, as setup runs in the app's folder.
 */
function upgradeStorybook(
  { commands, folder }: StorybookUpgrade,
  reader: FeedbackReader,
): string[] {
  return [
    ...(reader === "agent"
      ? [plainWords("AI agents upgrade it only with the user's OK."), ""]
      : []),
    plainWords(
      folder
        ? "Upgrade Storybook in the folder whose package.json holds it:"
        : "Upgrade Storybook:",
    ),
    ...(folder ? [commandLine(`cd ${folder.there}`)] : []),
    ...commands.map((command) => commandLine(command)),
    ...rerunLines(folder?.back),
  ];
}

/**
 * Storybook is older than Sherlo supports: the one way out is upgrading it, with the command that
 * does it. Removing it for setup to install afresh is not offered, as it could delete the app's
 * stories.
 */
export function renderStorybookTooOld({
  current,
  min,
  upgrade,
  reader = "person",
}: {
  current: string;
  min: string;
  upgrade: StorybookUpgrade;
  reader?: FeedbackReader;
}): InitRefusal {
  return makeRefusal(
    `Storybook ${current} is too old: Sherlo needs ${min} or newer`,
    upgradeStorybook(upgrade, reader),
  );
}

/**
 * The app's Storybook is one of the releases that demand exact versions of two packages the app
 * already has at others, and npm stopped Sherlo's install on it. The way out is the same Storybook
 * upgrade as for a too-old one: the newest releases made those versions loose again.
 */
export function renderStorybookPinsExactVersions({
  current,
  pinnedPackages,
  upgrade,
  reader = "person",
}: {
  current: string;
  /** The packages those releases pin, e.g. react-native-safe-area-context. */
  pinnedPackages: string[];
  upgrade: StorybookUpgrade;
  reader?: FeedbackReader;
}): InitRefusal {
  return makeRefusal(
    `Storybook ${current} demands exact versions of ${pinnedPackages.join(" and ")}`,
    upgradeStorybook(upgrade, reader),
  );
}

/**
 * The Metro config's export is not a call setup can wrap, so the one edit is the person's: the
 * lines are shown whole, in the module style the file uses, and in both, lettered, only when setup
 * cannot tell which it uses. The swap of Storybook's own withStorybook is asked for only when setup
 * read it in the file.
 */
export function renderMetroConfigUnreadable({
  path,
  moduleStyle,
  hasStorybooksWithStorybook,
  exportedFunctionReturns,
}: {
  path: string;
  /** How the config loads modules, read from its text; 'unknown' when it uses both or neither. */
  moduleStyle: "require" | "import" | "unknown";
  /** Whether the config loads Storybook's own withStorybook, which Sherlo's replaces. */
  hasStorybooksWithStorybook: boolean;
  /**
   * The name a config exported as a function returns, read from its code: the wrapped line is that
   * return, since Metro calls the function and the export itself is no config. Null otherwise.
   */
  exportedFunctionReturns: string | null;
}): InitRefusal {
  const showsBoth = moduleStyle === "unknown";
  const wrappedLine = (exportLine: string) =>
    exportedFunctionReturns === null
      ? exportLine
      : `return withStorybook(${exportedFunctionReturns});`;
  return makeRefusal(`Setup can't edit ${path}`, [
    plainWords(
      showsBoth
        ? "Add these lines, in the form your file uses:"
        : "Wrap its export in Sherlo's withStorybook, the way your file loads modules:",
    ),
    "",
    ...(showsBoth ? [choiceName("a) With require")] : []),
    ...(moduleStyle !== "import"
      ? [
          `   ${renderCode("const withStorybook = require('@sherlo/react-native-storybook/withStorybook');")}`,
          `   ${renderCode(wrappedLine("module.exports = withStorybook(config);"))}`,
        ]
      : []),
    ...(showsBoth ? ["", choiceName("b) With import")] : []),
    ...(moduleStyle !== "require"
      ? [
          `   ${renderCode("import withStorybook from '@sherlo/react-native-storybook/withStorybook';")}`,
          `   ${renderCode(wrappedLine("export default withStorybook(config);"))}`,
        ]
      : []),
    ...(hasStorybooksWithStorybook
      ? ["", plainWords("It loads Storybook's own withStorybook: swap it for Sherlo's.")]
      : []),
    ...rerunLines(),
  ]);
}

/**
 * The Metro config gives withStorybook a configPath setup cannot follow (built from a variable), so
 * setup cannot tell where the app's Storybook folder is. Guessing a default could read the wrong
 * folder's stories, so the code is named and the one edit asked for.
 */
export function renderStorybookConfigPathUnread({
  metroConfig,
  configPath,
}: {
  /** The Metro config, from the app's folder. */
  metroConfig: string;
  /** The configPath's code as the config writes it. */
  configPath: string;
}): InitRefusal {
  return makeRefusal(`Setup can't tell which folder configPath names in ${metroConfig}`, [
    `  ${renderCode(`configPath: ${configPath}`)}`,
    "",
    plainWords("Write it as your Storybook folder's path from the app's folder:"),
    `  ${renderCode("configPath: './<your Storybook folder>'")}`,
    ...rerunLines(),
  ]);
}

/**
 * The app has Storybook among its packages, but not the folder Storybook runs from: the one its
 * Metro config names, or with none named, either of Storybook's defaults. Setup stops before any
 * change, as every later step and next step reads that folder.
 *
 * Each fix follows what git answered, never a guess:
 *
 *     in-last-commit  - deleted and not committed: the command that restores it from the last commit
 *     deleted         - a commit deleted it: the command that restores it from the commit before
 *     never           - git never held it: the folder to create, or where to point configPath
 *     unknown         - git could not answer: the same fix, with no word about git
 *
 * No folder is searched for in its place: one found by name could be another Storybook's.
 */
export function renderStorybookFolderMissing({
  named,
  folder,
  history,
  metroConfig,
  storiesFolder,
}: {
  /**
   * The folder the Metro config's configPath names, or null when it names none and neither default
   * exists: a default folder is only ever chosen when it is there.
   */
  named: string | null;
  /** The folder git's answer is about: the named one, or the default git held. */
  folder: string;
  /** What git knows of that folder. */
  history: FolderHistory;
  /** The Metro config, or null when the app has none yet. */
  metroConfig: FolderMissingMetroConfig | null;
  /**
   * The folder the main file to create loads stories from (../commands/init/steps/folderForStories),
   * one the app has, from the app's folder: `src`, or `.` for the app's folder itself.
   */
  storiesFolder: string;
}): InitRefusal {
  const message = named
    ? `Storybook is installed, but its folder ${named} is missing`
    : "Storybook is installed, but its folder is missing (.rnstorybook or .storybook)";
  if (history.held === "in-last-commit") {
    return makeRefusal(message, [
      plainWords(`Your last commit still has ${folder}. Restore it from there:`),
      commandLine(`git checkout HEAD -- ${folder}`),
      ...rerunLines(),
    ]);
  }
  if (history.held === "deleted") {
    return makeRefusal(message, [
      plainWords(`Commit ${history.commit} deleted ${folder}. Restore it from the commit before:`),
      commandLine(`git checkout ${history.commit}^ -- ${folder}`),
      ...rerunLines(),
    ]);
  }

  return makeRefusal(message, [
    ...(history.held === "never"
      ? [
          plainWords(
            `Git never held ${named ?? ".rnstorybook or .storybook"}, so there is nothing to restore.`,
          ),
        ]
      : []),
    // BOTH FILES WHOLE, so creating the folder needs nothing looked up: the main file loads the
    // stories in a folder the app has, the index file starts Storybook.
    ...storybookFolderFiles({ storybookFolder: named ?? ".rnstorybook", storiesFolder }),
    ...pointConfigPath(metroConfig),
    ...rerunLines(),
  ]);
}

/** A Storybook folder to create, its main file and index file written whole. */
function storybookFolderFiles({
  storybookFolder,
  storiesFolder,
}: {
  storybookFolder: string;
  storiesFolder: string;
}): string[] {
  const indented = (line: string): string => (line === "" ? "" : `    ${line}`);
  return [
    plainWords(`Create ${storybookFolder} with two files:`),
    plainWords(`  ${storybookFolder}/main.ts:`),
    ...renderStorybookMainFile({ storybookFolder, storiesFolder }).map(indented),
    // A BLANK LINE AFTER EACH FILE, so where one ends and the next part starts is seen at once.
    "",
    plainWords(`  ${storybookFolder}/index.ts:`),
    ...renderStorybookIndexFile().map(indented),
    "",
  ];
}

/**
 * THE PERSON'S OWN withStorybook CALL, with a configPath in it: the config it wraps and its other
 * options as the file writes them, so the line is theirs to paste. A call setup could not read on
 * one line offers no line at all, never a guessed one. With no Metro config there is nothing to
 * point: setup writes one, and it runs Storybook from the default folder.
 */
function pointConfigPath(metroConfig: FolderMissingMetroConfig | null): string[] {
  if (!metroConfig) {
    return [
      plainWords(
        "There is no Metro config to change: setup writes metro.config.js, which runs Storybook from .rnstorybook.",
      ),
    ];
  }
  const call = metroConfig.withStorybookCall;
  if (!call) return [];
  const options = [...call.otherOptions, "configPath: './<your Storybook folder>'"].join(", ");
  return [
    plainWords(`Or point configPath in ${metroConfig.file} at your Storybook folder:`),
    `  ${renderCode(`withStorybook(${call.config}, { ${options} })`)}`,
  ];
}

/** The Metro config of an app whose Storybook folder is missing, and its withStorybook call. */
export type FolderMissingMetroConfig = {
  /** From the app's folder. */
  file: string;
  withStorybookCall: WithStorybookCall | null;
};
