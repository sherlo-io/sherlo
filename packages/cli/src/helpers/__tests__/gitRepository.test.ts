/**
 * WHAT A PUSH SAYS ABOUT THE REPOSITORY IT WAS RUN IN: the branch, the repository's name and main
 * branch, the commit and whether the tree is clean. The cases read real repositories on disk; where
 * only the environment or the origin address decides, git answers at once with no process. A git
 * host that hangs or fails is a fake git first on PATH, never the network.
 */
import { exec } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { findGitRoot, getDefaultBranch } from '..';
import runShellCommand from '../runShellCommand';
import { getGitInfo } from '../../seams';
import fakeGit from './support/fakeGit';
import type GitFixture from './support/gitFixture';
import {
  isolateEachCase,
  oneCommitRepository,
  ownRepository,
  shallowCloneOfBareOrigin,
  writeGitHubEvent,
} from './support/gitInfoRepositories';

vi.mock('child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof import('child_process')>();
  return { ...actual, exec: vi.fn(actual.exec) };
});

isolateEachCase();

/** One commit, `c1`, on main, with no remote. */
let oneCommit: GitFixture;
/** One commit on main, and an origin whose default branch the clone recorded as `develop`. */
let withOrigin: GitFixture;
/** A depth 1 clone of a bare origin, which records no default branch of its own. */
let shallow: GitFixture;
let removeShallow: () => void;

const removals: Array<() => void> = [];

beforeAll(() => {
  oneCommit = oneCommitRepository();

  withOrigin = oneCommitRepository();
  withOrigin.git(['remote', 'add', 'origin', 'https://example.invalid/placeholder.git']);
  withOrigin.git(['update-ref', 'refs/remotes/origin/develop', 'HEAD']);
  withOrigin.git(['symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/develop']);

  ({ clone: shallow, remove: removeShallow } = shallowCloneOfBareOrigin());
});

beforeEach(() => {
  // The refused history fetch of the shallow clone says so on every read.
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.mocked(exec).mockReset();
  vi.restoreAllMocks();
  while (removals.length) removals.pop()!();
});

afterAll(() => {
  oneCommit?.cleanup();
  withOrigin?.cleanup();
  removeShallow?.();
});

/** A git host that runs `onAsk` when asked for its branches. */
function fakeGitHost(onAsk: string): { envLog: string } {
  const { envLog, remove } = fakeGit('ls-remote', onAsk);
  removals.push(remove);
  return { envLog };
}

/** Git answers at once with what `answer` returns, with no process started. */
function answeringGit(answer: (command: string) => string): void {
  vi.mocked(exec).mockImplementation(((
    command: string,
    _options: unknown,
    done: (error: null, stdout: string, stderr: string) => void
  ) => {
    done(null, answer(command), '');
    return {};
  }) as unknown as typeof exec);
}

/**
 * Git answers for real the commands holding `part`, which are what the case reads, and at once
 * with nothing every other one.
 */
async function realGitOnlyFor(part: string): Promise<void> {
  const { exec: realExec } = await vi.importActual<typeof import('child_process')>('child_process');
  vi.mocked(exec).mockImplementation(((
    command: string,
    options: object,
    done: Parameters<typeof realExec>[2]
  ) => {
    if (command.includes(part)) return realExec(command, options, done);
    done!(null, '', '');
    return {};
  }) as unknown as typeof exec);
}

function folderWithoutGit(): string {
  const folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-no-git-')));
  removals.push(() => fs.rmSync(folder, { recursive: true, force: true }));
  return folder;
}

