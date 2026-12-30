/**
 * THE GITHUB WORKFLOW `sherlo init` WRITES, as the file's text.
 *
 * Pure, like everything under ./: state in, the file out. Its comments are words a person - or their
 * agent - reads in their own repository.
 *
 * THE SHAPE IS THE ONE THE DOCS GIVE AND THE ACTION TAKES: a matrix job, Android on `ubuntu-latest`
 * and iOS on `macos-latest`, and the action told only its `platform` (see `action.yml`). Fail-fast
 * is off because a cancelled job never joins its test.
 *
 * NO SECRET: THE JOB SIGNS IN THROUGH GITHUB. With `id-token: write` the job can ask GitHub for an
 * ID token, and `sherlo test` trades it for a session once the Sherlo GitHub App is connected to the
 * project's team (resolvePushCredential's second rung). So the file needs no SHERLO_TOKEN, and what
 * it points to is Connect GitHub in the project's settings.
 *
 * THE PUSH RUN FOLLOWS THE REPOSITORY'S DEFAULT BRANCH, read by GitHub when the workflow runs
 * (`github.event.repository.default_branch`), so setup never guesses a branch name. A push trigger
 * cannot name a branch by an expression, so pushes to every branch start the workflow and the job
 * skips all but the default branch's - a skipped job costs nothing. A team whose pull requests merge
 * into another branch is told, in the file, where to name it.
 *
 * NO FULL-RUN SWITCH: the service photographs every story of a build on the project's main line
 * (Diff Scope's first rung), and infers that line from the repository's default branch - the same
 * branch this file runs on. So both runs are a plain `sherlo test`.
 *
 * NOT CONNECTED YET IS NOT A FAILURE: setup does not ask for CI up front, so the file can sit in a
 * repository for days before anyone connects GitHub. `SHERLO_UNTIL_CONNECTED: notice` asks
 * `sherlo test` to end such a job green with one notice saying where GitHub is connected, instead of
 * failing every pull request. A workflow written by hand leaves it out, and a missing connection
 * fails there as it always did.
 *
 * A WEB APP THAT IS NO REACT NATIVE APP gets one job on `ubuntu-latest` and no `platform`: its
 * scenes are photographed in a browser. `sherlo test` uploads the built site and never builds it,
 * so a clean machine builds it in a step of its own.
 */

/** Where the workflow goes in the repository - one name for the step that writes it and the lines that name it. */
export const GITHUB_WORKFLOW_PATH = '.github/workflows/sherlo.yml';

/**
 * The package managers the workflow knows, as package-manager-detector names their agents: Yarn 1
 * is `yarn`, Yarn 2 and later is `yarn@berry`, because the two install with different words.
 */
type PackageManager = 'npm' | 'yarn' | 'yarn@berry' | 'pnpm' | 'bun';

// The two tables below are written out, never imported: the tester copies this file as a contract.
// The test "takes each install command and lock file from the package manager's own table" keeps
// them equal to package-manager-detector's.

/**
 * The line that installs the project's packages on a clean machine, per package manager. Each one
 * installs exactly what the lock file says or stops, so the machine gets the developer's versions.
 */
const INSTALL_COMMAND: Record<PackageManager, string> = {
  npm: 'npm ci',
  yarn: 'yarn install --frozen-lockfile',
  'yarn@berry': 'yarn install --immutable',
  pnpm: 'pnpm install --frozen-lockfile',
  bun: 'bun install --frozen-lockfile',
};

/**
 * The lock file setup-node's cache keys on. It looks only in the repository's root unless told, so
 * a workspace in a subfolder names its own.
 */
const LOCK_FILE: Partial<Record<PackageManager, string>> = {
  npm: 'package-lock.json',
  yarn: 'yarn.lock',
  pnpm: 'pnpm-lock.yaml',
};

/**
 * The package caches setup-node fills. Its cache step runs the package manager first, so only the
 * ones GitHub's machines already have (npm, Yarn 1) or that a step before it installs (pnpm) get one.
 * Yarn 2+ arrives only after setup-node, and Bun has no setup-node cache.
 */
const SETUP_NODE_CACHE: Partial<Record<PackageManager, string>> = {
  npm: 'npm',
  yarn: 'yarn',
  pnpm: 'pnpm',
};

/**
 * GITHUB'S MACHINES HAVE ONLY NODE, NPM AND YARN 1, so every other package manager is put there
 * first. Each step takes the version from the project's `packageManager` field; `pinnedVersion` is
 * the developer's own version, written only when the project has no such field.
 * Proved on GitHub's ubuntu and macOS machines, Node 22 and 26.
 */
function packageManagerSetup(packageManager: PackageManager, pinnedVersion?: string) {
  const versionInput = (name: string) =>
    pinnedVersion ? `\n        with:\n          ${name}: ${pinnedVersion}` : '';

  switch (packageManager) {
    case 'pnpm':
      return {
        beforeNode: `\n      - uses: pnpm/action-setup@v6${versionInput('version')}\n`,
        afterNode: '',
      };
    case 'bun':
      return {
        beforeNode: `\n      - uses: oven-sh/setup-bun@v2${versionInput('bun-version')}\n`,
        afterNode: '',
      };
    case 'yarn@berry':
      return {
        beforeNode: '',
        afterNode:
          '\n      # Node no longer ships corepack, which runs the Yarn your package.json names.\n' +
          '      - name: Set up Yarn\n' +
          '        run: |\n' +
          '          npm install --global corepack@latest\n' +
          '          corepack enable\n',
      };
    default:
      return { beforeNode: '', afterNode: '' };
  }
}

