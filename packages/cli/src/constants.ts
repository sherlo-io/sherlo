import { Platform } from '@sherlo/api-types';

const DOCS_BASE_URL = 'https://sherlo.io/docs';

/** The web app of the live service. */
export const LIVE_WEB_APP = 'https://app.sherlo.io';

export const CONTACT_EMAIL = 'contact@sherlo.io';
export const DISCORD_URL = 'https://discord.gg/G7eqTBkWZt';

export const DOCS_LINK = {
  setupMetroConfig: `${DOCS_BASE_URL}/setup#metro-config`,
  setupStorybookAccess: `${DOCS_BASE_URL}/setup#storybook-access`,

  config: `${DOCS_BASE_URL}/config`,
  configProperties: `${DOCS_BASE_URL}/config#properties`,
  configToken: `${DOCS_BASE_URL}/config#token`,
  configDevices: `${DOCS_BASE_URL}/config#devices`,

  buildPreview: `${DOCS_BASE_URL}/builds?type=preview-simulator#build-types`,
  buildAndroidAbiRequirements: `${DOCS_BASE_URL}/builds#android-abi-requirements`,

  integrationsGithub: `${DOCS_BASE_URL}/integrations/github`,

  testing: `${DOCS_BASE_URL}/testing`,
  testEasCloudBuild: `${DOCS_BASE_URL}/testing?method=eas-cloud-build#testing-methods`,

  devices: `${DOCS_BASE_URL}/devices`,
};

export const PLATFORMS: readonly Platform[] = ['android', 'ios'];

export const PLATFORM_LABEL: { [platform in Platform]: string } = {
  android: 'Android',
  ios: 'iOS',
};

// Mirrors the Android constants of the machine that runs the tests
const ANDROID_ARM64_ABI = 'arm64-v8a';

/** The processor kinds every Android app must hold native code for. */
export const ANDROID_REQUIRED_ABIS = [ANDROID_ARM64_ABI, 'x86_64'];

export const DEFAULT_CONFIG_FILENAME = 'sherlo.config.json';
export const DEFAULT_PROJECT_ROOT = '.';

export const SHERLO_TEMP_DIRECTORY = '.sherlo';
export const SHERLO_TEMP_DATA_FILENAME = 'data.json';

/** How long setup waits for one network request, so a hung endpoint cannot leave it waiting. */
export const SETUP_REQUEST_TIMEOUT_MS = 30_000;

/* PACKAGES */

export const EXPO_PACKAGE_NAME = 'expo';
export const EXPO_ROUTER_PACKAGE_NAME = 'expo-router';
export const REACT_NATIVE_PACKAGE_NAME = 'react-native';
export const SAFE_AREA_CONTEXT_PACKAGE_NAME = 'react-native-safe-area-context';
export const SHERLO_REACT_NATIVE_STORYBOOK_PACKAGE_NAME = '@sherlo/react-native-storybook';
export const STORYBOOK_REACT_NATIVE_PACKAGE_NAME = '@storybook/react-native';
/** The Storybook version Sherlo tested: its packages and its installer both take it. */
const STORYBOOK_VERSION = '11.0.1';
/** Storybook's packages, each at the version Sherlo tested - never `@latest` at run time. */
export const STORYBOOK_VERSIONS = {
  '@storybook/react-native': STORYBOOK_VERSION,
  '@storybook/react-native-ui-lite': STORYBOOK_VERSION,
  storybook: STORYBOOK_VERSION,
};
/**
 * async-storage for a bare app that has none, at the version Sherlo tested - never `latest` at run
 * time. Its podspec declares iOS 15.0, the first iOS Sherlo's simulators run it on.
 */
export const BARE_APP_ASYNC_STORAGE_VERSION = '3.2.1';
/**
 * Storybook's installer at the version Sherlo tested, with the answers it would ask for: a React
 * Native project, no install of its own (setup installs once, after the trim), no questions. Each
 * flag is pinned in the installer's test: read `npx create-storybook@<version> --help` before a
 * change.
 */
export const STORYBOOK_INSTALLER = {
  spec: `create-storybook@${STORYBOOK_VERSION}`,
  flags: ['--type', 'react_native', '--skip-install', '--yes', '--disable-telemetry'],
};
/** The how-to for writing stories, shipped in the SDK, so its path holds wherever the app is. */
export const WRITING_STORIES_GUIDE = `node_modules/${SHERLO_REACT_NATIVE_STORYBOOK_PACKAGE_NAME}/guides/writing-stories.md`;

/** The first React Native that runs only on the New Architecture; Expo SDK 55 is the first Expo on it. */
export const MIN_REACT_NATIVE_VERSION = '0.82.0';
export const MIN_EXPO_SDK = 55;
export const MIN_STORYBOOK_REACT_NATIVE_VERSION = '9.0.0';

