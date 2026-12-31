import { Command, Option } from 'commander';
import { version } from '../package.json';
import {
  build,
  easBuildOnComplete,
  feedback,
  fingerprint,
  init,
  login,
  logout,
  projectCreate,
  projectList,
  teamCreate,
  teamList,
  capture,
  coverage,
  open,
  suggest,
  test,
  view,
  LOGOUT_COMMAND,
  FEEDBACK_COMMAND,
  hidePrivateOptions,
  recordLastCommand,
  captureCommandOptions,
  decideScenesBeforeCommands,
  openSceneOptions,
  SCENE_OPTION_DEFINITION,
  scenesOrWebAppsConfirmed,
  refuseBinaryPathFlags,
  refuseLoginOnlyTokenFlag,
  refuseTokenFlag,
  refuseUnknownPlatformFlag,
  review,
  answer,
  type FeedbackOptions,
} from './commands';
import {
  BUILD_CACHE_OPTION,
  BUILD_COMMAND,
  RUN_ID_OPTION,
  reporting,
  withCommandTimeout,
  exitAfterOutput,
  LOCAL_COMMAND_OPTION_DEFINITION,
  SUGGEST_DESCRIPTION,
  getEndpointUrl,
} from './helpers';
import {
  PLATFORM_OPTION,
  CONTACT_EMAIL,
  DISCORD_URL,
  ANDROID_OPTION,
  BASELINE_OPTION,
  CONFIG_OPTION,
  DEFAULT_CONFIG_FILENAME,
  DEFAULT_PROJECT_ROOT,
  DEVICES_OPTION,
  DIAGNOSTICS_OPTION,
  BUNDLE_DIR_OPTION,
  EMIT_BUNDLE_DIR_OPTION,
  EAS_BUILD_ON_COMPLETE_COMMAND,
  EXCLUDE_OPTION,
  FINGERPRINT_COMMAND,
  GIT_BRANCH_OPTION,
  INCLUDE_OPTION,
  INIT_COMMAND,
  IOS_OPTION,
  LAYER_OPTION,
  MESSAGE_OPTION,
  PROFILE_OPTION,
  PROJECT_COMMAND,
  PROJECT_CREATE_SUBCOMMAND,
  PROJECT_LIST_SUBCOMMAND,
  PROJECT_OPTION,
  PROJECT_ROOT_OPTION,
  NAME_OPTION,
  TEAM_COMMAND,
  TEAM_CREATE_SUBCOMMAND,
  TEAM_LIST_SUBCOMMAND,
  TEAM_OPTION,
  TEST_COMMAND,
  TOKEN_OPTION,
  VERBOSE_OPTION,
  VIEW_COMMAND,
  REVIEW_COMMAND,
  APPROVE_OPTION,
  COMMENT_OPTION,
  REJECT_OPTION,
  ANSWER_COMMAND,
  FILE_OPTION,
  RESOLVE_OPTION,
  BRANCH_OPTION,
  OPEN_COMMAND,
  CAPTURE_COMMAND,
  SUGGEST_COMMAND,
  ALL_OPTION,
  FACTS_OPTION,
  COVERAGE_COMMAND,
  JSON_OPTION,
  LOGS_OPTION,
  PROPS_OPTION,
  SCENE_OPTION,
  STORY_OPTION,
  PORT_OPTION,
  TIMEOUT_OPTION,
  WAIT_OPTION,
  WAIT_TIMEOUT_OPTION,
  WRITE_OPTION,
  LOGIN_COMMAND,
} from './constants';
import { CACHE_DIR_ENV_VAR, printTheLogoInATerminal, emit, savedLogins } from './seams';
import { renderStuckBlock, renderFeedbackFormat, renderHelpBlock } from './render';

// Disable all Node.js warnings
process.removeAllListeners('warning');

/**
 * Run the command the arguments name. `addMoreCommands` adds to the program what this file cannot
 * import: ./devtoolsCommands, whose `pose` command itself calls `start`.
 */
