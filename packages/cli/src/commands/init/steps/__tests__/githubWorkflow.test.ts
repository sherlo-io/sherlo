import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GITHUB_WORKFLOW_PATH } from '../../../../render/initWorkflow';
import githubWorkflow, { findGithubWorkflowPlace } from '../githubWorkflow';

let root: string;
let remotes: string[];
let sshHostNames: Record<string, string>;

vi.mock('../../../../helpers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../helpers')>()),
  getCwd: () => root,
}));

vi.mock('../../requirements/findPackageJsonPaths', () => ({
  default: async () => ({ current: path.join(root, 'package.json'), monorepoRoot: null }),
}));

vi.mock('../../../../seams/surroundings', () => ({
  surroundings: () => ({ readGitRemotes: async () => remotes }),
}));

// ssh that does not answer, or knows no such host, gives null.
vi.mock('../../../../seams/workstation', () => ({
  workstation: () => ({ readSshHostName: async (host: string) => sshHostNames[host] ?? null }),
}));

/** THE GITHUB WORKFLOW SETUP WRITES. Test outlines without bodies yet. */
describe('the GitHub workflow setup writes', () => {
  it.todo('writes the workflow when the remote is on github.com or there is none');
  it.todo('writes the workflow on GitHub even when the project runs another CI');
  it.todo('leaves an existing workflow file as it is');
  it.todo('adds no workflow when the code lives on another host');
  it.todo('a skipped workflow prints one line saying the code is not on GitHub');
  it.todo(
    'until GitHub is connected, the workflow ends green with one notice saying where to connect it'
  );
});

/**
 * WHERE THE CODE LIVES IS TOLD FROM EACH REMOTE, and an unknown never skips the workflow.
 * Setup storyline redundancy, 28 Nov 2026 (D10): the storylines "Set up when ssh does not answer" and
 * "Set up an app with no remote" were cut; "Set up through an SSH host nickname" stands for their path,
 * and this holds what each remote decides.
 */
describe('where the GitHub workflow goes', () => {
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-github-workflow-'));
    fs.mkdirSync(path.join(root, '.git'));
    fs.writeFileSync(path.join(root, 'package.json'), '{}');
    fs.writeFileSync(path.join(root, 'package-lock.json'), '{}');
    remotes = [];
    sshHostNames = {};
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(root, { recursive: true, force: true });
  });

  /** The workflow setup writes from the place it decided, and the lines it prints. */
  async function runTheStep(): Promise<{ written: boolean; printed: string }> {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await githubWorkflow(await findGithubWorkflowPlace());
    return {
      written: fs.existsSync(path.join(root, GITHUB_WORKFLOW_PATH)),
      printed: log.mock.calls.map((call) => String(call[0])).join('\n'),
    };
  }

  it('writes the workflow in the repository root when the app has no remote yet', async () => {
    expect(await findGithubWorkflowPlace()).toEqual({
      workflowFile: path.join(root, GITHUB_WORKFLOW_PATH),
      repositoryRoot: root,
      workspaceRoot: root,
    });
    const { written, printed } = await runTheStep();
    expect(written).toBe(true);
    expect(printed).toContain(GITHUB_WORKFLOW_PATH);
  });

  it('writes the workflow when ssh does not say where an SSH host nickname points', async () => {
    remotes = ['git@github-work:acme/app.git'];
    expect(await findGithubWorkflowPlace()).not.toBeNull();
    expect((await runTheStep()).written).toBe(true);
  });

  it('writes the workflow when ssh names GitHub behind the nickname, and adds none when it names another host', async () => {
    remotes = ['git@github-work:acme/app.git'];
    sshHostNames = { 'github-work': 'github.com' };
    expect(await findGithubWorkflowPlace()).not.toBeNull();

    sshHostNames = { 'github-work': 'gitlab.com' };
    expect(await findGithubWorkflowPlace()).toBeNull();
    const { written, printed } = await runTheStep();
    expect(written).toBe(false);
    expect(printed).not.toContain(GITHUB_WORKFLOW_PATH);
  });
});