/* COMMANDS */

/*
 * HOW A SHERLO COMMAND IS NAMED, applied from
 * `project create` onwards. Read this before adding the next one, because
 * otherwise the next one is named by whoever types first.
 *
 *   A PRIMARY FLOW IS A VERB.       `sherlo test`, `sherlo view`, `sherlo init`
 *   A MANAGEMENT OPERATION IS       `sherlo project create`, `sherlo project list`,
 *   NOUN-VERB.                      `sherlo team create`, `sherlo team list`
 *                                    (and later `sherlo project delete`, ...)
 *
 * The split is about what a reader is doing, not about how much the command
 * does. A primary flow is the daily loop - you run tests, you look at a build -
 * and it reads as an instruction. A management operation acts ON a Sherlo
 * RESOURCE, and there will eventually be several verbs per resource, so the
 * resource has to come first or the command list sorts into nonsense
 * (`create-project` and `delete-project` land pages apart from each other).
 *
 * Consequence worth stating: `sherlo test` will never become `sherlo build
 * run`. The existing verbs are the product's front door and renaming them
 * costs every customer's CI a change for no gain.
 */

export const INIT_COMMAND = 'init';
export const TEST_COMMAND = 'test';
export const TEST_EAS_CLOUD_BUILD_COMMAND = 'test:eas-cloud-build';
export const EAS_BUILD_ON_COMPLETE_COMMAND = 'eas-build-on-complete';
/**
 * The package.json script Expo runs when an EAS build is cancelled. It runs
 * `sherlo eas-build-on-complete` too, which tells the two apart by the script it was run as.
 */
export const EAS_BUILD_ON_CANCEL_SCRIPT = 'eas-build-on-cancel';
/** `sherlo login` - a bare verb, like `test` and `init`. */
export const LOGIN_COMMAND = 'login';
export const FINGERPRINT_COMMAND = 'fingerprint';
export const VIEW_COMMAND = 'view';
/** `sherlo review <test>` - an agent's review of a finished test's screens. */
export const REVIEW_COMMAND = 'review';
/** `sherlo answer <test>` - an agent's answer to a comment. Hidden from `--help`. */
export const ANSWER_COMMAND = 'answer';
/** The `project` resource group. It does nothing on its own - see the subcommands below. */
export const PROJECT_COMMAND = 'project';
/** `sherlo project create --name <name>` - the first management operation (see the note above). */
export const PROJECT_CREATE_SUBCOMMAND = 'create';
/** `sherlo project list --team <teamId>` - one row per project of a team. */
export const PROJECT_LIST_SUBCOMMAND = 'list';
/** The `team` resource group. It does nothing on its own - see the subcommands below. */
export const TEAM_COMMAND = 'team';
/** `sherlo team create --name <name>`. */
export const TEAM_CREATE_SUBCOMMAND = 'create';
/** `sherlo team list` - one row per team the caller belongs to. */
export const TEAM_LIST_SUBCOMMAND = 'list';
/**
 * `sherlo pose <pose.json|->` - run one command against a declared world and print its screen.
 * Hidden unless SHERLO_DEVTOOLS=1: a tool for the people who work on the tool.
 */
export const POSE_COMMAND = 'pose';
/**
 * `sherlo mask` - read a screen on stdin, print it with every volatile class folded to its
 * placeholder, exit 0. The same folding `sherlo pose` applies to a screen it printed itself, on a
 * screen a live run printed. Hidden behind the same gate, for the same reason.
 */
export const MASK_COMMAND = 'mask';
/** `sherlo open` - the captures page, one scene live, or one story. A primary flow, so a verb. */
export const OPEN_COMMAND = 'open';
/** `sherlo capture --story <id>` - record one story the way a test run does, on the running app. */
export const CAPTURE_COMMAND = 'capture';
/** `sherlo suggest` - rank what to test next, from code and git. */
export const SUGGEST_COMMAND = 'suggest';
/** `sherlo suggest --all` - list every item, not the top 10. */
export const ALL_OPTION = 'all';
/** `sherlo suggest --facts <file>` - what to know to write the test of one screen or component. */
export const FACTS_OPTION = 'facts';
/** `sherlo coverage` - list the components no story draws. Hidden from `--help`. */
export const COVERAGE_COMMAND = 'coverage';
export const FULL_INIT_COMMAND = 'npx sherlo init';

/** The port a React Native bundler serves on unless somebody moved it. */
export const DEFAULT_BUNDLER_PORT = 8081;

/**
 * What the bundler's SHERLO_BUILD is set to for a push: Storybook alone, on
 * Storybook's default setup. The CLI only writes this value; the SDK parses it.
 */
export const SHERLO_BUILD_FOR_PUSH = 'storybook';

