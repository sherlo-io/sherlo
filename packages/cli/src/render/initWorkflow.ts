/** Adapt the official workflow for the project without reformatting the YAML. */
// Generated from actions/sherlo.yml by yarn workflow:sync
const TEMPLATE = `name: Sherlo

# Connect GitHub in your Sherlo project settings (no secrets required)
# https://sherlo.io/docs/integrations/github

on:
  # Test new and updated pull requests
  pull_request:
    types: [opened, synchronize, reopened, ready_for_review]

  # Test changes pushed to the default branch
  push:
    branches: [main]

  # Run manually from the Actions tab
  workflow_dispatch:

# Allow Sherlo to read the repository and sign in through GitHub
permissions:
  contents: read
  id-token: write

jobs:
  sherlo:
    name: Sherlo (\${{ matrix.platform }})
    runs-on: \${{ matrix.runner }}

    # Skip draft pull requests
    if: github.event.pull_request.draft != true

    strategy:
      # Report failures on both platforms in a single run
      fail-fast: false

      # Both platforms contribute to a single visual test
      matrix:
        include:
          - platform: android
            runner: ubuntu-latest

          - platform: ios
            runner: macos-latest

    steps:
      - name: 📦 Check out code
        uses: actions/checkout@v7

      - name: 🔧 Set up Node.js
        uses: actions/setup-node@v7
        with:
          node-version: 'lts/*'
          cache: npm

      - name: 📥 Install dependencies
        run: npm ci

      - name: 🔍 Run Sherlo
        uses: sherlo-io/sherlo@v3
        with:
          platform: \${{ matrix.platform }}
`;
// End generated workflow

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
function packageManagerSetup(
  packageManager: PackageManager,
  installFolder: string,
  pinnedVersion?: string
) {
  const versionInput = (name: string, manifestKey: string) => {
    const inputs = [];
    if (pinnedVersion) inputs.push(`${name}: ${pinnedVersion}`);
    if (installFolder && (!pinnedVersion || packageManager === 'pnpm')) {
      inputs.push(`${manifestKey}: ${installFolder}/package.json`);
    }
    return inputs.length ? '\n        with:\n          ' + inputs.join('\n          ') : '';
  };

  switch (packageManager) {
    case 'pnpm':
      return {
        beforeNode: `\n      - uses: pnpm/action-setup@v6${versionInput('version', 'package_json_file')}\n`,
        afterNode: '',
      };
    case 'bun':
      return {
        beforeNode: `\n      - uses: oven-sh/setup-bun@v2${versionInput('bun-version', 'bun-version-file')}\n`,
        afterNode: '',
      };
    case 'yarn@berry':
      return {
        beforeNode: '',
        afterNode:
          '\n      # Use the Yarn version specified in package.json\n' +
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
 * a version read from package.json (volta, devEngines, or the newest LTS inside engines.node). An app
 * that names none uses the template's LTS version.
 */
export type NodeSetup =
  | { file: string; version?: never }
  | { version: number | string; file?: never };

/** The setup-node line that picks the Node, from what the app names. */
function nodeVersionLine(node: NodeSetup): string {
  if (node.file) return `node-version-file: ${node.file}`;
  return `node-version: ${node.version}`;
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
  defaultBranch = 'main',
  installFolder = '',
  appFolder = '',
  node,
  web,
}: {
  packageManager: PackageManager;
  pinnedVersion?: string;
  defaultBranch?: string;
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
    ? `\n          # The app's folder inside the repository\n          working-directory: ${appFolder}`
    : '';
  const setup = packageManagerSetup(packageManager, installFolder, pinnedVersion);
  // Match only the original template, never text inserted from a project's paths or branch.
  const edits: [string | RegExp, string][] = [];
  if (defaultBranch !== 'main') {
    // GitHub interprets + as a pattern operator. Quote YAML flow syntax and numeric names.
    const literal = defaultBranch.replace(/^[!]|[+]/g, '\\$&');
    const branch =
      /^[a-zA-Z_][\w./-]*$/.test(literal) && !/^(true|false|null|yes|no|on|off)$/i.test(literal)
        ? literal
        : "'" + literal.replaceAll("'", "''") + "'";
    edits.push(['branches: [main]', `branches: [${branch}]`]);
  }
  if (web) {
    edits.push(
      ['name: Sherlo (${{ matrix.platform }})', 'name: Sherlo'],
      ['runs-on: ${{ matrix.runner }}', 'runs-on: ubuntu-latest'],
      [/ {4}strategy:\n[\s\S]*?(?= {4}steps:)/, ''],
      [
        '\n        with:\n          platform: ${{ matrix.platform }}',
        appFolderLine ? '\n        with:' + appFolderLine : '',
      ]
    );
  } else if (appFolderLine) {
    edits.push([
      'platform: ${{ matrix.platform }}',
      'platform: ${{ matrix.platform }}' + appFolderLine,
    ]);
  }
  if (packageManager !== 'npm' || installFolder || web?.buildSite) {
    const build = web?.buildSite
      ? `\n\n      - name: Build your site\n        run: ${renderSiteBuildCommand(packageManager)}${appFolder ? '\n        working-directory: ' + appFolder : ''}`
      : '';
    edits.push([
      'run: npm ci',
      'run: ' + INSTALL_COMMAND[packageManager] + installFolderLine + build,
    ]);
  }
  if (node) edits.push(["node-version: 'lts/*'", nodeVersionLine(node)]);
  if (packageManager !== 'npm' || installFolder) edits.push(['\n          cache: npm', cacheLine]);
  if (setup.beforeNode) {
    edits.push([
      '\n      - name: 🔧 Set up Node.js',
      setup.beforeNode + '\n      - name: 🔧 Set up Node.js',
    ]);
  }
  if (setup.afterNode) {
    edits.push([
      '\n      - name: 📥 Install dependencies',
      setup.afterNode + '\n      - name: 📥 Install dependencies',
    ]);
  }

  const changes = edits.map(([anchor, replacement]) => {
    const matched = typeof anchor === 'string' ? anchor : TEMPLATE.match(anchor)?.[0];
    const index = matched ? TEMPLATE.indexOf(matched) : -1;
    if (index < 0 || !matched) throw new Error(`Missing Sherlo workflow template field: ${anchor}`);
    return { index, length: matched.length, replacement };
  });
  // Apply edits backwards so offsets stay valid even when the replacement changes length.
  return changes
    .sort((a, b) => b.index - a.index)
    .reduce(
      (text, { index, length, replacement }) =>
        text.slice(0, index) + replacement + text.slice(index + length),
      TEMPLATE
    );
}