async function start(addMoreCommands: (program: Command) => void = () => {}) {
  try {
    reporting.init();

    await decideScenesBeforeCommands(process.argv);

    const program = new Command();

    program
      .name('sherlo')
      .version(version, '--version', 'Output the version number')
      .description('Sherlo CLI: Visual testing for React Native');

    addInitCommand(program);
    addLoginCommand(program);
    addLogoutCommand(program);
    addTestCommand(program);
    addBuildCommand(program);
    addViewCommand(program);
    addReviewCommand(program);
    addAnswerCommand(program);
    addEasBuildOnCompleteCommand(program);
    addFeedbackCommand(program);
    addFingerprintCommand(program);
    addProjectCommand(program);
    addTeamCommand(program);
    addOpenCommand(program);
    addCaptureCommand(program);
    addCoverageCommand(program);
    addSuggestCommand(program);
    addMoreCommands(program);

    if (process.argv.length === 2) {
      console.log('Choose a Sherlo command. Use --help for more information.');
      await exitAfterOutput(0);
    }

    await program.parseAsync(process.argv);

    await reporting.flush();
  } catch (error) {
    if (!error.skipReporting) {
      reporting.captureException(error);
    }

    await reporting.flush().finally(() => {
      console.error((error as Error).message);

      // INIT'S HELP BLOCK ENDS EVERY FAILED COMMAND, in place of the old `══════════ Need Help?` footer, so a failure reads the same everywhere.
      // `sherlo init` addresses it to its reader: an agent's shell gets the agent lines, and a
      // feedback line once a login is saved - `sherlo feedback` sends with the saved login and
      // refuses without one, so a run that failed before the login offers none.
      const helpLines = (error as { showFeedbackLine?: boolean }).showFeedbackLine
        ? renderStuckBlock({
            reader: process.stdout.isTTY ? 'person' : 'agent',
            isLoggedIn: Boolean(savedLogins().read(getEndpointUrl())),
            discordUrl: DISCORD_URL,
            contactEmail: CONTACT_EMAIL,
          })
        : renderHelpBlock();
      for (const line of helpLines) console.log(line);

      // A Node file-system error's `code` is a string (`'ENOENT'`), which `process.exit` refuses.
      return exitAfterOutput(typeof error.code === 'number' && error.code !== 0 ? error.code : 1);
    });
  }
}

export default start;

/* ========================================================================== */

const COMMAND_DESCRIPTION = {
  [INIT_COMMAND]: 'Initialize Sherlo',
  [LOGIN_COMMAND]: 'Log in to Sherlo through your browser and save the login on this computer',
  [LOGOUT_COMMAND]: 'Log out of Sherlo and delete the login saved on this computer',
  [FEEDBACK_COMMAND]: 'Send the Sherlo team a report of something broken, missing or unclear',
  [TEST_COMMAND]:
    'Run visual tests.\n' +
    '  Tests JS-only changes against the stored app build, with no build. When native code\n' +
    '  or build settings changed, builds the app first (with Gradle and Xcode, or on EAS in EAS\n' +
    '  mode).',
  [BUILD_COMMAND]:
    'Build the app into the local build cache, and push nothing.\n' +
    '  A later `npx sherlo test` takes the build from the cache instead of compiling, for as long\n' +
    "  as the app's native code and build settings are unchanged.",
  [EAS_BUILD_ON_COMPLETE_COMMAND]:
    'Hand a finished EAS build to its Sherlo test (run by EAS, from package.json, in EAS mode)',
  [VIEW_COMMAND]:
    'Look at a build without touching it: its run status, its review tally, the same\n' +
    '  status sentence the GitHub check posts, and its link. Opens nothing and uploads\n' +
    '  nothing. Without a build number it reads the newest test of the project, or of\n' +
    `  one branch with \`--${BRANCH_OPTION}\`. \`--${WAIT_OPTION}\` blocks until the build is terminal and exits under the\n` +
    `  same contract as \`test --${WAIT_OPTION}\`; without it the exit code is 0 whatever the\n` +
    '  build says.',
  [REVIEW_COMMAND]:
    'Review the screens of a finished test, as the person logged in.\n' +
    '  With no decision flag it lists the screens that wait and writes nothing.\n' +
    '  Look at every picture first, then approve or reject. A decision works only when the\n' +
    '  project allows agent reviews, and a person can undo it.',
  [ANSWER_COMMAND]:
    'Answer a comment on a test, as the person logged in, and resolve it if asked.\n' +
    '  `npx sherlo view <test> --json` gives each comment its `id`, `buildIndex` (the test\n' +
    "  to name here) and its story's `viewId`.",
  // Asked when the command is added: by then it is decided whether scenes are on.
  get [OPEN_COMMAND]() {
    const hasScenes = scenesOrWebAppsConfirmed();
    return (
      'Open the page of the captures kept on this computer, or put one ' +
      `${hasScenes ? 'story or scene' : 'story'} on screen.\n` +
      '  Nothing leaves the machine: no upload. Alone, it serves the page and keeps it up to\n' +
      (hasScenes
        ? '  date; in your own terminal it also lists your scenes, and a click runs one live.\n'
        : '  date.\n') +
      `  \`--${JSON_OPTION}\` prints the captures once as data and opens nothing.\n` +
      `  \`--${STORY_OPTION}\` puts the app you are running on that story; ` +
      `\`--${WAIT_OPTION}\` holds until\n` +
      '  the app reports it.\n' +
      (hasScenes
        ? `  \`--${SCENE_OPTION}\` starts the app fresh on that scene, on a clean device, and keeps\n` +
          "  it there until you stop the command, then puts the device back (a web app's scene\n" +
          '  opens live on the page).\n'
        : '') +
      '  Exit 0 when what was named is showing, 1 when it is not.'
    );
  },
  [CAPTURE_COMMAND]:
    'Record one story the way a Sherlo test run does, on the app you are running.\n' +
    '  Testing mode, the same stabilization, the same view tree - printed here, uploaded\n' +
    `  nowhere. \`--${JSON_OPTION}\` prints the whole record for a program to read, which\n` +
    `  includes Sherlo's log from the app; \`--${LOGS_OPTION}\` prints that log on the screen too.\n` +
    '  Exit 0 when a record came back, 1 when it did not.',
  [SUGGEST_COMMAND]: SUGGEST_DESCRIPTION,
  [COVERAGE_COMMAND]:
    'List the components no story draws, the most imported first.\n' +
    '  Reads your source files: no bundler, no phone, no login. A component only a story\n' +
    '  marked `sherlo: { exclude: true }` imports counts as not covered.\n' +
    `  \`--${PROPS_OPTION}\` also reads your story files and TypeScript types and lists the prop\n` +
    '  values no story file sets for its own component.',
  [`${PROJECT_COMMAND} ${PROJECT_CREATE_SUBCOMMAND}`]:
    `Authorized by your login (\`npx sherlo ${LOGIN_COMMAND}\`), which is a different credential\n` +
    '  from the project token CI keeps in SHERLO_TOKEN: a login names a person, a project\n' +
    '  token names a project.',
  [`${PROJECT_COMMAND} ${PROJECT_LIST_SUBCOMMAND}`]:
    "List a team's projects: index, name, build count and main branch.\n" +
    `  Authorized by your login (\`npx sherlo ${LOGIN_COMMAND}\`), same as\n` +
    `  \`npx sherlo ${PROJECT_COMMAND} ${PROJECT_CREATE_SUBCOMMAND}\`. Uploads nothing, creates nothing.`,
  [`${TEAM_COMMAND} ${TEAM_CREATE_SUBCOMMAND}`]:
    'Create a team and print its id.\n' +
    `  Authorized by your login (\`npx sherlo ${LOGIN_COMMAND}\`), same as\n` +
    `  \`npx sherlo ${PROJECT_COMMAND} ${PROJECT_CREATE_SUBCOMMAND}\`.`,
  [`${TEAM_COMMAND} ${TEAM_LIST_SUBCOMMAND}`]:
    'List every team you belong to: id, name and project count.\n' +
    `  Authorized by your login (\`npx sherlo ${LOGIN_COMMAND}\`).\n` +
    `  Takes no \`--${TEAM_OPTION}\`: it answers for every team you belong to.`,
  [FINGERPRINT_COMMAND]:
    'Print the fingerprints `test` computes for this project, one line per layer\n' +
    '  (native, dependencies, js, base). Runs entirely locally: no token, no upload.\n' +
    `  With \`--${WRITE_OPTION} <file>\`: also writes the digests and what they were computed\n` +
    '  over (package versions, file digests) to <file>.\n' +
    `  With \`--${BASELINE_OPTION} <file>\`: diffs the current project against a file written by\n` +
    `  \`--${WRITE_OPTION}\` and prints what changed per layer. Exits 1 when any layer changed.\n` +
    `  With \`--${LAYER_OPTION} <layer>\`: prints THAT layer's digest alone, for a shell that\n` +
    '  captures one value instead of parsing a report.',
};

