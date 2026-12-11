import childProcess from 'child_process';
import { describe, expect, it } from 'vitest';
import './support/withoutNpx';

/** The exit code a start of `command` ends with, and how long it took. */
function endOf(command: string, args: string[]): Promise<{ code: number | null; ms: number }> {
  const startedAt = Date.now();
  return new Promise((resolve) => {
    childProcess
      .spawn(command, args)
      .on('close', (code) => resolve({ code, ms: Date.now() - startedAt }));
  });
}

describe('a posed run starts no real npx', () => {
  it('a start of npx ends at once with exit code 1', async () => {
    const { code, ms } = await endOf('npx', ['expo', 'config', '--json']);

    expect(code).toBe(1);
    expect(ms).toBeLessThan(2000);
  });

  it('a start of any other command runs as it does', async () => {
    const { code } = await endOf(process.execPath, ['-e', 'process.exit(3)']);

    expect(code).toBe(3);
  });
});