/**
 * The starts of the messages the SDK throws when the bundler must stop on a setup
 * problem: an unknown SHERLO_BUILD value, or no app entry file.
 * bundlerSetupErrorMarkers.test.ts checks each against the SDK's own message.
 */
export const BUNDLER_SETUP_ERROR_MARKERS = [
  'Unknown SHERLO_BUILD value',
  "Sherlo could not find your app's entry file",
] as const;

/** Approved line `cli.test.bundler-setup-error`. */
export const BUNDLER_SETUP_ERROR_LINE =
  'The bundler stopped because of a setup problem. Its message above says what to fix.';

/* OPTIONS */

export const ANDROID_OPTION = 'android';
/** `sherlo fingerprint`: the file to diff the current fingerprints against. */
export const BASELINE_OPTION = 'baseline';
/** Accept a prebuilt bundle directory instead of bundling (see commands/test/suppliedBundle). */
export const BUNDLE_DIR_OPTION = 'bundleDir';
/** Produce a bundle directory `--bundle-dir` will accept (see commands/test/emitBundleDir). */
export const EMIT_BUNDLE_DIR_OPTION = 'emitBundleDir';
export const GIT_BRANCH_OPTION = 'gitBranch';
export const CONFIG_OPTION = 'config';
export const DIAGNOSTICS_OPTION = 'diagnostics';
export const EAS_BUILD_SCRIPT_NAME_OPTION = 'easBuildScriptName';
export const IOS_OPTION = 'ios';
/**
 * `sherlo fingerprint`: print ONE layer's digest on stdout and nothing else, for
 * a shell that captures a single value (see commands/fingerprint/fingerprint).
 */
export const LAYER_OPTION = 'layer';
export const MESSAGE_OPTION = 'message';
export const PLATFORM_OPTION = 'platform';
export const PROFILE_OPTION = 'profile';
export const PROJECT_ROOT_OPTION = 'projectRoot';
export const TOKEN_OPTION = 'token';
/** `sherlo project create`: which team the new project belongs to. */
export const TEAM_OPTION = 'team';
/**
 * `sherlo init --project <teamId>/<projectIndex>`: the project the app belongs to, the same line
 * setup writes into the config's `projectId`.
 */
export const PROJECT_OPTION = 'project';
/**
 * `sherlo project create`: the name of the thing being created. A NAMED FLAG RATHER THAN A
 * POSITIONAL, so a name is never whatever happened to follow the verb:
 * `sherlo project create --name "Design System"`, and the same flag on every create that follows.
 */
export const NAME_OPTION = 'name';
/** `sherlo fingerprint`: print every source, package and file under its layer. */
export const VERBOSE_OPTION = 'verbose';
/** `sherlo fingerprint`: the file to write the fingerprint document to. */
export const WRITE_OPTION = 'write';
export const INCLUDE_OPTION = 'include';
/** `sherlo test`: the stories this run leaves out, in place of the config's `exclude`. */
export const EXCLUDE_OPTION = 'exclude';
/** `sherlo test`: the devices this run tests on, as the config's `devices` JSON, in place of the config's. */
export const DEVICES_OPTION = 'devices';
/** `--devices` as a refusal names it. */
export const DEVICES_OPTION_LABEL = `\`--${DEVICES_OPTION}\``;
export const WAIT_FOR_EAS_BUILD_OPTION = 'waitForEasBuild';
export const WAIT_OPTION = 'wait';
/** `sherlo open --story <id>` - which story to put on screen. */
export const STORY_OPTION = 'story';
/**
 * `sherlo open --scene <id>`, `sherlo capture --scene <id>` - one variant of one screen, by the id
 * Storybook's id style gives it (`chat--conversation`). Booted fresh each time, with no Storybook.
 */
export const SCENE_OPTION = 'scene';
/** `sherlo capture --all-scenes` - capture every scene the app declares, one after another. */
export const ALL_SCENES_OPTION = 'allScenes';
/** The refusal when `--all-scenes` is given with a story, a scene, a picture path or `--discover`. */
export function allScenesRefusal(): string {
  return `\`npx sherlo capture --all-scenes\` takes none of \`--${STORY_OPTION}\`, \`--${SCENE_OPTION}\`, \`--${PNG_OPTION}\` or \`--${DISCOVER_OPTION}\`.`;
}
/**
 * `sherlo capture --scene <id> --discover` - hold every request the scene makes that no mock
 * answers, and list them as the rules that would answer them instead of capturing a picture.
 */