/**
 * THE NODE THE JOB RUNS IS THE ONE THE APP NAMES: `file` is the app's pin file (`.nvmrc`,
 * `.node-version`), relative to the repository's root, which setup-node reads itself; `version` is
 * a major read from package.json (volta, devEngines, or the newest LTS inside engines.node). An app
 * that names none runs Node 22.
 */
export type NodeSetup = { file: string; version?: never } | { version: number; file?: never };

/** The setup-node line that picks the Node, from what the app names. */
function nodeVersionLine(node: NodeSetup | undefined): string {
  if (node?.file) return `node-version-file: ${node.file}`;
  return `node-version: ${node?.version ?? 22}`;
}

/** The line that runs the project's own `build` script, which makes the site a web app tests. */
export function renderSiteBuildCommand(packageManager: PackageManager): string {
  return `${packageManager === 'yarn@berry' ? 'yarn' : packageManager} run build`;
}

/**
 * AN APP INSIDE A MONOREPO: the file sits in the repository's root (the only place GitHub reads
 * workflows from), `installFolder` is the workspace's root and `appFolder` the app's, both relative
 * to the repository's root. Empty for a plain app, whose file is the one it always was.
 */
export function renderSherloWorkflow({
  packageManager,
  pinnedVersion,
  installFolder = '',
  appFolder = '',
  node,
  web,
}: {
  packageManager: PackageManager;
  pinnedVersion?: string;
  installFolder?: string;
  appFolder?: string;
  node?: NodeSetup;
  /** Set for a web app; `buildSite` adds the step that builds the site before Sherlo runs. */
  web?: { buildSite: boolean };
}): string {
  const cache = SETUP_NODE_CACHE[packageManager];
  const lockFile = LOCK_FILE[packageManager];
  const cacheLine = cache
    ? `\n          cache: ${cache}` +
      (installFolder && lockFile
        ? `\n          cache-dependency-path: ${installFolder}/${lockFile}`
        : '')
    : '';
  const installFolderLine = installFolder ? `\n        working-directory: ${installFolder}` : '';
  const appFolderLine = appFolder
    ? `\n          # The app's folder inside the repository.\n          working-directory: ${appFolder}`
    : '';
  const setup = packageManagerSetup(packageManager, pinnedVersion);
  // What a React Native app's file and a web app's file say differently; the rest is one text.
  const app = web
    ? {
        photographs: "your app's scenes in a browser",
        pullRequest:
          '  # Every pull request: its UI changes are reviewed next to the code that made them.',
        push: `  # Every push to the branch your pull requests merge into (see the job's \`if\` below), which
  # is your project's main branch. It catches a change that reached it without a pull request.`,
        job: `    name: Sherlo
    runs-on: ubuntu-latest`,
        buildStep: web.buildSite
          ? `
      - name: Build your site
        run: ${renderSiteBuildCommand(packageManager)}${appFolder ? `\n        working-directory: ${appFolder}` : ''}
`
          : '',
        inputs: appFolderLine && `\n        with:${appFolderLine}`,
      }
    : {
        photographs: "your app's Storybook stories on a device",
        pullRequest: `  # Every pull request: its UI changes are reviewed next to the code that made them. Sherlo works
  # out which stories the change can affect and photographs only those, so this run is quick.`,
        push: `  # Every push to the branch your pull requests merge into (see the job's \`if\` below): Sherlo
  # photographs every story there, because it is your project's main branch. It catches a change
  # that reached the branch without a pull request, and any story a pull request's run missed.`,
        job: `    name: Sherlo (\${{ matrix.platform }})
    # One job per platform: iOS builds only on macOS. The two jobs join into one test.
    strategy:
      fail-fast: false
      matrix:
        include:
          - platform: android
            runs-on: ubuntu-latest
          - platform: ios
            runs-on: macos-latest
    runs-on: \${{ matrix.runs-on }}`,
        buildStep: '',
        inputs: `\n        with:\n          platform: \${{ matrix.platform }}${appFolderLine}`,
      };
  return `# Sherlo visual tests, added by \`npx sherlo init\`.
#
# Sherlo photographs ${app.photographs} and shows what changed, for review.
# It needs no secret: once you click Connect GitHub in your Sherlo project's settings
# (https://app.sherlo.io), this job signs in through GitHub. Docs: https://sherlo.io/docs/integrations/github

name: Sherlo

on:
${app.pullRequest}
  pull_request:

${app.push}
  push:

jobs:
  sherlo:
    # THE BRANCH YOUR PULL REQUESTS MERGE INTO - your development branch, not the one you release
    # from. This is the repository's default branch; if most pull requests merge into another one
    # (for example \`dev\`), put its name here in place of github.event.repository.default_branch,
    # and set it as the main branch in your Sherlo project's settings too.
    if: github.event_name == 'pull_request' || github.ref_name == github.event.repository.default_branch
${app.job}
    # id-token lets the job sign in to Sherlo through GitHub, with no secret to save.
    permissions:
      contents: read
      id-token: write
    env:
      # Until GitHub is connected, Sherlo ends this job green with one notice instead of failing it.
      SHERLO_UNTIL_CONNECTED: notice
    steps:
      - uses: actions/checkout@v4
${setup.beforeNode}
      - uses: actions/setup-node@v4
        with:
          ${nodeVersionLine(node)}${cacheLine}
${setup.afterNode}
      - name: Install packages
        run: ${INSTALL_COMMAND[packageManager]}${installFolderLine}
${app.buildStep}
      - name: Run Sherlo
        uses: sherlo-io/sherlo@v3${app.inputs}
`;
}
