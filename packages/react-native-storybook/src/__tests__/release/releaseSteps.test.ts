/**
 * What a release does around the publish. The release workflow's own step scripts run with bash in
 * a temporary folder, with stand-ins for git, npm, npx and gh first on PATH, so nothing reaches the
 * network. Which steps run, and in what order, is read from the workflow as text.
 */
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { namedStepsOf } from '../workflowSteps';

const SDK_ROOT = path.resolve(__dirname, '../../..');
const REPOSITORY_ROOT = path.resolve(SDK_ROOT, '../..');

const steps = namedStepsOf('release-sherlo-packages.yml');

function positionOf(stepName: string): number {
  const position = steps.findIndex((step) => step.name === stepName);
  expect(position, stepName).toBeGreaterThanOrEqual(0);
  return position;
}

const bodyOf = (stepName: string) => steps[positionOf(stepName)].body;

const SKIPPED_WHEN_ALPHA = /^\s+if: \$\{\{ github\.event\.inputs\.IS_ALPHA != 'true' \}\}\s*$/m;

/** The script under a step's `run: |`, with each GitHub expression replaced by its value. */
function scriptOf(stepName: string, expressions: Record<string, string> = {}): string {
  const lines = bodyOf(stepName).split('\n');
  const start = lines.findIndex((line) => line.trim() === 'run: |');
  expect(start, stepName).toBeGreaterThanOrEqual(0);
  const script = lines.slice(start + 1);
  const end = script.findIndex((line) => line.trim() !== '' && !line.startsWith(' '.repeat(10)));
  return script
    .slice(0, end === -1 ? script.length : end)
    .join('\n')
    .replace(/\$\{\{\s*(.*?)\s*\}\}/g, (_match, expression: string) => {
      expect(Object.keys(expressions), stepName).toContain(expression);
      return expressions[expression];
    });
}

const temporaryFolders: string[] = [];
afterAll(() => {
  for (const folder of temporaryFolders) fs.rmSync(folder, { recursive: true, force: true });
});

const STAND_INS = {
  git: `case "$1" in
  merge-base) exit "\${MAIN_IS_ANCESTOR_STATUS:-0}" ;;
esac`,
  npm: `case "$3" in
  versions) echo "\${NPM_VERSIONS:-[]}" ;;
  version) case " $NPM_HAS " in *" $2 "*) echo found ;; *) exit 1 ;; esac ;;
esac`,
  npx: `echo "npx $*" >> calls`,
  gh: `case "$2" in
  */branches) echo release/r1 ;;
  *'commits?sha=release/r1&'*) echo merged-commit ;;
  *'commits?sha='*) ;;
  */git/trees/merged-commit) echo "$MERGED_CORE_TREE" ;;
  *) echo main ;;
esac`,
};

function temporaryFolder(): string {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'release-step-'));
  temporaryFolders.push(folder);
  return folder;
}

// Written once: macOS checks every new program the first time it starts.
const standInFolder = temporaryFolder();
for (const [name, script] of Object.entries(STAND_INS)) {
  fs.writeFileSync(path.join(standInFolder, name), `#!/bin/sh\n${script}\n`, { mode: 0o755 });
}

/** Runs a step's script as GitHub does, without the setup of the person's own shell. */
function runStep(
  stepName: string,
  env: Record<string, string>,
  expressions?: Record<string, string>
) {
  const folder = temporaryFolder();
  const pinFolder = path.join(folder, 'packages/react-native-storybook');
  fs.mkdirSync(pinFolder, { recursive: true });
  fs.writeFileSync(path.join(pinFolder, 'sherlo-core.json'), '{ "sourceTree": "pinned-tree" }');

  const { status } = spawnSync(
    'bash',
    ['--noprofile', '--norc', '-e', '-c', scriptOf(stepName, expressions)],
    {
      cwd: folder,
      env: {
        PATH: `${standInFolder}${path.delimiter}${process.env.PATH}`,
        GITHUB_ENV: path.join(folder, 'environment'),
        GITHUB_STEP_SUMMARY: path.join(folder, 'summary'),
        ...env,
      },
    }
  );
  const written = (name: string) => {
    const file = path.join(folder, name);
    return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  };
  return {
    status,
    calls: written('calls').split('\n').filter(Boolean),
    summary: written('summary'),
    releaseVersion: written('environment').match(/^RELEASE_VERSION=(.*)$/m)?.[1],
  };
}

function publish(isAlpha: boolean, npmHas: string[]) {
  return runStep(
    'Publish to npm',
    { RELEASE_VERSION: '3.1.0', NPM_HAS: npmHas.join(' ') },
    {
      "github.event.inputs.IS_ALPHA == 'true' && 'alpha' || 'latest'": isAlpha ? 'alpha' : 'latest',
    }
  );
}