export const DISCOVER_OPTION = 'discover';
/** The refusal when `--discover` is given without `--scene`, or with `--png` (a discover capture writes no picture). */
export function discoverRefusal(): string {
  return `\`npx sherlo capture --${DISCOVER_OPTION}\` needs \`--${SCENE_OPTION}\` and cannot be combined with \`--${PNG_OPTION}\`.`;
}
/** The refusal when `--scene` and `--story` are both given; `command` is `open` or `capture`. */
export function sceneWithStoryRefusal(command: 'open' | 'capture'): string {
  return `\`npx sherlo ${command}\` takes \`--${SCENE_OPTION}\` or \`--${STORY_OPTION}\`, not both.`;
}
/** Where the bundler is, for the rare project that moved it off {@link DEFAULT_BUNDLER_PORT}. */
export const PORT_OPTION = 'port';
/**
 * How long `sherlo open --wait` waits, in SECONDS - deliberately not `--wait-timeout`, which is
 * the one `test` and `view` take and is counted in minutes. Two flags that sound alike and count
 * differently is one flag too many.
 */
export const TIMEOUT_OPTION = 'timeout';
export const WAIT_TIMEOUT_OPTION = 'waitTimeout';
/** `sherlo view --branch <name>` - the newest test on that branch. */
export const BRANCH_OPTION = 'branch';
/** `sherlo capture --json`, `sherlo view --json` - print the whole record as JSON instead of a screen. */
export const JSON_OPTION = 'json';
/** `sherlo review`: the decision (exactly one of the first three) and its comment. */
export const APPROVE_OPTION = 'approve';
export const APPROVE_ALL_OPTION = 'approveAll';
export const REJECT_OPTION = 'reject';
export const COMMENT_OPTION = 'comment';
/** `sherlo answer`: the answer's words from a file, and whether it resolves the comment. */
export const FILE_OPTION = 'file';
export const RESOLVE_OPTION = 'resolve';
/**
 * `sherlo capture --logs` - print Sherlo's log from the app after the story. The record already
 * carries them (see `--json`); this is the one flag that puts them on the screen too.
 */
export const LOGS_OPTION = 'logs';
/** `sherlo capture --tree` - print the view tree on the screen; without it one line counts the views. */
export const TREE_OPTION = 'tree';
/** `sherlo capture --scene <id> --area <test id>` - on a web project, the text tree of one element. */
export const AREA_OPTION = 'area';
export function areaWithoutSceneRefusal(): string {
  return `\`npx sherlo capture\` takes \`--${AREA_OPTION}\` only with \`--${SCENE_OPTION}\`.`;
}
export function areaOnPhoneRefusal(): string {
  return `\`--${AREA_OPTION}\` does not apply to a run on a phone.`;
}
/** `sherlo capture --list` - print every story id of the running app, one per line, and take no picture. */
export const LIST_OPTION = 'list';
/** The refusal when `--list` is given with a story, a scene or `--all-scenes`: it only lists. */
export function listRefusal(): string {
  return `\`npx sherlo capture --${LIST_OPTION}\` takes none of \`--${STORY_OPTION}\`, \`--${SCENE_OPTION}\` or \`--${ALL_SCENES_OPTION}\`.`;
}
/** `sherlo capture --scene <id> --png <path>` - save the screen as Sherlo captured it. */
export const PNG_OPTION = 'png';
/** The refusal when `--png` is given without `--scene` (with `--story`, or alone): the same shape as {@link sceneWithStoryRefusal}. */
export function pngWithoutSceneRefusal(): string {
  return `\`npx sherlo capture\` takes \`--${PNG_OPTION}\` only with \`--${SCENE_OPTION}\`.`;
}
/** `sherlo coverage --props` - also list the prop values no story file sets. */
export const PROPS_OPTION = 'props';

/* TOKENS */

/**
 * How a BUILD TICKET starts: the credential `openBuild` answers when it opens a run that waits for
 * EAS builds, good only for filling that one run's slots and closing it, for about a day.
 * `sherlo test` writes it into `.sherlo/data.json` in place of any token, and the EAS hook spends
 * it whole. Must match the prefix the service issues it with.
 */
export const BUILD_TICKET_PREFIX = 'sbt_';

/**
 * How a GITHUB SESSION starts: the three-hour credential the service trades for a GitHub Actions
 * job's ID token. Opaque like a personal token, and sent whole. Must match the prefix the service
 * issues it with.
 */
export const GITHUB_SESSION_PREFIX = 'sgh_';

/** The audience a GitHub ID token is requested for: the one the service checks it against. */
export const GITHUB_ID_TOKEN_AUDIENCE = 'https://api.sherlo.io';

/** Refused locally, so an over-long name costs no round trip. Mirrors the API's own limit. */
export const MAX_PROJECT_NAME_LENGTH = 64;
/** Refused locally, so an over-long name costs no round trip. Mirrors the API's own limit. */
export const MAX_TEAM_NAME_LENGTH = 32;

export const COLOR = {
  reported: 'FFB36C',
  approved: '79E8A5',
  noChanges: '64B5F6',
};