describe('what a push says about its repository', () => {
  it('the branch comes from the first source that names it', async () => {
    const branch = async (branchOverride?: string) =>
      (await getGitInfo(oneCommit.dir, { branchOverride })).branchName;
    // Each source, strongest first, with the branch it names.
    const sources: Array<[variable: string, value: string, named: string]> = [
      ['SHERLO_BRANCH', 'sherlo', 'sherlo'],
      ['BITRISE_GIT_BRANCH', 'bitrise', 'bitrise'],
      ['CIRCLE_BRANCH', 'circle', 'circle'],
      ['CI_COMMIT_REF_NAME', 'gitlab', 'gitlab'],
      ['CM_BRANCH', 'codemagic', 'codemagic'],
      ['SYSTEM_PULLREQUEST_SOURCEBRANCH', 'refs/heads/azure-pr', 'azure-pr'],
      ['BUILD_SOURCEBRANCH', 'refs/heads/azure', 'azure'],
      ['GITHUB_HEAD_REF', 'github-head', 'github-head'],
      ['GITHUB_REF_NAME', 'github-ref', 'github-ref'],
    ];
    for (const [variable, value] of sources) process.env[variable] = value;
    // What git itself would say, which every source above outranks.
    answeringGit((command) => (command.includes('--abbrev-ref') ? 'from-git' : ''));

    expect(await branch('from-the-flag')).toBe('from-the-flag');
    for (const [variable, , named] of sources) {
      expect(await branch()).toBe(named);
      delete process.env[variable];
    }
    // A CI placeholder names no branch, so git's own answer is read, from the real repository.
    process.env.SHERLO_BRANCH = 'merge';
    process.env.BUILD_SOURCEBRANCH = 'refs/heads/merge';
    process.env.GITHUB_REF_NAME = '42/merge';
    await realGitOnlyFor('--abbrev-ref');
    expect(await branch()).toBe('main');

    const detached = ownRepository();
    detached.detach(detached.commitFile('c1'));
    delete process.env.GITHUB_REF_NAME;
    expect((await getGitInfo(detached.dir)).branchName).toBe('HEAD');
  });

  it('the repository name is read from origin', async () => {
    const slugOf = async (address: string) => {
      answeringGit((command) => (command === 'git remote get-url origin' ? address : ''));
      return (await getGitInfo(oneCommit.dir)).repoSlug;
    };

    for (const address of [
      'https://github.com/acme/my-app.git',
      'git@github.com:acme/my-app.git',
      'git@gitlab.com:acme/my-app.git',
    ]) {
      expect(await slugOf(address)).toBe('acme/my-app');
    }
    expect(await slugOf('/local/path')).toBeUndefined();

    // A repository with no origin, read for real.
    await realGitOnlyFor('remote get-url');
    expect((await getGitInfo(oneCommit.dir)).repoSlug).toBeUndefined();
  });

  it('the default branch comes from the event, then the clone, then the host', async () => {
    // The step of the push's read that names it, without the rest of the read.
    const defaultBranch = (repository: GitFixture) =>
      getDefaultBranch(runShellCommand, repository.dir);

    const unreachable = oneCommit.shallowClone(1, 'main');
    removals.push(() => unreachable.cleanup());
    unreachable.git(['remote', 'set-url', 'origin', '/no-such-git-host']);
    // Some versions of git record it in such a clone and some do not.
    unreachable.git(['update-ref', '--no-deref', '-d', 'refs/remotes/origin/HEAD']);

    // No event: the clone's own record, else what the host answers, else nothing.
    expect(
      await Promise.all([withOrigin, shallow, oneCommit, unreachable].map(defaultBranch))
    ).toEqual(['develop', 'main', undefined, undefined]);

    process.env.GITHUB_EVENT_PATH = writeGitHubEvent({ pull_request: { head: { sha: 'abc' } } });
    expect(await defaultBranch(oneCommit)).toBeUndefined();

    process.env.GITHUB_EVENT_PATH = writeGitHubEvent({ repository: { default_branch: 'trunk' } });
    const info = await getGitInfo(withOrigin.dir);
    expect(info.defaultBranch).toBe('trunk');
    expect(info.branchName).toBe('main');
  });

  it('reads the default branch from the git host when the clone records no origin/HEAD', async () => {
    expect((await getGitInfo(shallow.dir)).defaultBranch).toBe('main');
  });

  it('asks the git host with terminal prompts off', async () => {
    const { envLog } = fakeGitHost(':');

    await getDefaultBranch(runShellCommand, shallow.dir);

    expect(fs.readFileSync(envLog, 'utf8').trim()).toBe('0|false');
  });

  it('gives up on the git host after 10 seconds and sends no default branch', async () => {
    fakeGitHost('exec sleep 30');
    // The limit runs on a clock a test cannot move: note the one the host is asked with, then
    // cut that wait short.
    const { exec: realExec } =
      await vi.importActual<typeof import('child_process')>('child_process');
    let limit: number | undefined;
    vi.mocked(exec).mockImplementation(((
      command: string,
      options: { timeout?: number },
      done: Parameters<typeof realExec>[2]
    ) => {
      if (!command.includes('ls-remote')) return realExec(command, options, done);
      limit = options.timeout;
      return realExec(command, { ...options, timeout: 200 }, done);
    }) as unknown as typeof exec);

    expect(await getDefaultBranch(runShellCommand, shallow.dir)).toBeUndefined();
    expect(limit).toBe(10_000);
  });

  it('is omitted when the git host does not answer', async () => {
    fakeGitHost('exit 128');

    expect(await getGitInfo(shallow.dir)).not.toHaveProperty('defaultBranch');
  });

  it('a plain repository gives branch, commit and clean state', async () => {
    const repository = ownRepository();
    const sha = repository.commitFile('initial commit');

    const info = await getGitInfo(repository.dir);

    expect(info).toMatchObject({
      branchName: 'main',
      commitHash: sha,
      commitName: 'initial commit',
      isDirty: false,
      isShallow: false,
    });
    // A first commit has no ancestry, and a checkout that is no merge has no pull request head.
    for (const field of [
      'parentCommitHashes',
      'ancestorCommitHashes',
      'perParentAncestorCommitHashes',
      'mergedParentCommitHashes',
      'prHeadCommitHash',
      'mergeBaseSha',
    ]) {
      expect(info).not.toHaveProperty(field);
    }

    repository.makeDirty();
    await realGitOnlyFor('git status');
    expect((await getGitInfo(repository.dir)).isDirty).toBe(true);
    vi.mocked(exec).mockReset();

    // A scheduled or manual run is no merge either; on a tag it sends the tag as the branch.
    process.env.GITHUB_HEAD_REF = '';
    for (const refName of ['main', 'v1.2.3']) {
      process.env.GITHUB_REF_NAME = refName;
      process.env.GITHUB_EVENT_PATH = writeGitHubEvent({
        repository: { default_branch: 'main' },
        inputs: {},
      });
      const run = await getGitInfo(oneCommit.dir);
      expect(run.branchName).toBe(refName);
      expect(run).not.toHaveProperty('mergeBaseSha');
      expect(run).not.toHaveProperty('prHeadCommitHash');
    }
  });

  it('files the run itself writes never make the repository dirty', async () => {
    const repository = ownRepository();
    const app = path.join(repository.dir, 'apps', 'shop');
    fs.mkdirSync(path.join(app, '.sherlo'), { recursive: true });
    fs.mkdirSync(path.join(app, '.rnstorybook'));
    repository.commitFile('list the stories', 'apps/shop/.rnstorybook/storybook.requires.js');
    await realGitOnlyFor('git status');

    repository.writeFile(
      'apps/shop/.sherlo/.gitignore',
      '*\n!.gitignore\n!/scenes/\n!/scenes/**\n'
    );
    repository.writeFile('apps/shop/.rnstorybook/storybook.requires.ts', 'new');
    repository.writeFile('apps/shop/.rnstorybook/storybook.requires.js', 'written again');
    expect((await getGitInfo(app)).isDirty).toBe(false);

    // A scene kept in `.sherlo` is the developer's own.
    fs.mkdirSync(path.join(app, '.sherlo', 'scenes', 'home'), { recursive: true });
    repository.writeFile('apps/shop/.sherlo/scenes/home/Home.scenes.tsx', 'new');
    expect((await getGitInfo(app)).isDirty).toBe(true);
    fs.rmSync(path.join(app, '.sherlo', 'scenes'), { recursive: true });

    // A change of the developer's still does, anywhere in the repository.
    repository.makeDirty();
    expect((await getGitInfo(app)).isDirty).toBe(true);
  });

  it('outside a repository or after a failed read the push goes on', async () => {
    const folder = folderWithoutGit();
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});

    expect(await getGitInfo(folder)).toEqual({
      commitName: 'unknown',
      commitHash: 'unknown',
      branchName: 'unknown',
    });

    expect(warned).toHaveBeenCalledTimes(1);
    const warning = warned.mock.calls[0].join(' ');
    expect(warning).toContain('not a git repository');
    // One line, with no stack and nothing about this machine.
    expect(warning.split('\n')).toHaveLength(1);
    expect(warning).not.toContain('    at ');
    expect(warning).not.toContain('node:child_process');
    expect(warning).not.toContain(folder);
  });

  it('the nearest git folder or file is the root', () => {
    const root = folderWithoutGit();
    const app = path.join(root, 'apps', 'mobile');
    fs.mkdirSync(app, { recursive: true });
    expect(findGitRoot(app)).toBeNull();

    fs.mkdirSync(path.join(root, '.git'));
    expect(findGitRoot(app)).toBe(root);

    // A worktree has a .git file.
    fs.writeFileSync(path.join(root, 'apps', '.git'), 'gitdir: elsewhere');
    expect(findGitRoot(app)).toBe(path.join(root, 'apps'));

    const top = path.parse(root).root;
    vi.spyOn(fs, 'existsSync').mockImplementation((file) => file === path.join(top, '.git'));
    expect(findGitRoot(app)).toBe(top);
  });
});
