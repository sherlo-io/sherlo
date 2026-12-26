/**
 * What a release does around the publish, and which branches the SDK's workflows run on. Read from
 * the workflow files as text, with one step's script run against a stand-in npm; nothing here
 * reaches the network.
 */
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { namedStepsOf, workflowWithoutComments } from './workflowSteps';

const RELEASE_WORKFLOW = 'release-sherlo-packages.yml';
const SKIPPED_WHEN_ALPHA = /^\s+if: \$\{\{ github\.event\.inputs\.IS_ALPHA != 'true' \}\}\s*$/m;

function releaseSteps(workflowFile = RELEASE_WORKFLOW) {
  const steps = namedStepsOf(workflowFile);
  const positionOf = (stepName: string) => {
    const position = steps.findIndex((step) => step.name === stepName);
    expect(position, stepName).toBeGreaterThanOrEqual(0);
    return position;
  };
  const stepNamed = (stepName: string) => steps[positionOf(stepName)];
  return { steps, positionOf, stepNamed };
}

/**
 * Runs the script of the step that chooses the version, as an alpha, with a stand-in `npm` that holds
 * alpha.0 and alpha.1 of 3.1.0, and returns the RELEASE_VERSION the script hands to the later steps.
 */
function alphaVersionChosenFor(newVersionNumber: string): string | undefined {
  const lines = releaseSteps().stepNamed('Choose the version to publish').body.split('\n');
  const script = lines
    .slice(lines.findIndex((line) => line.trim() === 'run: |') + 1)
    .filter((line) => line.startsWith(' '.repeat(10)))
    .join('\n');
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'alpha-version-'));
  try {
    fs.writeFileSync(
      path.join(folder, 'npm'),
      '#!/bin/sh\necho \'["3.1.0-alpha.0","3.1.0-alpha.1"]\'\n',
      { mode: 0o755 }
    );
    const environmentFile = path.join(folder, 'env');
    // As GitHub starts it: without the setup of the person's own shell, which may put npm first.
    execFileSync('bash', ['--noprofile', '--norc', '-e', '-c', script], {
      env: {
        PATH: `${folder}${path.delimiter}${process.env.PATH}`,
        IS_ALPHA: 'true',
        NEW_VERSION_NUMBER: newVersionNumber,
        GITHUB_ENV: environmentFile,
        GITHUB_STEP_SUMMARY: path.join(folder, 'summary'),
      },
    });
    return fs.readFileSync(environmentFile, 'utf8').match(/^RELEASE_VERSION=(.*)$/m)?.[1];
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

/** The lines of a workflow's `on:` block, without comments. */
function triggersOf(workflowFile: string): string {
  const workflow = workflowWithoutComments(workflowFile);
  const start = workflow.search(/^on:\s*$/m);
  expect(start, workflowFile).toBeGreaterThanOrEqual(0);
  const rest = workflow.slice(start).split('\n').slice(1);
  const end = rest.findIndex((line) => /^\S/.test(line));
  return rest.slice(0, end === -1 ? rest.length : end).join('\n');
}

describe('what a release does around the publish', () => {
  it('a release refuses a ref that is not a release branch, before any other step', () => {
    const { steps } = releaseSteps();
    const guard = steps[0];
    expect(guard.body).toContain('GITHUB_REF_NAME');
    expect(guard.body).toContain('^release/r[0-9]+(\\.[0-9]+)?$');
    expect(guard.body).toContain('::error::');
    expect(guard.body).toContain('exit 1');
    // It applies to alpha and public alike.
    expect(guard.body).not.toMatch(/^\s+if:/m);
  });

  it("A release whose pinned core's source tree is on no commit of sherlo-runner's default branch or of a runner release branch stops before it commits anything", () => {
    const { steps, positionOf } = releaseSteps();
    const mergeCheckPosition = positionOf(
      "Check the pinned core's source tree is on its source's default branch or a release branch"
    );
    const mergeCheck = steps[mergeCheckPosition];
    expect(mergeCheck.body).toContain(
      '.sourceTree packages/react-native-storybook/sherlo-core.json'
    );
    expect(mergeCheck.body).toContain('repos/$CORE_SOURCE_REPO/commits?sha=');
    expect(mergeCheck.body).toContain('path=core');
    expect(mergeCheck.body).toContain('repos/$CORE_SOURCE_REPO/git/trees/');
    expect(mergeCheck.body).toContain('exit 1');
    expect(mergeCheck.body).toContain('CORE_SOURCE_REPO: ${{ secrets.CORE_SOURCE_REPO }}');

    // It reads the core's source repository with the bot's token, minted before it...
    expect(mergeCheck.body).toContain('GH_TOKEN: ${{ steps.github_app_token.outputs.token }}');
    expect(positionOf('Create GH App Token')).toBeLessThan(mergeCheckPosition);
    // ...on the checked-out pin, which only exists after the checkout...
    const checkoutPosition = steps.findIndex((step) => step.body.includes('actions/checkout'));
    expect(checkoutPosition).toBeLessThan(mergeCheckPosition);
    // ...looks on the default branch and on every release branch there...
    expect(mergeCheck.body).toContain('gh api repos/$CORE_SOURCE_REPO/branches --paginate');
    expect(mergeCheck.body).toContain('startswith("release/r")');
    expect(mergeCheck.body).toMatch(/for BRANCH in "\$DEFAULT_BRANCH" \$RELEASE_BRANCHES/);
    // ...and passes only a source tree that a commit changing `core` there holds, however that
    // commit was merged: the commit's own `core` tree entry is compared to the pin.
    expect(mergeCheck.body).toContain('select(.path == "core")');
    expect(mergeCheck.body).toContain('"$CORE_TREE" = "$SOURCE_TREE"');
    // The error names both places it looked.
    expect(mergeCheck.body).toMatch(/default branch \$DEFAULT_BRANCH or on a release\/r\* branch/);
    // Before anything is installed or committed.
    expect(mergeCheckPosition).toBeLessThan(positionOf('Install dependencies'));
    expect(mergeCheckPosition).toBeLessThan(positionOf('Commit and push version updates'));
  });

  it('a public release stops before it commits anything when main cannot move forward to it', () => {
    const { steps, positionOf, stepNamed } = releaseSteps();
    const mainCheck = stepNamed('Check main can move forward to the release');
    expect(mainCheck.body).toMatch(SKIPPED_WHEN_ALPHA);
    expect(mainCheck.body).toContain('git fetch origin main');
    expect(mainCheck.body).toContain('git merge-base --is-ancestor origin/main HEAD');
    expect(mainCheck.body).toContain('main cannot move forward to');
    expect(mainCheck.body).toContain('exit 1');
    // The checkout has the whole history, so the ancestry can be read.
    const checkout = steps.find((step) => step.body.includes('actions/checkout'));
    expect(checkout?.body).toContain('fetch-depth: 0');
    expect(positionOf('Check main can move forward to the release')).toBeLessThan(
      positionOf('Commit and push version updates')
    );
  });

  it('an alpha release publishes version-alpha.N under the alpha tag and leaves main, the git tags and the GitHub release alone', () => {
    const { steps, positionOf, stepNamed } = releaseSteps();
    // The version: one past the highest alpha of that version on npm, 0 when none.
    const versionPosition = positionOf('Choose the version to publish');
    const versionStep = steps[versionPosition];
    expect(versionStep.body).toContain('npm view "$PACKAGE" versions --json');
    expect(versionStep.body).toContain(
      'RELEASE_VERSION="$NEW_VERSION_NUMBER-alpha.$((HIGHEST + 1))"'
    );
    expect(versionStep.body).toContain('HIGHEST=-1');
    expect(versionStep.body).toContain('echo "RELEASE_VERSION=$RELEASE_VERSION" >> "$GITHUB_ENV"');
    expect(versionPosition).toBeLessThan(positionOf('Bump Version'));
    // Every step after it that an alpha runs uses that version, never the bare input.
    const runOnAlphaAfterIt = steps
      .slice(versionPosition + 1)
      .filter((step) => !SKIPPED_WHEN_ALPHA.test(step.body));
    for (const step of runOnAlphaAfterIt) {
      expect(step.body, step.name).not.toContain('NEW_VERSION_NUMBER');
    }
    expect(stepNamed('Bump Version').body).toContain('lerna version $RELEASE_VERSION');

    // Published under the alpha tag.
    expect(stepNamed('Publish to npm').body).toContain(
      "--dist-tag ${{ github.event.inputs.IS_ALPHA == 'true' && 'alpha' || 'latest' }}"
    );
    // Nothing that commits, tags, pushes or releases runs on an alpha.
    for (const stepName of [
      'Commit and push version updates',
      'Tag Commit',
      'Push the action release ref',
      'Move main forward to the release',
      'Create Release',
      'Wait for npm registry propagation',
      'Update lock files in examples and test directories',
      'Commit and push updated lock files',
      'Move main forward to the lockfile commit',
    ]) {
      expect(stepNamed(stepName).body, stepName).toMatch(SKIPPED_WHEN_ALPHA);
    }
    const pushesRunOnAlpha = steps
      .filter((step) => /git push|push: true|action-gh-release/.test(step.body))
      .filter((step) => !SKIPPED_WHEN_ALPHA.test(step.body))
      .map((step) => step.name);
    expect(pushesRunOnAlpha).toEqual([]);
  });

  it('an alpha handed a whole alpha version publishes exactly that version', () => {
    expect(alphaVersionChosenFor('3.1.0-alpha.2')).toBe('3.1.0-alpha.2');
  });

  it('an alpha handed a plain version takes the next free alpha number', () => {
    expect(alphaVersionChosenFor('3.1.0')).toBe('3.1.0-alpha.2');
  });

  it('a public release whose version npm already has skips the publish and carries on', () => {
    const { positionOf, stepNamed } = releaseSteps();
    const publish = stepNamed('Publish to npm').body;
    const sherloLookup = publish.indexOf('npm view "sherlo@$RELEASE_VERSION" version');
    const sdkLookup = publish.indexOf(
      'npm view "@sherlo/react-native-storybook@$RELEASE_VERSION" version'
    );
    expect(sherloLookup).toBeGreaterThanOrEqual(0);
    expect(sdkLookup).toBeGreaterThanOrEqual(0);
    expect(Math.max(sherloLookup, sdkLookup)).toBeLessThan(publish.indexOf('lerna publish'));
    // The skip is said in the step summary and ends the step well, so the rest of the release runs.
    expect(publish).toContain('$GITHUB_STEP_SUMMARY');
    expect(publish).toMatch(/GITHUB_STEP_SUMMARY"?\s*\n\s*exit 0/);
    // The key stamp and its restore stay around it.
    expect(positionOf("Stamp Sherlo's public key into the native loaders")).toBeLessThan(
      positionOf('Publish to npm')
    );
    expect(positionOf('Restore the native loaders to the test key')).toBeGreaterThan(
      positionOf('Publish to npm')
    );
  });

  it('a public release tags v and its version', () => {
    const { positionOf, stepNamed } = releaseSteps();
    const tag = stepNamed('Tag Commit').body;
    expect(tag).toMatch(SKIPPED_WHEN_ALPHA);
    expect(tag).toContain('git tag "v$RELEASE_VERSION"');
    expect(tag).toContain('git push origin "v$RELEASE_VERSION"');
    expect(tag).not.toMatch(
      /git tag "?\$(RELEASE_VERSION|NEW_VERSION_NUMBER)|inputs\.NEW_VERSION_NUMBER/
    );
    expect(positionOf('Tag Commit')).toBeGreaterThan(positionOf('Publish to npm'));
  });

  it('a second press of a public release whose tag already points at the release carries on', () => {
    const tag = releaseSteps().stepNamed('Tag Commit').body;
    // It reads the tag origin already has before it makes one.
    const lookup = tag.indexOf('git ls-remote --tags origin "refs/tags/v$RELEASE_VERSION"');
    expect(lookup).toBeGreaterThanOrEqual(0);
    expect(lookup).toBeLessThan(tag.indexOf('git tag "v$RELEASE_VERSION"'));
    expect(tag).toContain('RELEASE_COMMIT=$(git rev-parse HEAD)');
    // At the release commit: said in the step summary, and the step ends well.
    expect(tag).toContain('[ "$TAGGED_COMMIT" = "$RELEASE_COMMIT" ]');
    expect(tag).toMatch(/GITHUB_STEP_SUMMARY"?\s*\n\s*exit 0/);
    // Anywhere else: the release stops, naming both commits.
    expect(tag).toMatch(/\$TAGGED_COMMIT[^\n]*\$RELEASE_COMMIT[^\n]*>&2\s*\n\s*exit 1/);
  });

  it('a public release updates main and creates a GitHub release', () => {
    const { positionOf, stepNamed } = releaseSteps();
    const moveMain = stepNamed('Move main forward to the release').body;
    expect(moveMain).toMatch(SKIPPED_WHEN_ALPHA);
    expect(moveMain).toContain('git push origin HEAD:main');
    expect(positionOf('Move main forward to the release')).toBeGreaterThan(
      positionOf('Publish to npm')
    );
    // After the Action ref, which returns to the release branch when it is done.
    expect(positionOf('Move main forward to the release')).toBeGreaterThan(
      positionOf('Push the action release ref')
    );

    const release = stepNamed('Create Release').body;
    expect(release).toMatch(SKIPPED_WHEN_ALPHA);
    expect(release).toContain('tag_name: v${{ env.RELEASE_VERSION }}');
    // No notes: the release's notes are added after the publish.
    expect(release).not.toMatch(/^\s+body(_path)?:|generate_release_notes: true/m);
    expect(positionOf('Create Release')).toBeGreaterThan(positionOf('Publish to npm'));

    // The lockfile commit reaches main too.
    expect(stepNamed('Move main forward to the lockfile commit').body).toContain(
      'git push origin HEAD:main'
    );
    expect(positionOf('Move main forward to the lockfile commit')).toBeGreaterThan(
      positionOf('Commit and push updated lock files')
    );
  });
});

describe('which branches the SDK workflows run on', () => {
  it('release_to_dev starts only on a dispatch, never on a push', () => {
    const triggers = triggersOf('release_to_dev.yml');
    expect([...triggers.matchAll(/^ {2}(\w+):/gm)].map((match) => match[1])).toEqual([
      'workflow_dispatch',
    ]);
  });

  it('release_to_dev takes the inputs stage, commit, remove and before', () => {
    const triggers = triggersOf('release_to_dev.yml');
    const inputs = triggers.slice(triggers.search(/^ {4}inputs:/m));
    expect([...inputs.matchAll(/^ {6}(\w+):/gm)].map((match) => match[1])).toEqual([
      'stage',
      'commit',
      'remove',
      'before',
    ]);
    expect(inputs).toMatch(/^ {6}stage:[\s\S]*?default: dev\b/m);
    expect(inputs).toMatch(/^ {6}remove:[\s\S]*?default: false\b/m);
    expect(inputs).toMatch(/^ {6}before:[\s\S]*?default: '\{\}'/m);
    expect(inputs).not.toMatch(/required: true/);
  });

  it('release_to_dev checks out the commit it was handed', () => {
    expect(workflowWithoutComments('release_to_dev.yml')).toMatch(
      /uses: actions\/checkout@v4\n(?:.*\n)*?\s+ref: \$\{\{ inputs\.commit \|\| github\.sha \}\}/
    );
  });

  it('release_to_dev records a GitHub deployment after it publishes, inside the publish job', () => {
    const workflow = workflowWithoutComments('release_to_dev.yml');
    const jobs = workflow.slice(workflow.search(/^jobs:/m));
    expect(jobs.match(/^ {2}\w[\w-]*:\s*$/gm)).toEqual(['  release-to-dev:']);
    expect(workflow).toMatch(/^ {6}deployments: write$/m);
    const steps = namedStepsOf('release_to_dev.yml');
    const names = steps.map((step) => step.name);
    expect(names.indexOf('Record the GitHub deployment')).toBeGreaterThan(
      names.indexOf('Prepare and publish to GitHub Packages')
    );
    const record = steps[names.indexOf('Record the GitHub deployment')].body;
    for (const key of ['repo', 'commit', 'branch', 'deployedAt', 'run', 'version']) {
      expect(record).toContain(`${key}: $${key}`);
    }
    expect(record).toContain('environment: $stage');
    expect(record).toContain('github.ref_name');
  });

  it('release_to_dev handed remove marks its newest deployment of the stage inactive and publishes nothing', () => {
    const steps = namedStepsOf('release_to_dev.yml');
    const marking = steps.find((step) => step.name === 'Mark the newest deployment inactive');
    expect(marking?.body).toContain('if: inputs.remove');
    expect(marking?.body).toContain('"state":"inactive"');
    expect(steps[0].body).toContain('^ep[a-z0-9]{6}$');
    expect(steps[0].body).toContain('remove is refused for dev');
    for (const name of [
      'Set up Node.js',
      'Download Sherlo packages',
      'Install dependencies',
      'Build packages',
      'Prepare and publish to GitHub Packages',
      'Record the GitHub deployment',
    ]) {
      expect(steps.find((step) => step.name === name)?.body, name).toMatch(
        /^\s+if: (["'])!inputs\.remove\1$/m
      );
    }
  });

  it('a run of release_to_dev waits only for a run of its own stage', () => {
    expect(workflowWithoutComments('release_to_dev.yml')).toMatch(
      /^ {4}concurrency: release-to-dev-\$\{\{ inputs\.stage \|\| 'dev' \}\}$/m
    );
  });

  it('release_to_dev publishes under the npm tag of its own stage', () => {
    const publish = releaseSteps('release_to_dev.yml').stepNamed(
      'Prepare and publish to GitHub Packages'
    ).body;
    expect(publish).toContain('cd packages/cli && npm publish --tag "$STAGE"');
    expect(publish).toContain('npm publish --ignore-scripts --tag "$STAGE"');
    expect(publish).not.toContain('--tag dev');
  });

  it('release_to_dev states a time limit', () => {
    expect(workflowWithoutComments('release_to_dev.yml')).toMatch(/^ {4}timeout-minutes: 10$/m);
  });

  it('pr_checks runs on a pull request into dev, a release branch or an epic branch', () => {
    const triggers = triggersOf('pr_checks.yml');
    const pullRequest = triggers.slice(triggers.search(/^ {2}pull_request:/m));
    const branches = [
      ...pullRequest
        .slice(pullRequest.search(/^ {4}branches:/m))
        .split('\n')
        .slice(1)
        .join('\n')
        .matchAll(/^ {6}- (\S+)\s*$/gm),
    ].map((match) => match[1]);
    expect(branches).toEqual(['main', 'dev', 'release/**', 'epic/**']);
  });
});