describe('a release', () => {
  it('a release stops before it commits on a wrong ref, no key, a core source on no release branch or a main that cannot move', () => {
    const branchCheck = 'Check the release runs on a release branch';
    const keyCheck = "Check Sherlo's public key is set";
    const coreCheck =
      "Check the pinned core's source tree is on its source's default branch or a release branch";
    const mainCheck = 'Check main can move forward to the release';

    const statusOnRef = (ref: string) => runStep(branchCheck, { GITHUB_REF_NAME: ref }).status;
    expect(['release/r5', 'release/r5.1'].map(statusOnRef)).toEqual([0, 0]);
    expect(['dev', 'main', 'epic/release/r5', 'release/5'].map(statusOnRef)).toEqual([1, 1, 1, 1]);

    expect(runStep(keyCheck, { SHERLO_CORE_PUBLIC_KEY: '' }).status).toBe(1);
    expect(runStep(keyCheck, { SHERLO_CORE_PUBLIC_KEY: 'key' }).status).toBe(0);
    expect(bodyOf(keyCheck)).toContain(
      'SHERLO_CORE_PUBLIC_KEY: ${{ vars.SHERLO_CORE_PUBLIC_KEY }}'
    );

    const coreStatus = (repository: string, mergedTree: string) =>
      runStep(coreCheck, { CORE_SOURCE_REPO: repository, MERGED_CORE_TREE: mergedTree }).status;
    expect(coreStatus('owner/source', 'pinned-tree')).toBe(0);
    expect(coreStatus('owner/source', 'another-tree')).toBe(1);
    expect(coreStatus('', 'pinned-tree')).toBe(1);

    expect(runStep(mainCheck, {}).status).toBe(0);
    expect(runStep(mainCheck, { MAIN_IS_ANCESTOR_STATUS: '1' }).status).toBe(1);
    expect(bodyOf(mainCheck)).toMatch(SKIPPED_WHEN_ALPHA);

    // The branch check is the first step, and every check is done before anything is committed.
    expect(positionOf(branchCheck)).toBe(0);
    expect(bodyOf(branchCheck)).not.toMatch(/^\s+if:/m);
    expect(positionOf(keyCheck)).toBeLessThan(positionOf('Install dependencies'));
    expect(positionOf(coreCheck)).toBeLessThan(positionOf('Install dependencies'));
    for (const check of [keyCheck, coreCheck, mainCheck]) {
      expect(positionOf(check), check).toBeLessThan(positionOf('Commit and push version updates'));
    }
  });

  it('an alpha release takes the next free number or the exact one, tags alpha only, and leaves main and git tags alone', () => {
    const chosenFor = (newVersionNumber: string, published: string[]) =>
      runStep('Choose the version to publish', {
        IS_ALPHA: 'true',
        NEW_VERSION_NUMBER: newVersionNumber,
        NPM_VERSIONS: JSON.stringify(published),
      }).releaseVersion;
    const published = ['3.0.0-alpha.7', '3.1.0-alpha.0', '3.1.0-alpha.1'];
    expect(chosenFor('3.1.0', published)).toBe('3.1.0-alpha.2');
    expect(chosenFor('3.1.0', [])).toBe('3.1.0-alpha.0');
    expect(chosenFor('3.1.0-alpha.1', published)).toBe('3.1.0-alpha.1');

    expect(publish(true, []).calls).toEqual([
      'npx lerna publish from-package --no-private --yes --dist-tag alpha',
    ]);

    // Every later step an alpha runs takes the chosen version, and none of them writes to git or
    // makes a GitHub release.
    const stepsOfAnAlpha = steps.filter((step) => !SKIPPED_WHEN_ALPHA.test(step.body));
    for (const step of stepsOfAnAlpha) {
      expect(step.body, step.name).not.toMatch(/git push|git tag|push: true|action-gh-release/);
      if (positionOf(step.name) > positionOf('Choose the version to publish')) {
        expect(step.body, step.name).not.toContain('NEW_VERSION_NUMBER');
      }
    }
    expect(positionOf('Choose the version to publish')).toBeLessThan(positionOf('Bump Version'));
    expect(bodyOf('Bump Version')).toContain('lerna version $RELEASE_VERSION');
  });

  it('publishes the bundled CLI under both tags and keeps main on the source commit', () => {
    const cwd = temporaryFolder();
    const env = {
      ...process.env,
      GITHUB_STEP_SUMMARY: path.join(cwd, 'summary'),
      RELEASE_VERSION: '3.1.0',
    };
    const git = (...args: string[]) => {
      const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
      expect(result.status, result.stderr).toBe(0);
      return result.stdout.trim();
    };
    const publishAction = () =>
      spawnSync('bash', ['-e', '-c', scriptOf('Tag Commit')], { cwd, env, encoding: 'utf8' });
    git('init', '-b', 'release/r3');
    git('config', 'user.name', 'Test');
    git('config', 'user.email', 'test@example.com');
    git('init', '--bare', 'remote.git');
    git('remote', 'add', 'origin', './remote.git');
    const cli = 'actions/carried-cli/node_modules/sherlo/cli.js';
    fs.mkdirSync(path.join(cwd, 'scripts'));
    fs.writeFileSync(
      path.join(cwd, 'scripts/build-carried-cli.sh'),
      `#!/bin/bash
mkdir -p "$(dirname ${cli})"
echo "$1" > ${cli}
`,
      { mode: 0o755 }
    );
    git('commit', '--allow-empty', '-m', 'source');
    const source = git('rev-parse', 'HEAD');
    const first = publishAction();
    expect(first.status, first.stderr).toBe(0);
    const remote = (ref: string) => git('--git-dir=remote.git', 'rev-parse', ref);
    const action = remote('v3.1.0');
    expect(remote('v3')).toBe(action);
    expect(remote('action-release/v3')).toBe(action);
    expect(git('show', action + ':' + cli)).toBe('3.1.0');
    expect(git('rev-parse', 'HEAD')).toBe(source);
    expect(git('branch', '--show-current')).toBe('release/r3');
    expect(publishAction().status).toBe(0);
    expect(remote('v3.1.0')).toBe(action);
    git('commit', '--allow-empty', '-m', 'different source');
    expect(publishAction().status).toBe(1);
    expect(remote('v3')).toBe(action);
    env.RELEASE_VERSION = '3.1.1';
    expect(publishAction().status).toBe(0);
    expect(remote('v3')).toBe(remote('v3.1.1'));
    expect(remote('v3.1.0')).toBe(action);
  });

  it('a public release publishes once, and a second press carries on', () => {
    const bothPackages = ['sherlo@3.1.0', '@sherlo/react-native-storybook@3.1.0'];
    const publishCall = 'npx lerna publish from-package --no-private --yes --dist-tag latest';
    expect(publish(false, []).calls).toEqual([publishCall]);
    expect(publish(false, bothPackages.slice(0, 1)).calls).toEqual([publishCall]);
    const secondPublish = publish(false, bothPackages);
    expect(secondPublish).toMatchObject({ status: 0, calls: [] });
    expect(secondPublish.summary).toContain('the publish is skipped');

    // After the publish: the tag, main and the GitHub release, whose notes are added later.
    for (const stepName of ['Tag Commit', 'Move main forward to the release', 'Create Release']) {
      expect(positionOf(stepName), stepName).toBeGreaterThan(positionOf('Publish to npm'));
      expect(bodyOf(stepName), stepName).toMatch(SKIPPED_WHEN_ALPHA);
    }
    expect(bodyOf('Move main forward to the release')).toContain('git push origin HEAD:main');
    expect(bodyOf('Create Release')).toContain('tag_name: v${{ env.RELEASE_VERSION }}');
    expect(bodyOf('Create Release')).not.toMatch(/^\s+body(_path)?:|generate_release_notes: true/m);

    // Sherlo's public key is in the native loaders for the publish only, and never committed.
    const stamp = "Stamp Sherlo's public key into the native loaders";
    expect(bodyOf(stamp)).toContain("SHERLO_PUBLIC_RELEASE: 'true'");
    expect(bodyOf(stamp)).not.toContain('IS_ALPHA');
    expect(positionOf(stamp)).toBeGreaterThan(positionOf('Commit and push version updates'));
    expect(positionOf(stamp)).toBeLessThan(positionOf('Publish to npm'));
    expect(positionOf('Restore the native loaders to the test key')).toBeGreaterThan(
      positionOf('Publish to npm')
    );
  });

  it('the native version files, the JavaScript version and the package version agree', () => {
    const versionIn = (file: string, key = 'version'): string =>
      JSON.parse(fs.readFileSync(path.resolve(REPOSITORY_ROOT, file), 'utf8'))[key];
    const released = versionIn('lerna.json');
    const sdk = (file: string) => path.join(SDK_ROOT, file);

    for (const folder of fs.readdirSync(path.join(REPOSITORY_ROOT, 'packages'))) {
      const packageJson = path.join(REPOSITORY_ROOT, 'packages', folder, 'package.json');
      if (fs.existsSync(packageJson)) expect(versionIn(packageJson), folder).toBe(released);
    }
    expect(versionIn(sdk('src/sdk-compatibility.json'), 'JS_MODULE_VERSION')).toBe(released);
    expect(versionIn(sdk('android/src/main/assets/sherlo.json'))).toBe(released);
    expect(versionIn(sdk('ios/Resources/assets/sherlo.json'))).toBe(released);
  });
});
