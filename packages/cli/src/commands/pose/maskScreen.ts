/**
 * ONE MASKER, THE TOOL'S OWN.
 *
 * A screen carries values no plan can state and no fixture should pin: a temporary folder, a
 * token, a build's address, a size in megabytes, a duration, the time since a build, a commit id,
 * a fingerprint, the progress lines a wait prints while it waits, and the versions of Expo, React
 * Native, Storybook and Sherlo the app happens to stand on (a new release must not change a
 * reviewed screen; the oldest supported versions and a refusal's version stay, as they are the point
 * of their screens, and unit tests hold the real values). Every one of them is folded
 * here to a placeholder BY CLASS - recognised by its shape, never by a literal somebody typed -
 * so the same fold lands on a posed screen and on a live screen alike.
 *
 * THAT IS WHY THIS IS A MODULE AND NOT A BRANCH OF `pose.ts`. The test repository folds a REAL
 * run's screen with `sherlo mask` (below) and compares it against a posed screen folded by
 * `applyMasks`. Two copies of this rule would drift apart on the first class anybody added, and
 * the drift would show up as a storyline that is red for nobody's change.
 *
 * WHAT IS NEVER FOLDED: a value the scenario itself declares - a story count, the deadline a
 * `--wait` was given, a screen's name, a branch name outside a run namespace, an exit code. Masks
 * cover true randomness and time, and nothing else; a fold that reached a declared value would
 * hide the very thing the pose was written to show.
 *
 * ONE FUNCTION PER CLASS, in the order {@link maskScreen} folds them, each named for what it
 * folds. A single function holding every pattern would be unreadable within a month.
 */
/*
 * A SCREEN IS FULL OF ANSI ESCAPES and nearly every pattern below has to say where one ends,
 * so `no-control-regex` fires on this module the way it fires on nothing else. Disabled once
 * here rather than nine times line by line.
 */
/* eslint-disable no-control-regex */
import fs from 'fs';
import { version as cliVersion } from '../../../package.json';
import { GITHUB_SESSION_PREFIX } from '../../constants';
import exitAfterOutput from '../../helpers/exitAfterOutput';
import { foldAndroidBuild, foldIosBuild } from './foldNativeBuilds';
import { foldAppBundleStep } from './foldAppBundleStep';
import { COLOR_ESCAPE, ESCAPE, ESCAPE_AWARE_BOUNDARY, visible } from './maskPatterns';

/**
 * The two paths only the machine that ran the command knows.
 *
 * Both are optional because a live run may name neither: `sherlo mask` folds whatever it was told
 * about and invents nothing. An empty string is not a path and is ignored - folding one would
 * splice a placeholder between every character of the screen.
 */
export type MaskContext = {
  /** The project folder the run read - a temporary directory on the pose road. */
  projectRoot?: string;
  /** The config file path the run resolved, which sits INSIDE the project root. */
  configPath?: string;
  /**
   * The CLI version the run was: a pose's `workstation.cli` when it states one. Left out: this CLI's
   * own version, from package.json.
   */
  sherloVersion?: string;
  /**
   * The addresses the run was signed in as: the login saved on the machine before it, and one the
   * run saved itself. A fresh sign-up has a new address on every real run, so each is folded to
   * `<RECIPIENT>`. Only these: an address a scenario typed on purpose, or the help footer's contact
   * address, stays.
   */
  signedInAddresses?: string[];
  /**
   * Keep the real versions on the `Installed Storybook` and `Installed Sherlo` lines. Only a plan's
   * comparison pose asks for it, through {@link REAL_VERSIONS_SWITCH} in its env, so the operator
   * compares versions of a line with real numbers in them (init-for-agents Q77); every other picture
   * folds them.
   */
  keepsInstalledVersions?: boolean;
};

/** The pose env switch that keeps the real versions on the two Installed lines. */
export const REAL_VERSIONS_SWITCH = 'SHERLO_PLAN_REAL_VERSIONS';