const OPTION_DEFINITION: Record<string, [string, string]> = {
  [GIT_BRANCH_OPTION]: [
    '--git-branch <branch>',
    'Override the git branch name captured for this build (takes precedence over SHERLO_BRANCH and all CI-provider env vars)',
  ],
  [CONFIG_OPTION]: [
    `--${CONFIG_OPTION} <path>`,
    `Path to the config file (default: ${DEFAULT_CONFIG_FILENAME})`,
  ],
  [DIAGNOSTICS_OPTION]: [
    `--${DIAGNOSTICS_OPTION} <names>`,
    'Diagnostics to collect, comma-separated (e.g. androidWindowDump,stabilizationFrames)',
  ],
  [INCLUDE_OPTION]: [
    `--${INCLUDE_OPTION} <stories>`,
    'List of story names to include in the test (e.g. "My Story","Another Story")',
  ],
  [EXCLUDE_OPTION]: [
    `--${EXCLUDE_OPTION} <stories>`,
    "List of story names to leave out of the test, in place of the config's exclude",
  ],
  [DEVICES_OPTION]: [
    `--${DEVICES_OPTION} <json>`,
    "Devices to test on, as the config's devices JSON, in place of the config's " +
      `(e.g. '[{"id":"pixel.7","osVersion":"13"}]')`,
  ],
  [LAYER_OPTION]: [
    `--${LAYER_OPTION} <layer>`,
    "Print ONE layer's digest on stdout and nothing else: `native`, `dependencies`, `base`, " +
      '`js:android` or `js:ios`. THE BARE DIGEST, deliberately not the `key=value` form ' +
      `\`npx sherlo ${TEST_COMMAND}\` prints for the same numbers: that form serves a reader parsing many ` +
      'keys out of one run, this one serves a shell capturing a single value ' +
      '(`FP=$(npx sherlo fingerprint --layer base)`). A layer that cannot be computed exits ' +
      'non-zero and says why, so silence can never be read as "nothing changed". Cannot be ' +
      `combined with \`--${WRITE_OPTION}\`, \`--${BASELINE_OPTION}\` or \`--${VERBOSE_OPTION}\`, ` +
      'which write to the same stdout.',
  ],
  [BASELINE_OPTION]: [
    `--${BASELINE_OPTION} <file>`,
    `Diff the current fingerprints against a file written by \`--${WRITE_OPTION}\`. ` +
      'Prints, per layer, unchanged or changed followed by the changed packages and files. ' +
      'Exits 1 when any layer changed, 0 otherwise.',
  ],
  [BUNDLE_DIR_OPTION]: [
    '--bundle-dir <path>',
    'Use a prebuilt bundle from <path> instead of running the bundler. The directory ' +
      'must hold, for each tested platform, the bundle, its assets, its module manifest ' +
      'and the sidecar recording what it was built from - produce one with ' +
      '`--emit-bundle-dir`. Every field of that sidecar is checked against this project ' +
      'first, and a mismatch is refused rather than bundled around. The checks read the ' +
      'checkout and the lockfile only: the accepting machine needs no `node_modules`.',
  ],
  [EMIT_BUNDLE_DIR_OPTION]: [
    '--emit-bundle-dir <path>',
    'Bundle as usual, write the result to <path> in the layout `--bundle-dir` accepts, ' +
      'then exit. Uploads nothing, creates no build, makes no network call. Use it to ' +
      'build the bundle once (in CI, in a monorepo pipeline) and hand it to every run ' +
      'that follows.',
  ],
  [MESSAGE_OPTION]: [`--${MESSAGE_OPTION} <message>`, 'Custom message to label the test'],
  [PROFILE_OPTION]: [
    `--${PROFILE_OPTION} <profile>`,
    'EAS Build profile the finished build was made with',
  ],
  [PROJECT_ROOT_OPTION]: [
    `--${PROJECT_ROOT_OPTION} <path>`,
    `Path to the root directory of your project (default: ${DEFAULT_PROJECT_ROOT})`,
  ],
  [TOKEN_OPTION]: [`--${TOKEN_OPTION} <token>`, 'Authentication token for the project'],
  [NAME_OPTION]: [
    `--${NAME_OPTION} <name>`,
    'The name of the project to create, as the web app will show it. Quote a name with spaces.',
  ],
  [TEAM_OPTION]: [
    `--${TEAM_OPTION} <teamId>`,
    "The team to create the project in - the `t=` value in the web app's URL. Required: " +
      'your login names a person, so there is no team to infer.',
  ],
  [PROJECT_OPTION]: [
    `--${PROJECT_OPTION} <teamId>/<projectIndex>`,
    'The project this app belongs to: the team id, a slash and the project number (e.g. k3j9x2ab/4)',
  ],
  [VERBOSE_OPTION]: [
    `--${VERBOSE_OPTION}`,
    'List every native source, package and file under its layer, with its digest',
  ],
  [STORY_OPTION]: [
    `--${STORY_OPTION} <id>`,
    'The story to put on screen, by the id Storybook gives it (e.g. foundation-typography--scales)',
  ],
  ...SCENE_OPTION_DEFINITION,
  ...LOCAL_COMMAND_OPTION_DEFINITION,
  /*
   * ONE ENTRY FOR ONE FLAG. `--wait` is the same word on `test`, `view` and `open`, so it is one
   * key here whatever each command does with it - the table is keyed by the flag a person types.
   * What each wait waits FOR belongs to that command's own description above, which is where a
   * reader of `sherlo open --help` is already looking.
   */
  [WAIT_OPTION]: [
    `--${WAIT_OPTION}`,
    'Wait for the run to finish rather than returning as soon as it has started.\n' +
      '  On `test` and `view` the exit code then encodes the outcome:\n' +
      '  0 = all stories passed, 1 = a change was reported, 4 = stories need review,\n' +
      '  2 = the app build or the test failed, 3 = stopped waiting, 130 = interrupted',
  ],
  [WAIT_TIMEOUT_OPTION]: [
    '--wait-timeout <minutes>',
    'Max minutes to wait for results (default: 45, or longer for a test with more pictures). Exit code 3 on timeout.',
  ],
  [PLATFORM_OPTION]: [
    '--platform <platform>',
    'Build and test one platform only (android or ios) - one job of a CI run split across ' +
      'machines. The two jobs of one CI run join into one test, which starts when both ' +
      'builds are in.',
  ],
  [RUN_ID_OPTION]: [
    '--run-id <id>',
    'The id the two jobs of a split CI run share, for a CI service Sherlo does not ' +
      'recognise. Read from the CI service itself otherwise.',
  ],
  [BUILD_CACHE_OPTION]: [
    '--build-cache <dir>',
    'Where app builds are kept between runs (default: build-cache in ' +
      `${CACHE_DIR_ENV_VAR}, else in the computer's cache folder). A build whose native code and build settings are ` +
      'unchanged is taken from here instead of compiled.',
  ],
  [WRITE_OPTION]: [
    `--${WRITE_OPTION} <file>`,
    'Write the digests and their pre-image (native sources, lockfiles, autolinked modules, ' +
      'installed packages, app source files - identifiers and digests only, never contents) ' +
      `to <file> as JSON, for a later \`--${BASELINE_OPTION}\`.`,
  ],
};

