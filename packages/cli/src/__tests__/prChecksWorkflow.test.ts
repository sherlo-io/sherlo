import * as fs from 'fs';
import * as path from 'path';
import { describe, expect, it } from 'vitest';

const WORKFLOWS = path.resolve(__dirname, '../../../../.github/workflows');

const workflowText = fs.readFileSync(path.join(WORKFLOWS, 'pr_checks.yml'), 'utf8');

/** The workflow without its comment lines, so a comment never satisfies or breaks a rule. */
const workflowWithoutComments = workflowText
  .split('\n')
  .filter((line) => !line.trim().startsWith('#'))
  .join('\n');

const jobsSection = workflowWithoutComments.slice(workflowWithoutComments.search(/^jobs:\s*$/m));
const jobIds = [...jobsSection.matchAll(/^ {2}(\S+):\s*$/gm)].map((match) => match[1]);

/** The text of one job, from its id line to the next job (or the end of the file). */
function jobText(jobId: string): string {
  const start = jobsSection.search(new RegExp(`^ {2}${jobId}:\\s*$`, 'm'));
  const rest = jobsSection.slice(start + 1);
  const nextJob = rest.search(/^ {2}\S+:\s*$/m);
  return nextJob === -1 ? rest : rest.slice(0, nextJob);
}

describe('the pull request checks workflow', () => {
  it('pr_checks ends in one final job named checks that waits for every package job', () => {
    expect(jobIds[jobIds.length - 1]).toBe('checks');
    expect(jobIds.filter((jobId) => jobId === 'checks')).toHaveLength(1);
    expect(jobText('checks')).toMatch(/^ {4}needs: \[package-checks\]\s*$/m);
    // No name: key, so GitHub shows the job as exactly `checks`.
    expect(jobText('checks')).not.toMatch(/^ {4}name:/m);
  });

  it('checks always runs and fails when a package job failed or was cancelled', () => {
    const finalJob = jobText('checks');
    expect(finalJob).toMatch(/^ {4}if: \$\{\{ always\(\) \}\}\s*$/m);
    expect(finalJob).toContain("join(needs.*.result, ' ')");
    expect(finalJob).toContain('failure');
    expect(finalJob).toContain('cancelled');
    expect(finalJob).toContain('exit 1');
    // This repository's checks run on drafts too.
    expect(workflowText).not.toMatch(/draft/i);
  });

  it('pr_checks runs on every push to a pull request, drafts included', () => {
    const triggers = workflowWithoutComments.slice(
      workflowWithoutComments.search(/^on:/m),
      workflowWithoutComments.search(/^jobs:/m)
    );
    expect(triggers).toMatch(/^ {2}pull_request:/m);
    expect(triggers).not.toMatch(/types:/);
  });

  it('the type checks run sherlo-dev type-check after installing the Bun version dev-tools pins', () => {
    const job = jobText('package-checks');
    const setupBun = job.indexOf('oven-sh/setup-bun@v2');
    expect(setupBun).toBeGreaterThan(job.indexOf('./scripts/init-env.sh'));
    expect(job).toContain('bun-version-file: node_modules/@sherlo-io/dev-tools/.bun-version');
    expect(job.indexOf('yarn sherlo-dev type-check ${{ matrix.package.dir }}')).toBeGreaterThan(
      setupBun
    );
    expect(job.indexOf('yarn sherlo-dev type-check contracts')).toBeGreaterThan(setupBun);
    expect(workflowWithoutComments).not.toMatch(/tsc --noEmit/);
  });

  it('pr_checks also starts by hand', () => {
    const triggers = workflowWithoutComments.slice(
      workflowWithoutComments.search(/^on:/m),
      workflowWithoutComments.search(/^jobs:/m)
    );
    expect(triggers).toMatch(/^ {2}workflow_dispatch:/m);
    expect(triggers).toMatch(/^ {2}pull_request:/m);
    expect(workflowWithoutComments).toContain('run: ./scripts/init-env.sh');
  });

  it('only the release holds the app key, and no workflow reaches another repository of ours', () => {
    const github = path.resolve(WORKFLOWS, '..');
    const files = fs
      .readdirSync(github, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.yml'))
      .map((file) => ({
        name: path.basename(file),
        text: fs.readFileSync(path.join(github, file), 'utf8'),
      }));
    const namesOf = (matching: RegExp) =>
      files.filter(({ text }) => matching.test(text)).map(({ name }) => name);

    expect(namesOf(/SHERLO_BOT_PRIVATE_KEY/)).toEqual(['release-sherlo-packages.yml']);
    expect(namesOf(/(repos\/|github\.com\/|repository:\s*)sherlo-io\//)).toEqual([]);
  });
});