const INSTALLED_LINE = /Installed (?:Storybook|Sherlo)\b/;

/** Apply a fold to every line but the two Installed lines. */
function foldOtherThanInstalledLines(screen: string, fold: (text: string) => string): string {
  return screen
    .split('\n')
    .map((line) => (INSTALLED_LINE.test(line) ? line : fold(line)))
    .join('\n');
}

/**
 * Fold every volatile class out of one screen.
 *
 * Pure: text in, text out. The order below is load-bearing in three places - the machine paths go
 * first because every other class may sit inside one, a native build's PATH is folded before its bare NAME, the spinner is stripped
 * before the wait's progress region is collapsed (a header inside a spinner's span is gone, and
 * must not leave a placeholder behind), and that region is collapsed before the closers under it
 * are folded.
 */
export function maskScreen(screen: string, context: MaskContext): string {
  let folded = foldMachinePaths(screen, context);

  folded = foldSignedInAddresses(folded, context);
  folded = foldSetupLogFile(folded);
  folded = foldTeamInSetupProject(folded);
  folded = foldTokens(folded);
  folded = foldBuildUrl(folded);
  folded = foldAppBundleStep(folded);
  folded = foldLoginLink(folded);
  folded = foldProjectIndex(folded);
  folded = foldTeamId(folded);
  folded = foldMintedProjectToken(folded);
  folded = foldByteSize(folded);
  folded = foldTimeAgo(folded);
  folded = foldBuildDuration(folded);
  folded = foldBaseFingerprint(folded);
  folded = stripTerminalArtifacts(folded);
  folded = foldWaitProgress(folded);
  folded = foldTimeoutMinutes(folded);
  folded = foldAuthFailureStatus(folded);
  folded = foldRunError(folded);
  folded = foldSourceLocation(folded);
  folded = foldCommitSha(folded);
  folded = foldRunNamespace(folded);
  folded = foldAndroidBuild(folded);
  folded = foldIosBuild(folded);
  folded = foldCaptureSettleTime(folded);
  folded = foldCaptureScreenfuls(folded);
  folded = foldCaptureMeasuredSize(folded);
  folded = foldCheckedAppVersions(folded);
  const foldInstalledVersions = (text: string) =>
    foldInstalledSdkVersion(foldInstalledStorybookVersion(text), {
      sherloVersion: context.sherloVersion ?? cliVersion,
      // A pose that states its CLI version (a release day, a too-old SDK) shows the range it asks for.
      foldsRange: context.sherloVersion === undefined,
    });
  folded = context.keepsInstalledVersions
    ? foldOtherThanInstalledLines(folded, foldInstalledVersions)
    : foldInstalledVersions(folded);
  folded = foldFeedbackMachineFacts(folded);
  folded = stripTurboSnapDiagnostic(folded);

  return folded;
}

/**
 * `sherlo mask` - read a screen on stdin, print it folded on stdout, exit 0.
 *
 * THE CONTRACT THE TEST REPOSITORY CONSUMES, and deliberately the smallest one that can carry a
 * live run's screen: stdin in, folded text out, the two paths that run knew as flags. It prints
 * byte for byte what {@link applyMasks} would have produced for the same screen, because both go
 * through {@link maskScreen} and nothing else in this tool folds anything.
 */
export async function mask(context: MaskContext): Promise<void> {
  process.stdout.write(maskScreen(readStdin(), context));
  await exitAfterOutput(0);
}

export default mask;

/**
 * The placeholders the tool already folds to, so a pose may not name them in its own `masks`.
 *
 * A pose that hand-types one of these is describing the masker rather than its scenario: the
 * class is folded by shape whether the pose asks or not, so the entry buys nothing and rots the
 * day the class moves. The catalogue law refuses it (./__tests__/masking.test.ts).
 */