// `sherlo open` is one of the two commands that never leave the machine: no token, no backend. Its
// world is the bundler's letterbox (../seams/letterbox) and, for the page, the captures kept in the
// project folder. `withTimeout: false` because a wait the caller asked for is not a hang, and the
// page is served until the person stops it.
function addOpenCommand(program: Command) {
  addCommand({
    program,
    command: OPEN_COMMAND,
    options: [
      STORY_OPTION,
      ...openSceneOptions(),
      WAIT_OPTION,
      TIMEOUT_OPTION,
      PORT_OPTION,
      JSON_OPTION,
    ],
    action: open,
    withTimeout: false,
  });
}

// The other command that never leaves the machine. Its world is the capture socket on the bundler
// (../seams/captureSocket); `withTimeout: false` because stabilization is a wait the story sets.
function addCaptureCommand(program: Command) {
  addCommand({
    program,
    command: CAPTURE_COMMAND,
    options: captureCommandOptions(),
    action: capture,
    withTimeout: false,
  });
}

// Ranks what to test next from the app's source files and its git history (../seams/coverageScan
// reads the files).
function addSuggestCommand(program: Command) {
  addCommand({
    program,
    command: SUGGEST_COMMAND,
    options: [ALL_OPTION, FACTS_OPTION, JSON_OPTION],
    action: suggest,
  });
}

