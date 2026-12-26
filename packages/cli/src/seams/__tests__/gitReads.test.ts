/**
 * What setup reads from git: the address of every remote, and what git knows of a folder that may
 * be gone from the project. Real git, in a temporary repository.
 */
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { liveSurroundings } from '../surroundings';

let folder: string;

beforeEach(() => {
  folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-git-reads-')));
  vi.stubEnv('GIT_CONFIG_GLOBAL', '/dev/null');
  vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1');
  // A temporary folder must never count as part of a repository around it.
  vi.stubEnv('GIT_CEILING_DIRECTORIES', path.dirname(folder));
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(folder, { recursive: true, force: true });
});

describe("the project's git", () => {
  it('each remote address is named once', async () => {
    // A folder that is no repository has no remote, and neither has a new one.
    expect(await liveSurroundings.readGitRemotes(folder)).toEqual([]);
    git('init', '-q');
    expect(await liveSurroundings.readGitRemotes(folder)).toEqual([]);

    git('remote', 'add', 'origin', 'git@github.com:acme/app.git');
    git('remote', 'add', 'mirror', 'https://gitlab.com/acme/app.git');
    git('remote', 'add', 'copy', 'git@github.com:acme/app.git');

    expect((await liveSurroundings.readGitRemotes(folder)).sort()).toEqual([
      'git@github.com:acme/app.git',
      'https://gitlab.com/acme/app.git',
    ]);
  });

  it("a folder's history says kept, deleted, never there or unknown", async () => {
    const historyOf = (name: string) => liveSurroundings.folderHistory(folder, name);
    expect(await historyOf('.rnstorybook')).toEqual({ held: 'unknown' });

    git('init', '-q');
    // A repository with no commit yet cannot be asked about its last one.
    expect(await historyOf('.rnstorybook')).toEqual({ held: 'unknown' });

    commitFolder('.rnstorybook');
    expect(await historyOf('.rnstorybook')).toEqual({ held: 'in-last-commit' });
    expect(await historyOf('.storybook')).toEqual({ held: 'never' });

    git('rm', '-rq', '.rnstorybook');
    commit('remove it');
    expect(await historyOf('.rnstorybook')).toEqual({
      held: 'deleted',
      commit: git('log', '-1', '--format=%h').trim(),
    });
  });

  it('a quote in a folder name stays one argument', async () => {
    git('init', '-q');
    const name = "it's; touch ran; 'x";
    commitFolder(name);

    expect(await liveSurroundings.folderHistory(folder, name)).toEqual({ held: 'in-last-commit' });
    expect(fs.existsSync(path.join(folder, 'ran'))).toBe(false);
  });
});

function git(...args: string[]): string {
  return execFileSync('git', args, { cwd: folder, encoding: 'utf8' });
}

function commit(message: string): void {
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-qm', message);
}

function commitFolder(name: string): void {
  fs.mkdirSync(path.join(folder, name));
  fs.writeFileSync(path.join(folder, name, 'main.js'), 'module.exports = {};\n');
  git('add', '-A');
  commit('add');
}
