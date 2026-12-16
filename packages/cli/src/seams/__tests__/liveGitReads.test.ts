/**
 * WHAT THE LIVE SURROUNDINGS READ FROM GIT for setup: the fetch address of every remote, and what
 * git knows of a folder gone from the project. The shell runner is mocked at its leaf, so each
 * answer is the text git prints and no git runs.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { liveSurroundings } from '../surroundings';

const shell = vi.hoisted(() => ({
  commands: [] as string[],
  timeLimits: [] as (number | undefined)[],
  answers: {} as Record<string, string | Error>,
}));

vi.mock('../../helpers/runShellCommand/executeCommand', () => ({
  default: async ({ command, timeoutMs }: { command: string; timeoutMs?: number }) => {
    shell.commands.push(command);
    shell.timeLimits.push(timeoutMs);
    const answer = Object.entries(shell.answers).find(([start]) => command.startsWith(start))?.[1];
    if (answer instanceof Error) throw answer;
    return answer ?? '';
  },
}));

beforeEach(() => {
  shell.commands = [];
  shell.timeLimits = [];
  shell.answers = {};
});

describe('the remotes the live surroundings read', () => {
  it('names the fetch address of every remote once, whatever the remote is called', async () => {
    shell.answers['git remote -v'] = [
      'origin\tgit@github.com:acme/app.git (fetch)',
      'origin\tgit@github.com:acme/app.git (push)',
      'mirror\thttps://gitlab.com/acme/app.git (fetch)',
      'mirror\thttps://gitlab.com/acme/app.git (push)',
    ].join('\n');

    expect(await liveSurroundings.readGitRemotes('/app')).toEqual([
      'git@github.com:acme/app.git',
      'https://gitlab.com/acme/app.git',
    ]);
    expect(shell.timeLimits.every((limit) => typeof limit === 'number')).toBe(true);
  });

  it('answers none for a repository with no remote and for a read that fails', async () => {
    expect(await liveSurroundings.readGitRemotes('/app')).toEqual([]);

    shell.answers['git remote -v'] = new Error('fatal: not a git repository');
    expect(await liveSurroundings.readGitRemotes('/app')).toEqual([]);
  });
});

describe('what the live surroundings know of a folder gone from the project', () => {
  it('says the last commit still holds a folder that git lists in HEAD', async () => {
    shell.answers['git ls-tree HEAD'] = '040000 tree 1a2b\t.rnstorybook';

    expect(await liveSurroundings.folderHistory('/app', '.rnstorybook')).toEqual({
      held: 'in-last-commit',
    });
    expect(shell.commands).toContain("git ls-tree HEAD -- '.rnstorybook'");
  });

  it('names the commit that deleted a folder the last commit no longer holds', async () => {
    shell.answers['git log'] = 'abc1234';

    expect(await liveSurroundings.folderHistory('/app', '.rnstorybook')).toEqual({
      held: 'deleted',
      commit: 'abc1234',
    });
  });

  it('says git never held a folder its history never named', async () => {
    expect(await liveSurroundings.folderHistory('/app', '.rnstorybook')).toEqual({
      held: 'never',
    });
  });

  it('knows nothing of a folder outside a repository, or when a git read fails', async () => {
    shell.answers['git rev-parse'] = new Error('fatal: not a git repository');
    expect(await liveSurroundings.folderHistory('/app', '.rnstorybook')).toEqual({
      held: 'unknown',
    });

    shell.answers = { 'git log': new Error('git failed') };
    expect(await liveSurroundings.folderHistory('/app', '.rnstorybook')).toEqual({
      held: 'unknown',
    });
  });

  it("keeps a quote in a folder's name inside its argument", async () => {
    await liveSurroundings.folderHistory('/app', "it's");

    expect(shell.commands).toContain("git ls-tree HEAD -- 'it'\\''s'");
  });
});