// Reads the app's source files and, with `--props`, its story files (../seams/
// coverageScan). Hidden from `--help` like `fingerprint`.
function addCoverageCommand(program: Command) {
  addCommand({
    program,
    command: COVERAGE_COMMAND,
    options: [PROPS_OPTION, JSON_OPTION],
    action: coverage,
    hidden: true,
  });
}

// `sherlo login` waits for a person in the browser, until the expiry the service gave the pending
// login - a wait the service bounds, so `withTimeout: false`.
function addLoginCommand(program: Command) {
  addCommand({
    program,
    command: LOGIN_COMMAND,
    options: [],
    action: login,
    withTimeout: false,
  });
}

function addLogoutCommand(program: Command) {
  addCommand({
    program,
    command: LOGOUT_COMMAND,
    options: [],
    action: logout,
  });
}

function addFeedbackCommand(program: Command) {
  // feedback reads its report from --file only - bypass addCommand. Words after the command are taken
  // only so they reach the command and are refused in its own words, rather than silently dropped.
  program
    .command(`${FEEDBACK_COMMAND} [words...]`)
    .description([COMMAND_DESCRIPTION[FEEDBACK_COMMAND], ...renderFeedbackFormat()].join('\n  '))
    .option('--kind <kind>', 'bug, missing, unclear or other')
    .option('--file <path>', 'Read the report from this file, or from a pipe with -')
    .option('--dry-run', 'Print exactly what would be sent, and send nothing')
    .action(async (words: string[], options: FeedbackOptions) => {
      setReportingContext(FEEDBACK_COMMAND, options);
      await feedback(words, options);
    });
}

function addInitCommand(program: Command) {
  addCommand({
    program,
    command: INIT_COMMAND,
    // No `--token`: setup logs the person in, and a project token is CI's. No `--personal-token`
    // either: personal tokens are hidden.
    options: [TEAM_OPTION, PROJECT_OPTION],
    action: init,
    withTimeout: false,
  });
}