export const CLASSES_THE_TOOL_FOLDS = [
  '<PROJECT_ROOT>',
  '<SHERLO_CONFIG_PATH>',
  '<LOG_FILE>',
  '<MASKED>',
  '<APP_HOST>',
  '<TEAM>',
  '<PROJECT>',
  '<BUILD>',
  '<LOGIN_LINK>',
  '<SIZE>',
  '<TIME_AGO>',
  '<DURATION>',
  '<FINGERPRINT>',
  '<N>',
  '<STATUS>',
  '<RUN_ERROR>',
  '<SOURCE_LOCATION>',
  '<SHA>',
  '<SHERLO_ANDROID_BUILD_PATH>',
  '<SHERLO_ANDROID_BUILD_FILE_NAME>',
  '<SHERLO_IOS_BUILD_PATH>',
  '<SHERLO_IOS_BUILD_FILE_NAME>',
  '<SETTLED>',
  '<PARTS>',
  '<EXPO_VERSION>',
  '<REACT_NATIVE_VERSION>',
  '<STORYBOOK_VERSION>',
  '<SHERLO_VERSION>',
  '<RECIPIENT>',
  '<SYSTEM>',
  '<APP_BUNDLE_STEP>',
];

/* ========================================================================== */
/* THE CLASSES, in the order maskScreen folds them.                           */
/* ========================================================================== */

/**
 * The two paths only this machine knows: the config file, then the project folder.
 *
 * THE CONFIG PATH GOES FIRST because it sits inside the project root, and folding the root first
 * would leave half a path behind.
 */
function foldMachinePaths(screen: string, { projectRoot, configPath }: MaskContext): string {
  let folded = configPath ? screen.split(configPath).join('<SHERLO_CONFIG_PATH>') : screen;
  if (projectRoot) folded = folded.split(projectRoot).join('<PROJECT_ROOT>');

  return folded;
}

/**
 * The addresses the run was signed in as ({@link MaskContext.signedInAddresses}), each to
 * `<RECIPIENT>`. Folded by the literal the run knows, as the machine paths are: an address has no
 * shape that tells the run's own from one a scenario typed on purpose.
 */
function foldSignedInAddresses(screen: string, { signedInAddresses = [] }: MaskContext): string {
  return signedInAddresses
    .filter((address) => address !== '')
    .reduce((folded, address) => folded.split(address).join('<RECIPIENT>'), screen);
}

/**
 * Setup's log of a failed install: it lives in a folder the run made under this machine's temp
 * folder, with a random suffix (../../seams/workstation), so both move between runs.
 */
