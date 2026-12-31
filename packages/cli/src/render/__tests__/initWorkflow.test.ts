/**
 * THE GITHUB WORKFLOW `sherlo init` WRITES runs the action this repository publishes the way the
 * action and the docs say it runs: one job per platform, a sign-in through GitHub with no secret,
 * and only the inputs `action.yml` declares - an undeclared one makes GitHub warn "Unexpected input".
 */
import fs from 'fs';
import path from 'path';
import { expect, it } from 'vitest';
import { renderSherloWorkflow } from '..';

const ACTION_FILE = path.resolve(__dirname, '..', '..', '..', '..', '..', 'action.yml');

/** The keys one YAML block holds, read from the lines indented one level under its key line. */
function keysUnder(lines: string[], keyLineIndex: number): string[] {
  const keyIndent = lines[keyLineIndex].search(/\S/);
  const blockEnd = lines.findIndex(
    (line, index) => index > keyLineIndex && line.trim() !== '' && line.search(/\S/) <= keyIndent
  );
  const block = lines.slice(keyLineIndex + 1, blockEnd === -1 ? undefined : blockEnd);
  const childIndent = Math.min(
    ...block.filter((line) => line.trim() !== '').map((line) => line.search(/\S/))
  );

  return block.flatMap((line) => {
    const key = /^\s*([\w-]+):/.exec(line);
    return key && line.search(/\S/) === childIndent ? [key[1]] : [];
  });
}

const workflow = renderSherloWorkflow({ packageManager: 'yarn' });

it('the workflow passes only inputs the action declares', () => {
  const action = fs.readFileSync(ACTION_FILE, 'utf8').split('\n');
  const declared = keysUnder(action, action.indexOf('inputs:'));
  expect(declared).toContain('platform');

  const lines = workflow.split('\n');
  const actionLine = lines.findIndex((line) => /uses: sherlo-io\/sherlo@/.test(line));
  const withLine = lines.findIndex((line, index) => index > actionLine && /^\s+with:$/.test(line));
  const passed = keysUnder(lines, withLine);

  expect(passed).not.toEqual([]);
  expect(passed.filter((input) => !declared.includes(input))).toEqual([]);
});

it('there is one job per platform', () => {
  expect(workflow).toMatch(/- platform: android\n\s+runner: ubuntu-latest/);
  expect(workflow).toMatch(/- platform: ios\n\s+runner: macos-latest/);
  expect(workflow).toContain('runs-on: ${{ matrix.runner }}');
  expect(workflow).toMatch(/with:\n\s+platform: \$\{\{ matrix\.platform \}\}/);
});

it('a web app gets one job with no platform', () => {
  const plain = renderSherloWorkflow({ packageManager: 'npm', web: { buildSite: false } });
  expect(plain).toContain('runs-on: ubuntu-latest');
  expect(plain).not.toMatch(/matrix|platform|with:\n\s+working-directory|run build/);
  expect(plain).toMatch(/uses: sherlo-io\/sherlo@v3\n$/);
  expect(plain).not.toContain('SHERLO_UNTIL_CONNECTED');
  expect(plain).not.toMatch(/Storybook|stories|device|iOS/);

  const nested = renderSherloWorkflow({
    packageManager: 'yarn@berry',
    appFolder: 'apps/web',
    web: { buildSite: true },
  });
  expect(nested).toMatch(/run: yarn run build\n\s+working-directory: apps\/web\n/);
  expect(nested).toMatch(
    /uses: sherlo-io\/sherlo@v3\n\s+with:\n\s+#.*\n\s+working-directory: apps\/web\n$/
  );
});

it('it asks for an ID token and uses no secrets', () => {
  expect(workflow).toMatch(/permissions:\n\s+contents: read\n\s+id-token: write\n/);
  expect(workflow).not.toContain('SHERLO_TOKEN');
  expect(workflow).not.toContain('secrets.');
});

it('ships the official npm workflow unchanged and fails on a missing connection', () => {
  const official = fs.readFileSync(
    path.join(path.dirname(ACTION_FILE), 'actions/sherlo.yml'),
    'utf8'
  );
  expect(renderSherloWorkflow({ packageManager: 'npm' })).toBe(official);
  expect(official).not.toContain('SHERLO_UNTIL_CONNECTED');
  expect(official).toContain('ready_for_review');
  expect(official).toContain('if: github.event.pull_request.draft != true');
});