// `sherlo test` is the ONE testing command, and it makes every app build it tests: the staged road runs and builds what the gate refuses.
function addTestCommand(program: Command) {
  const devtoolsOptions = process.env.SHERLO_DEVTOOLS === '1' ? [DIAGNOSTICS_OPTION] : [];

  const testCommand = addCommand({
    program,
    command: TEST_COMMAND,
    options: [
      ...getTestCommonOptions(),
      BUNDLE_DIR_OPTION,
      EMIT_BUNDLE_DIR_OPTION,
      WAIT_OPTION,
      WAIT_TIMEOUT_OPTION,
      PLATFORM_OPTION,
      RUN_ID_OPTION,
      BUILD_CACHE_OPTION,
      ...devtoolsOptions,
    ],
    // `withTimeout: false`: the first build of an app can run past the command timeout, and it ends
    // on its own; `--wait-timeout` bounds the wait the caller asked for.
    withTimeout: false,
    // THE INTRO COMES FIRST, as on `sherlo init`: a refused flag or a job with nothing to test is
    // still a `sherlo test` screen, opening with `Testing your app...` - under the logo in a
    // terminal, and on the first line of a log.
    action: (options) => {
      printTheLogoInATerminal(options.projectRoot);
      emit({ kind: 'command-intro', command: 'test' });
      refuseBinaryPathFlags(options);
      refuseTokenFlag(TEST_COMMAND, options);
      refuseUnknownPlatformFlag(options);
      return test(options);
    },
  });

  // THE SHERLO 2 FLAGS STAY PARSED, OUT OF SIGHT: a CI script that still passes `--android <path>`
  // or `--token <token>` is answered with what to run instead (refuseBinaryPathFlags,
  // refuseTokenFlag), not commander's "unknown option".
  testCommand.addOption(new Option(`--${ANDROID_OPTION} <path>`).hideHelp());
  testCommand.addOption(new Option(`--${IOS_OPTION} <path>`).hideHelp());
  testCommand.addOption(new Option(`--${TOKEN_OPTION} <token>`).hideHelp());
}

// `sherlo build` builds the app into the local build cache and pushes nothing, so a later
// `sherlo test` - in this job or a later one that restores the cache - compiles nothing.
// `withTimeout: false`: a release build is the slowest thing the tool does, and it ends on its own.
// Hidden from `--help`: kept for Sherlo's own end-to-end tests, not offered to customers -
// Sherlo's servers already keep each project's app builds.
function addBuildCommand(program: Command) {
  addCommand({
    program,
    command: BUILD_COMMAND,
    options: [CONFIG_OPTION, PROJECT_ROOT_OPTION, PLATFORM_OPTION, BUILD_CACHE_OPTION],
    // The intro comes first, as on `sherlo test`.
    action: (options) => {
      printTheLogoInATerminal();
      emit({ kind: 'command-intro', command: 'build' });
      refuseUnknownPlatformFlag(options);
      return build(options);
    },
    withTimeout: false,
    hidden: true,
  });
}

/**
 * `sherlo view [build]` takes its build as a POSITIONAL argument, so it is
 * registered by hand rather than through `addCommand` - which only knows how to
 * wire options. The argument is optional: without it the command reads the newest
 * test (see ./commands/view).
 */
function addViewCommand(program: Command) {
  const commandInstance = program
    .command(`${VIEW_COMMAND} [build]`)
    .description(COMMAND_DESCRIPTION[VIEW_COMMAND]);

  addOptionsToCommand(commandInstance, [CONFIG_OPTION, PROJECT_ROOT_OPTION, WAIT_OPTION]);

  commandInstance.option(
    `--${BRANCH_OPTION} <name>`,
    'Look at the newest test on this branch; give it instead of a build number'
  );

  // Its own help: unlike a test, a view does not size the wait by pictures, so it waits 45 minutes.
  commandInstance.option(
    OPTION_DEFINITION[WAIT_TIMEOUT_OPTION][0],
    'Max minutes to wait for results (default: 45). Exit code 3 on timeout.'
  );

  // `--json` prints one read as a record for a program. With `--wait` it waits first and prints the
  // record once the wait ends, the way `eas build --json --wait` does (./commands/view).
  commandInstance.addOption(
    new Option(
      `--${JSON_OPTION}`,
      "Print the whole record as JSON, with each story's review comments, for scripts; " +
        'with --wait, after the test finishes'
    )
  );

  // Parsed out of sight and refused, as on `sherlo test` (refuseTokenFlag).
  commandInstance.addOption(new Option(`--${TOKEN_OPTION} <token>`).hideHelp());

  commandInstance.action(async (build: string | undefined, actionOptions) => {
    setReportingContext(VIEW_COMMAND, actionOptions);

    refuseTokenFlag(VIEW_COMMAND, actionOptions);

    // `withCommandTimeout` wraps a one-argument command, and it already skips
    // its own 30-minute race whenever `--wait` is set - which is the case that
    // legitimately runs longer and owns exit code 3.
    await withCommandTimeout(() => view(build, actionOptions))(actionOptions);
  });
}