function foldSetupLogFile(screen: string): string {
  return screen.replace(/[^\s'"`\u001b]*sherlo-init-[A-Za-z0-9]+[\\/]install\.log/g, '<LOG_FILE>');
}

/**
 * A token, wherever it appears.
 *
 * A credential reaches a screen through more doors than anybody remembers: the command line a
 * beat echoes, a config file printed back, an HTTP header a diagnostic dumped, and a bare token
 * in a sentence. Each door is matched on ITS OWN SHAPE rather than on a literal, so a token
 * nobody anticipated is folded the first time it is printed.
 *
 * EVERY PATTERN STOPS AT THE END OF ITS OWN LINE, spaces and tabs only: a `token:` with nothing
 * after it must fold nothing rather than reach down and eat the line below.
 *
 * A PROJECT TOKEN IS 40 CHARACTERS PLUS ITS PROJECT INDEX - 32 of api token, 8 of team id, then
 * the index in digits (../../helpers/getTokenParts). The length bound at the end is what keeps a
 * 64-character fingerprint out: a longer run of letters and digits has no word boundary where
 * this pattern needs one.
 *
 * `id-token: write` is the GitHub Actions permission a refusal tells the reader to add, not a
 * token, so the `(?<!id-)` lookbehind leaves it alone.
 */
function foldTokens(screen: string): string {
  return screen
    .replace(/(--(?:personal-)?token[ =])[^\s"'`\u001b]+/g, '$1<MASKED>')
    .replace(/((?<!id-)"?[A-Za-z]*[tT]oken"?:[ \t]*"?)(?!<)[^\s",'\u001b]+/g, '$1<MASKED>')
    .replace(/(Authorization:[ \t]*(?:Basic|Bearer)[ \t]+)[^\s"'\u001b]+/g, '$1<MASKED>')
    .replace(new RegExp(`${ESCAPE_AWARE_BOUNDARY.before}sht_[A-Za-z0-9]+`, 'g'), '<MASKED>')
    .replace(
      new RegExp(`${ESCAPE_AWARE_BOUNDARY.before}${GITHUB_SESSION_PREFIX}[A-Za-z0-9._-]+`, 'g'),
      '<MASKED>'
    )
    .replace(
      new RegExp(
        `${ESCAPE_AWARE_BOUNDARY.before}[A-Za-z0-9]{40}\\d{1,6}${ESCAPE_AWARE_BOUNDARY.after}`,
        'g'
      ),
      '<MASKED>'
    );
}

/**
 * A build's or project page's address: the host it lives on and the ids that name it.
 *
 * ALL MOVE BETWEEN MACHINES - a test environment is not app.sherlo.io, and the team, project
 * and build a live run made are whatever the server handed out. So the whole address folds to one
 * canonical address, which keeps the line readable as the link it is. A token that ever reaches
 * the `t=` slot is already `<MASKED>` by now, and folds on into `<TEAM>` with everything else.
 */
function foldBuildUrl(screen: string): string {
  return screen.replace(
    /https?:\/\/[^/\s\u001b]+\/(build|project)\?t=[^&\s\u001b]*&p=[^&\s\u001b]*(&b=[^&\s\u001b]*)?/g,
    (_link, page, build) =>
      `https://<APP_HOST>/${page}?t=<TEAM>&p=<PROJECT>${build ? '&b=<BUILD>' : ''}`
  );
}

/**
 * The link `sherlo login` prints for the person to click Authorize on: `<host>/cli-login/<id>`.
 *
 * THE WHOLE LINK FOLDS, host and all: the stage's web app is not app.sherlo.io on a test stage,
 * and the login id is whatever the service handed out, so neither is the scenario's to state.
 */
function foldLoginLink(screen: string): string {
  return screen.replace(/https?:\/\/[^/\s\u001b]+\/cli-login\/[^/\s\u001b]+/g, '<LOGIN_LINK>');
}

/** `projectIndex=1` - the index the server gave a project, printed for a script to read. */
function foldProjectIndex(screen: string): string {
  return screen.replace(
    new RegExp(`${ESCAPE_AWARE_BOUNDARY.before}projectIndex=\\d+`, 'g'),
    'projectIndex=<PROJECT>'
  );
}

/** `teamId=tm000001` - the id the server gave a team. */
function foldTeamId(screen: string): string {
  return screen.replace(
    new RegExp(`${ESCAPE_AWARE_BOUNDARY.before}teamId=[^\\s,)${ESCAPE}]+`, 'g'),
    'teamId=<TEAM>'
  );
}

/**
 * The team in the project `sherlo init` names, as `<teamId>/<index>` in bold.
 *
 * TWO LINES NAME IT, AND ONLY THOSE TWO ARE FOLDED: "Using the project from your token:" and
 * "Added project ... to". The team id is whatever the server handed out, so a run on a team it
 * just made can never match a posed screen; the index stays, because it is the scenario's own
 * word. Matched by the line's prefix and never by the bare `word/number` shape, so no other
 * `abc/1` on a screen is touched, and the bold codes around the value are kept as they are.
 */
function foldTeamInSetupProject(screen: string): string {
  const linePrefix = `(Using the project from your token: |Added project )((?:${COLOR_ESCAPE})*)`;

  return screen.replace(new RegExp(`${linePrefix}[A-Za-z0-9_-]+(?=/\\d)`, 'g'), '$1$2<TEAM>');
}

/**
 * The project token `sherlo project create` prints once, on the line under its own warning.
 *
 * FOLDED BY POSITION, not by shape, and that is the point: the whole reason this line exists is
 * that the value on it is never shown again, so it must be folded even when the server handed
 * back something that looks nothing like a token.
 */
function foldMintedProjectToken(screen: string): string {
  const lines = screen.split('\n');
  const warning = lines.findIndex((line) => visible(line).includes('shown once'));
  if (warning === -1) return screen;

  for (let line = warning + 1; line < lines.length; line += 1) {
    if (visible(lines[line]).trim() === '') continue;

    lines[line] = lines[line].replace(/[^\s\u001b]+/, '<MASKED>');
    break;
  }

  return lines.join('\n');
}

/**
 * A size in bytes, however the printer chose to scale it.
 *
 * THE UNIT FOLDS WITH THE NUMBER: the same binary reads `48.12 MB` here and `0.05 GB` on a
 * printer that scaled it differently, so a placeholder that kept the unit would still differ
 * between two runs of the same thing.
 */
function foldByteSize(screen: string): string {
  return screen.replace(
    new RegExp(
      `${ESCAPE_AWARE_BOUNDARY.before}\\d+(?:\\.\\d+)?\\s(?:KB|MB|GB)${ESCAPE_AWARE_BOUNDARY.after}`,
      'g'
    ),
    '<SIZE> MB'
  );
}

/** How long ago something happened - `7 minutes ago`, and the `└─ created:` line's own time. */
function foldTimeAgo(screen: string): string {
  return screen
    .replace(
      new RegExp(
        `${ESCAPE_AWARE_BOUNDARY.before}\\d+\\s(?:second|minute|hour|day|week|month|year)s?\\sago${ESCAPE_AWARE_BOUNDARY.after}`,
        'g'
      ),
      '<TIME_AGO>'
    )
    .replace(/(└─ created:)[^\n\u001b]*/g, '$1 <TIME_AGO>');
}

/**
 * How long an app build or a waited test took - a platform's row's `Built in 1m 28s` and
 * `Build failed after 42s`, `sherlo build`'s `Built the Android app      in 1m 28s`, and the
 * `Finished in 3m 5s` under a test's row. Only after those words, so a duration a scenario declares
 * elsewhere (a wait's timeout) is never folded. `sherlo build`'s `in` may follow the dim that opens
 * its step's detail.
 */
function foldBuildDuration(screen: string): string {
  return screen.replace(
    /\b(Built the (?:Android|iOS) app +(?:\u001b\[2m)?in|Built in|Finished in|failed after) (?:\d+m )?\d+s\b/g,
    '$1 <DURATION>'
  );
}

/** `base-fingerprint=<64 hex>` - a digest over the project's native inputs. */
function foldBaseFingerprint(screen: string): string {
  return screen.replace(
    new RegExp(
      `${ESCAPE_AWARE_BOUNDARY.before}base-fingerprint=[0-9a-f]{64}${ESCAPE_AWARE_BOUNDARY.after}`,
      'g'
    ),
    'base-fingerprint=<FINGERPRINT>'
  );
}

/**
 * Everything a `--wait` printed between its header and its closer, as one line.
 *
 * HOW MANY PROGRESS LINES A RUN PRINTS IS THE SERVER'S BUSINESS, not the scenario's: a build that
 * queued, then ran, then finished prints three, the same build on a quieter day prints one, and a
 * pose of that road prints exactly one. A test that finished before the first status check prints
 * none at all. So the whole region collapses to a single line, an empty region included, and the
 * count stops being evidence about anything.
 *
 * THE REGION IS THE INDENTED LINES UNDER THE HEADER: every progress line starts with three spaces
 * (../../render/verdictCloser), and what ends the wait - `✔ Finished Test 7` at the margin, the
 * `✔ Finished in` under a test's row in the rows' mark column, a `!` line, a blank line - does not
 * start with three spaces and a word. A closer is therefore never swallowed, and the deadline in the
 * header above is left exactly as the pose declared it. Only a log has the region: in a terminal
 * the wait is a spinner and prints no progress line.
 */
function foldWaitProgress(screen: string): string {
  const lines = screen.split('\n');
  // A line given no test number says `the test`: both are the same line.
  const header = lines.findIndex((line) =>
    /Waiting for (?:the test|Test \d+) to finish/.test(visible(line))
  );
  if (header === -1) return screen;

  let afterRegion = header + 1;
  while (afterRegion < lines.length && /^ {3}\S/.test(visible(lines[afterRegion]))) {
    afterRegion += 1;
  }

  return [
    ...lines.slice(0, header + 1),
    '   <build progress masked>',
    ...lines.slice(afterRegion),
  ].join('\n');
}

/**
 * The deadline the timed-out closer reports.
 *
 * NOT THE ONE IN THE HEADER ABOVE IT. The header prints the deadline the run was GIVEN, which is
 * a value the scenario declares and a reader checks; this line is reached only by a run whose
 * clock actually passed it, and a live run's clock is its own.
 */
function foldTimeoutMinutes(screen: string): string {
  return screen.replace(/(! Stopped waiting after )\d+( minutes?\.)/g, '$1<N>$2');
}

/** The HTTP status behind a credential the server refused mid-poll (`✖ ...`). */
function foldAuthFailureStatus(screen: string): string {
  return screen.replace(/(✖[^\n]*?)\b\d{3}\b/g, '$1<STATUS>');
}

/**
 * The `runError` the infrastructure closer prints under its headline.
 *
 * Anchored to the headline above it, so the `TypeError:` a story threw while rendering - which is
 * the whole point of the screen that shows it - is never mistaken for this one.
 */
function foldRunError(screen: string): string {
  return screen.replace(/(The test ended as[^\n]*\n[^\n]*?Error: )[^\n\u001b]*/g, '$1<RUN_ERROR>');
}

/**
 * Where in the CLI's own code an unexpected error was raised - `(in cli/dist/index.js:96393:27)`.
 * It moves with every build, and the screen's point is the line above it.
 */
function foldSourceLocation(screen: string): string {
  return screen.replace(/\(in [^\s()]+:\d+:\d+\)/g, '(in <SOURCE_LOCATION>)');
}

/** A commit id: forty hex characters and no more - a longer run is a digest, not a commit. */
function foldCommitSha(screen: string): string {
  return screen.replace(
    new RegExp(`${ESCAPE_AWARE_BOUNDARY.before}[0-9a-f]{40}${ESCAPE_AWARE_BOUNDARY.after}`, 'g'),
    '<SHA>'
  );
}

/**
 * The run namespace a test repository puts in the branches it creates - `e2e/1758700000000-ab12/`.
 *
 * ONLY THE NAMESPACE, and only when it is stamped from a clock. The rest of the branch name is
 * the scenario's own word (`e2e/<run>/dev`), and a branch like `feature/checkout` is a value a
 * pose declares and this must never touch.
 */
function foldRunNamespace(screen: string): string {
  return screen.replace(
    new RegExp(`${ESCAPE_AWARE_BOUNDARY.before}e2e\\/\\d{6,}(?:-[A-Za-z0-9]+)?\\/`, 'g'),
    'e2e/<run>/'
  );
}

/** How long a story took to stop changing - the device's answer, never the scenario's. */
function foldCaptureSettleTime(screen: string): string {
  return screen.replace(/(settled in )\d+(?:\.\d+)?s\b/g, '$1<SETTLED>');
}

/** How many screenfuls a story needed - what it scrolled past, measured on the device. */
function foldCaptureScreenfuls(screen: string): string {
  return screen.replace(/(captured in )\d+( screenfuls)/g, '$1<PARTS>$2');
}

/**
 * A view's measured size, as the inspector draws it after the opening tag: `(360 x 800)`.
 *
 * MEASURED, NOT DECLARED: the same story lays out to different points on different devices and
 * different font scales, so a size that reached a transcript would make the transcript a fact
 * about the machine that recorded it rather than about the story.
 */
function foldCaptureMeasuredSize(screen: string): string {
  return screen.replace(/\(\d+(?:\.\d+)? x \d+(?:\.\d+)?\)/g, '(<SIZE>)');
}

/**
 * The versions of the app's stack on the line `sherlo init` checks the app on, e.g. `Expo 58, React
 * Native 0.88, Storybook 10.6`. A new Expo, React Native or Storybook release changes them, and the
 * screen says the same thing either way, so each is folded to its own placeholder. Only that line:
 * a refusal's version ("Storybook 8.6.4 is too old") and the oldest supported one are the point of
 * their screens, and stay.
 */
function foldCheckedAppVersions(screen: string): string {
  return screen.replace(/^(.*Checked the app.*)$/gm, (line) =>
    line
      .replace(/Expo \d+(?:\.\d+)*/g, 'Expo <EXPO_VERSION>')
      .replace(/React Native \d+(?:\.\d+)*/g, 'React Native <REACT_NATIVE_VERSION>')
      .replace(/Storybook \d+(?:\.\d+)*/g, 'Storybook <STORYBOOK_VERSION>')
  );
}

/**
 * The Storybook version `sherlo init` installs: after its package name, and on its `Installed
 * Storybook` line, whichever way that line names it (init-for-agents Q77).
 */
function foldInstalledStorybookVersion(screen: string): string {
  return screen
    .replace(/(@storybook\/react-native) \d[^\s\u001b]*/g, '$1 <STORYBOOK_VERSION>')
    .replace(/^(.*Installed Storybook.*)$/gm, (line) =>
      // No `\b`: a coloured screen writes the version straight after `m` (`ESC[2m10.7.2`).
      line.replace(/(?<![\d.])\d+\.\d+\.\d+[^\s\u001b,]*/g, '<STORYBOOK_VERSION>')
    );
}

/**
 * The SDK at the run's own CLI version, or from a local tarball or folder, written after an `@` in a
 * command or after a space on the `Installed Sherlo` line: both move with every release. So does the
 * range on this CLI's major that setup asks for (`^3`), folded to the same mark, so a picture reads
 * alike whether the CLI asks for a range or, as a prerelease, its exact version. Any other version
 * (the older one a manager installs on the day this CLI's comes out) is what the picture shows, and
 * stays. A pose that states its CLI version is folded against that, and keeps its range, so its
 * picture holds when this CLI's own version moves.
 */
function foldInstalledSdkVersion(
  screen: string,
  { sherloVersion, foldsRange }: { sherloVersion: string; foldsRange: boolean }
): string {
  const majorRange = `^${sherloVersion.split('.')[0]}`;
  const fold = (whole: string, name: string, separator: string, spec: string, dot: string) =>
    spec === sherloVersion ||
    (foldsRange && spec === majorRange) ||
    /^(?:file:|portal:|\/)/.test(spec)
      ? `${name}${separator}<SHERLO_VERSION>${dot}`
      : whole;
  // Yarn 4 writes the package as a descriptor ending in a colon: `@sherlo/...@npm:^3: No candidates`.
  const folded = screen.replace(
    /(@sherlo\/react-native-storybook)([@ ](?:npm:)?)((?:file:|portal:)?[^\s"'`\u001b:]+?)([.:]?)(?=[\s"'`\u001b]|$)/g,
    fold
  );
  // Bun and Yarn 1 quote the range apart from the package, on the line that names it:
  // `No version matching "^3" found for specifier "@sherlo/react-native-storybook"` (Bun),
  // `Couldn't find any versions for "@sherlo/react-native-storybook" that matches "^3"` (Yarn 1).
  const quotedFolded = folded.replace(/^.*"@sherlo\/react-native-storybook".*$/gm, (line) =>
    line.replace(/"([^"\s]+)"/g, (whole, spec: string) =>
      spec === sherloVersion || (foldsRange && spec === majorRange) ? '"<SHERLO_VERSION>"' : whole
    )
  );
  // The `Installed Sherlo` line may name the version with no package before it (init-for-agents Q77:
  // `3.0.0`, `v3.0.0`, `version 3.0.0`, `3.0.0, 1 package`); a `v` before it stays.
  return quotedFolded.replace(/^(.*Installed Sherlo.*)$/gm, (line) =>
    line.replace(
      /(?<=\s|\u001b\[[0-9;]*m)(v?)([^\s,\u001b]+)(?=[\s,\u001b]|$)/g,
      (whole, prefix: string, spec: string) =>
        spec === sherloVersion || /^(?:file:|portal:|\/)/.test(spec)
          ? `${prefix}<SHERLO_VERSION>`
          : whole
    )
  );
}

/**
 * The facts `sherlo feedback --dry-run` reads off the machine and the app, each on its own `Name:
 * value` line: the operating system, the CLI's own version, and each version of the app's stack
 * that is known ("not known" is a declared answer, and stays).
 */
function foldFeedbackMachineFacts(screen: string): string {
  return screen
    .replace(/^( *Sherlo CLI: ).*$/gm, '$1<SHERLO_VERSION>')
    .replace(/^( *Sherlo SDK: )\d.*$/gm, '$1<SHERLO_VERSION>')
    .replace(/^( *Expo: )\d.*$/gm, '$1<EXPO_VERSION>')
    .replace(/^( *React Native: )\d.*$/gm, '$1<REACT_NATIVE_VERSION>')
    .replace(/^( *Storybook: )\d.*$/gm, '$1<STORYBOOK_VERSION>')
    .replace(/^( *Operating system: ).*$/gm, '$1<SYSTEM>');
}

/**
 * The terminal artifacts a live run leaves and a single-instant transcript never should.
 *
 * A SPINNER REDRAWS ITSELF. Between hiding the cursor and showing it again it writes one frame
 * per tick, each over the last, and which frame a reader ends up with is whichever the machine
 * happened to reach - a fast machine and a loaded one leave different bytes for the same run. The
 * whole span goes, because the line the spinner succeeds into says everything the frames said.
 * The lone show-cursor escape a process leaves on its way out goes with it.
 *
 * A SPINNER STILL DRAWING WHEN THE RUN STOPS (a pose that `stopsWhileWaiting`) has no line to
 * succeed into, so its row stays - as the terminal shows it: each redraw (`ESC[1G ESC[0K`) wipes
 * the row and writes the next frame over it, so only the text after the row's last redraw is
 * on the screen. A played run ticks the spinner and a still one does not; both leave the one row.
 */
function stripTerminalArtifacts(screen: string): string {
  return screen
    .replace(new RegExp(`${ESCAPE}\\[\\?25l[\\s\\S]*?${ESCAPE}\\[\\?25h`, 'g'), '')
    .replace(new RegExp(`${ESCAPE}\\[\\?25[lh]`, 'g'), '')
    .replace(new RegExp(`^((?:${ESCAPE}\\[1G)*)[^\\n]*${ESCAPE}\\[1G${ESCAPE}\\[0K`, 'gm'), '$1');
}

/** The bundler's TurboSnap diagnostic - a whole line, and one this tool never prints itself. */
function stripTurboSnapDiagnostic(screen: string): string {
  return screen.replace(/^\[Sherlo\] TurboSnap:.*\n?/gm, '');
}

/* ========================================================================== */

/** Read the whole of stdin, for `sherlo mask`. */
function readStdin(): string {
  return fs.readFileSync(0, 'utf8');
}