it.each([
  ['release/mobile', 'release/mobile'],
  ['yes', "'yes'"],
  ['123', "'123'"],
  ["a'b", "'a''b'"],
  ['a+b', "'a\\+b'"],
])('filters pushes to %s', (defaultBranch, literal) => {
  expect(renderSherloWorkflow({ packageManager: 'npm', defaultBranch })).toContain(
    `branches: [${literal}]`
  );
});

it('each package manager installs from its lockfile', () => {
  const rows = [
    ['npm', 'npm ci', 'npm', false],
    ['yarn', 'yarn install --frozen-lockfile', 'yarn', false],
    ['yarn@berry', 'yarn install --immutable', null, true],
    ['pnpm', 'pnpm install --frozen-lockfile', 'pnpm', false],
    ['bun', 'bun install --frozen-lockfile', null, false],
  ] as const;

  for (const [packageManager, install, cache, corepack] of rows) {
    const text = renderSherloWorkflow({ packageManager });
    const installLine = /run: (.+)\n\n\s+- name: 🔍 Run Sherlo/.exec(text)?.[1];
    expect.soft(installLine, packageManager).toBe(install);
    expect.soft(/ cache: (\S+)/.exec(text)?.[1] ?? null, packageManager).toBe(cache);
    expect.soft(text.includes('corepack enable'), packageManager).toBe(corepack);
    expect.soft(text, packageManager).toMatch(/node-version: 'lts\/\*'\n/);
  }

  // GitHub's machines lack pnpm and Bun, set up before Node; corepack comes after it.
  const before = (packageManager: 'pnpm' | 'bun', action: string) => {
    const text = renderSherloWorkflow({ packageManager });
    expect(text.indexOf(action)).toBeGreaterThan(-1);
    expect(text.indexOf(action)).toBeLessThan(text.indexOf('actions/setup-node@'));
  };
  before('pnpm', 'pnpm/action-setup@');
  before('bun', 'oven-sh/setup-bun@');
  const berry = renderSherloWorkflow({ packageManager: 'yarn@berry' });
  expect(berry.indexOf('npm install --global corepack@latest')).toBeGreaterThan(
    berry.indexOf('actions/setup-node@')
  );

  // A version is pinned only when package.json names no package manager.
  expect(renderSherloWorkflow({ packageManager: 'pnpm' })).toMatch(
    /pnpm\/action-setup@v6\n\n\s+- name: 🔧 Set up Node.js\n\s+uses: actions\/setup-node@/
  );
  expect(renderSherloWorkflow({ packageManager: 'pnpm', pinnedVersion: '9.15.0' })).toMatch(
    /pnpm\/action-setup@v6\n\s+with:\n\s+version: 9\.15\.0\n/
  );
  expect(renderSherloWorkflow({ packageManager: 'bun', pinnedVersion: '1.3.9' })).toMatch(
    /oven-sh\/setup-bun@v2\n\s+with:\n\s+bun-version: 1\.3\.9\n/
  );

  // The app's own Node: its pin file, or the version package.json names.
  expect(renderSherloWorkflow({ packageManager: 'npm', node: { file: '.nvmrc' } })).toMatch(
    /node-version-file: \.nvmrc\n\s+cache: npm\n/
  );
  const named = renderSherloWorkflow({ packageManager: 'npm', node: { version: 20 } });
  expect(named).toMatch(/node-version: 20\n\s+cache: npm\n/);
  expect(named).not.toContain('node-version-file');
});

it('the workflow file imports nothing', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '..', 'initWorkflow.ts'), 'utf8');
  expect(source.split('\n').filter((line) => line.startsWith('import'))).toEqual([]);
});

it.each([
  ['pnpm', 'package_json_file'],
  ['bun', 'bun-version-file'],
] as const)('sets up %s from the nested workspace', (packageManager, key) => {
  const text = renderSherloWorkflow({
    packageManager,
    installFolder: 'mobile',
    appFolder: 'mobile/app',
  });
  expect(text).toContain(`${key}: mobile/package.json`);
  expect(text).toContain('working-directory: mobile\n');
  expect(text).toContain('working-directory: mobile/app\n');
});