function addReviewCommand(program: Command) {
  const commandInstance = program
    .command(`${REVIEW_COMMAND} [test]`)
    .description(COMMAND_DESCRIPTION[REVIEW_COMMAND]);

  addOptionsToCommand(commandInstance, [CONFIG_OPTION, PROJECT_ROOT_OPTION]);

  commandInstance.option(
    `--${APPROVE_OPTION} <screens...>`,
    'Approve the named screens, on every device where they wait'
  );
  // Commander reads this flag as `approveAll`, the name of APPROVE_ALL_OPTION.
  commandInstance.option(
    '--approve-all',
    'Approve every screen that waits. Leaves out screens carried over from an earlier test ' +
      'and screens whose story failed'
  );
  commandInstance.option(
    `--${REJECT_OPTION} <screens...>`,
    'Report the named screens as wrong; needs --comment'
  );
  commandInstance.option(`--${COMMENT_OPTION} <text>`, 'What you say about the screens');
  commandInstance.option(`--${JSON_OPTION}`, 'Print the result as one JSON record, for scripts');

  // Parsed out of sight and refused in the command's own words (refuseReviewTokenFlag).
  commandInstance.addOption(new Option(`--${TOKEN_OPTION} <token>`).hideHelp());

  commandInstance.action(async (test: string | undefined, actionOptions) => {
    setReportingContext(REVIEW_COMMAND, actionOptions);

    refuseLoginOnlyTokenFlag(REVIEW_COMMAND, actionOptions);

    await withCommandTimeout(() => review(test, actionOptions))(actionOptions);
  });
}

function addAnswerCommand(program: Command) {
  const commandInstance = program
    // Out of `--help` while comments with answers are closed to most teams.
    .command(`${ANSWER_COMMAND} [test]`, { hidden: true })
    .description(COMMAND_DESCRIPTION[ANSWER_COMMAND]);

  addOptionsToCommand(commandInstance, [CONFIG_OPTION, PROJECT_ROOT_OPTION]);

  commandInstance.option(`--${COMMENT_OPTION} <id>`, "The comment's `id`");
  commandInstance.option(`--${STORY_OPTION} <viewId>`, "The `viewId` of the comment's story");
  commandInstance.option(`--${MESSAGE_OPTION} <text>`, 'What you did about the comment');
  commandInstance.option(
    `--${FILE_OPTION} <path>`,
    'Read the answer from a file, or from a pipe with `-`'
  );
  commandInstance.option(`--${RESOLVE_OPTION}`, 'Mark the comment as resolved too');
  commandInstance.option(`--${JSON_OPTION}`, 'Print the result as one JSON record, for scripts');

  // Parsed out of sight and refused in the command's own words (refuseLoginOnlyTokenFlag).
  commandInstance.addOption(new Option(`--${TOKEN_OPTION} <token>`).hideHelp());

  commandInstance.action(async (test: string | undefined, actionOptions) => {
    setReportingContext(ANSWER_COMMAND, actionOptions);

    refuseLoginOnlyTokenFlag(ANSWER_COMMAND, actionOptions);

    await withCommandTimeout(() => answer(test, actionOptions))(actionOptions);
  });
}

function addEasBuildOnCompleteCommand(program: Command) {
  addCommand({
    program,
    command: EAS_BUILD_ON_COMPLETE_COMMAND,
    options: [PROFILE_OPTION],
    action: easBuildOnComplete,
  });
}

// `sherlo fingerprint` reuses `--bundle-dir` with its own meaning: the directory is
// READ for its module manifests (the js layer's file list), never checked or run.
// Hidden from `--help`: it serves Sherlo's own end-to-end tests, and `sherlo test` computes the
// fingerprints itself.
function addFingerprintCommand(program: Command) {
  const commandInstance = program
    .command(FINGERPRINT_COMMAND, { hidden: true })
    .description(COMMAND_DESCRIPTION[FINGERPRINT_COMMAND]);
  addOptionsToCommand(commandInstance, [
    PROJECT_ROOT_OPTION,
    LAYER_OPTION,
    WRITE_OPTION,
    BASELINE_OPTION,
    VERBOSE_OPTION,
  ]);
  commandInstance.option(
    '--bundle-dir <path>',
    'Compute the js layer from the module manifests in a directory written by ' +
      '`npx sherlo test --emit-bundle-dir`. Without it the js layer is not computed.'
  );
  commandInstance.action(async (actionOptions) => {
    setReportingContext(FINGERPRINT_COMMAND, actionOptions);
    await fingerprint(actionOptions);
  });
}

/**
 * `sherlo project create --name <name>` / `sherlo project list --team <id>` -
 * the `project` MANAGEMENT group, registered as noun-verb pairs (see the
 * COMMANDS block in ./constants for that convention).
 *
 * Wired by hand rather than through `addCommand` because it hangs off a GROUP:
 * `project` itself has no action, so running it bare prints commander's own help
 * for the group. Every value either subcommand takes is a named flag - the
 * name included - so nothing is read off its position after the verb.
 */
