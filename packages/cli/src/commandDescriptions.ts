/**
 * WHAT EACH COMMAND SAYS IT DOES, under its name in `sherlo --help` and on its own `--help`.
 * `start.ts` registers every command with these words.
 */
import { BUILD_COMMAND } from './commands/test/appBuild/buildSettings';
import { FEEDBACK_COMMAND } from './commands/feedback/constants';
import { LOGIN_COMMAND } from './commands/login/constants';
import { LOGOUT_COMMAND } from './commands/logout/constants';
import {
  BASELINE_OPTION,
  BUNDLE_COMMAND,
  CAPTURE_COMMAND,
  COVERAGE_COMMAND,
  EAS_BUILD_ON_COMPLETE_COMMAND,
  FINGERPRINT_COMMAND,
  INIT_COMMAND,
  JSON_OPTION,
  LAYER_OPTION,
  LOGS_OPTION,
  OPEN_COMMAND,
  PREVIEW_COMMAND,
  PROJECT_COMMAND,
  PROJECT_CREATE_SUBCOMMAND,
  PROJECT_LIST_SUBCOMMAND,
  PROPS_OPTION,
  SUGGEST_COMMAND,
  TEAM_COMMAND,
  TEAM_CREATE_SUBCOMMAND,
  TEAM_LIST_SUBCOMMAND,
  TEAM_OPTION,
  TEST_COMMAND,
  VIEW_COMMAND,
  WAIT_OPTION,
  WRITE_OPTION,
} from './constants';
import { SUGGEST_DESCRIPTION } from './helpers/localCommandHelp';

export const COMMAND_DESCRIPTION = {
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
  [BUNDLE_COMMAND]:
    "Bundle one platform's JavaScript into a folder, and push nothing.\n" +
    '  Writes the bundle, its assets, its module map and its sidecar. Needs no login.',
  [EAS_BUILD_ON_COMPLETE_COMMAND]:
    'Hand a finished EAS build to its Sherlo test (run by EAS, from package.json, in EAS mode)',
  [VIEW_COMMAND]:
    'Look at a build without touching it: its run status, its review tally, the same\n' +
    '  status sentence the GitHub check posts, and its link. Opens nothing and uploads\n' +
    `  nothing. \`--${WAIT_OPTION}\` blocks until the build is terminal and exits under the\n` +
    `  same contract as \`test --${WAIT_OPTION}\`; without it the exit code is 0 whatever the\n` +
    '  build says.',
  [OPEN_COMMAND]:
    'Put the app you are running on one named Storybook story.\n' +
    '  Talks to your own bundler, never to Sherlo: no token, no upload, nothing leaves\n' +
    `  the machine. \`--${WAIT_OPTION}\` holds until the app reports the story on screen.\n` +
    '  Exit 0 when the story is showing, 1 when it is not.',
  [CAPTURE_COMMAND]:
    'Record one story the way a Sherlo test run does, on the app you are running.\n' +
    '  Testing mode, the same stabilization, the same view tree - printed here, uploaded\n' +
    `  nowhere. \`--${JSON_OPTION}\` prints the whole record for a program to read, which\n` +
    `  includes Sherlo's log from the app; \`--${LOGS_OPTION}\` prints that log on the screen too.\n` +
    '  Exit 0 when a record came back, 1 when it did not.',
  [PREVIEW_COMMAND]:
    'Open the review page over the captures kept on this computer, and keep it up to date.\n' +
    '  Serves the page from your machine: no login, no network, nothing leaves it.\n' +
    `  \`--${JSON_OPTION}\` prints the same facts once as data for a program to read, and\n` +
    '  opens nothing.',
  [SUGGEST_COMMAND]: SUGGEST_DESCRIPTION,
  [COVERAGE_COMMAND]:
    'List the components no story draws, the most imported first.\n' +
    '  Reads your source files: no bundler, no phone, no login. A component only a story\n' +
    '  marked `sherlo: { exclude: true }` imports counts as not covered.\n' +
    `  \`--${PROPS_OPTION}\` also reads your story files and TypeScript types and lists the prop\n` +
    '  values no story file sets for its own component.',
  [`${PROJECT_COMMAND} ${PROJECT_CREATE_SUBCOMMAND}`]:
    'Create a project in a team and print its project token ONCE.\n' +
    `  Authorized by your login (\`npx sherlo ${LOGIN_COMMAND}\`), which is a different credential\n` +
    '  from the project token CI keeps in SHERLO_TOKEN: a login names a person, a project\n' +
    '  token names a project.\n' +
    '  The project token it prints cannot be shown again - store it when you see it.',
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