function addProjectCommand(program: Command) {
  // Hidden from `--help`: a customer makes a project through `sherlo init` or the web app; this
  // group serves Sherlo's own end-to-end tests.
  const projectGroup = program
    .command(PROJECT_COMMAND, { hidden: true })
    .description('Manage Sherlo projects');

  const createInstance = projectGroup
    .command(PROJECT_CREATE_SUBCOMMAND)
    .description(COMMAND_DESCRIPTION[`${PROJECT_COMMAND} ${PROJECT_CREATE_SUBCOMMAND}`]);

  addOptionsToCommand(createInstance, [NAME_OPTION, TEAM_OPTION]);

  createInstance.action(async (actionOptions) => {
    setReportingContext(`${PROJECT_COMMAND} ${PROJECT_CREATE_SUBCOMMAND}`, actionOptions);

    await projectCreate(actionOptions);
  });

  const listInstance = projectGroup
    .command(PROJECT_LIST_SUBCOMMAND)
    .description(COMMAND_DESCRIPTION[`${PROJECT_COMMAND} ${PROJECT_LIST_SUBCOMMAND}`]);

  addOptionsToCommand(listInstance, [TEAM_OPTION]);

  listInstance.action(async (actionOptions) => {
    setReportingContext(`${PROJECT_COMMAND} ${PROJECT_LIST_SUBCOMMAND}`, actionOptions);

    await projectList(actionOptions);
  });
}

/**
 * `sherlo team create --name <name>` / `sherlo team list` - the `team`
 * MANAGEMENT group, the sibling of `addProjectCommand` above. `team list`
 * takes no `--team`: the login names a person, not a team, so it answers for
 * every team that person belongs to rather than one named team.
 */
function addTeamCommand(program: Command) {
  // Hidden from `--help`, like the project group.
  const teamGroup = program
    .command(TEAM_COMMAND, { hidden: true })
    .description('Manage Sherlo teams');

  const createInstance = teamGroup
    .command(TEAM_CREATE_SUBCOMMAND)
    .description(COMMAND_DESCRIPTION[`${TEAM_COMMAND} ${TEAM_CREATE_SUBCOMMAND}`]);

  addOptionsToCommand(createInstance, [NAME_OPTION]);

  createInstance.action(async (actionOptions) => {
    setReportingContext(`${TEAM_COMMAND} ${TEAM_CREATE_SUBCOMMAND}`, actionOptions);

    await teamCreate(actionOptions);
  });

  const listInstance = teamGroup
    .command(TEAM_LIST_SUBCOMMAND)
    .description(COMMAND_DESCRIPTION[`${TEAM_COMMAND} ${TEAM_LIST_SUBCOMMAND}`]);

  listInstance.action(async (actionOptions) => {
    setReportingContext(`${TEAM_COMMAND} ${TEAM_LIST_SUBCOMMAND}`, actionOptions);

    await teamList();
  });
}

function addCommand({
  program,
  command,
  options,
  action: handler,
  withTimeout = true,
  hidden = false,
}: {
  program: Command;
  command: keyof typeof COMMAND_DESCRIPTION;
  options: (keyof typeof OPTION_DEFINITION)[];
  action: (options: any) => Promise<any>;
  withTimeout?: boolean;
  /** Runs, but is not listed in `--help`. */
  hidden?: boolean;
}) {
  const action = async (actionOptions: any) => {
    setReportingContext(command, actionOptions);

    if (withTimeout) {
      await withCommandTimeout(handler)(actionOptions);
    } else {
      await handler(actionOptions);
    }
  };

  const commandInstance = program
    .command(command, { hidden })
    .description(COMMAND_DESCRIPTION[command]);
  addOptionsToCommand(commandInstance, options);
  commandInstance.action(action);
  return commandInstance;
}

/**
 * Names the command and its flags (hidePrivateOptions) to the error reporter, and starts the record
 * of how the command ends, which `sherlo feedback` attaches. `feedback` itself leaves no record, so
 * it never replaces the one it reports. `pose` and `mask` never come here.
 */
function setReportingContext(command: string, options: any) {
  reporting.setContext('Command', { command, commandOptions: hidePrivateOptions(options) });

  if (command !== FEEDBACK_COMMAND) recordLastCommand(command, options);
}

/**
 * Options that work but are not listed in `--help`: the local build cache is kept quietly, for
 * Sherlo's own end-to-end tests and the rebuild a failed run would otherwise cost. `--exclude` and
 * `--devices` stay out of it too: the config is the documented way to set a run's scope, and the
 * flags are for a run that changes it once.
 */
const OPTIONS_HIDDEN_FROM_HELP = new Set<keyof typeof OPTION_DEFINITION>([
  BUILD_CACHE_OPTION,
  EXCLUDE_OPTION,
  DEVICES_OPTION,
]);

function addOptionsToCommand(command: Command, optionKeys: (keyof typeof OPTION_DEFINITION)[]) {
  optionKeys.forEach((optionKey) => {
    if (!OPTIONS_HIDDEN_FROM_HELP.has(optionKey)) {
      command.option(...OPTION_DEFINITION[optionKey]);
      return;
    }
    const [flags, description] = OPTION_DEFINITION[optionKey];
    command.addOption(new Option(flags, description).hideHelp());
  });
}

function getTestCommonOptions() {
  return [
    MESSAGE_OPTION,
    GIT_BRANCH_OPTION,
    INCLUDE_OPTION,
    EXCLUDE_OPTION,
    DEVICES_OPTION,
    CONFIG_OPTION,
    PROJECT_ROOT_OPTION,
  ];
}
