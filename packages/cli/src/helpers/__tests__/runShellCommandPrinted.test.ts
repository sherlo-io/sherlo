import os from 'os';
import { describe, expect, it } from 'vitest';
import runShellCommand from '../runShellCommand';

/** A real command that writes a line to stderr, then one to stdout, then one to stderr, and fails. */
const COMMAND = `node -e "process.stderr.write('first\\n'); setTimeout(() => { process.stdout.write('second\\n'); setTimeout(() => { process.stderr.write('third\\n'); process.exit(1); }, 50); }, 50);"`;

describe('what a failed command printed', () => {
  it('keeps both streams in the order the command wrote them', async () => {
    const failure = (await runShellCommand({ command: COMMAND, projectRoot: os.tmpdir() }).catch(
      (error: unknown) => error
    )) as { printed?: string; stdout?: string; stderr?: string };

    expect(failure.printed).toBe('first\nsecond\nthird');
    expect(failure.stdout).toBe('second');
    expect(failure.stderr).toBe('first\nthird');
  });

  it('says nothing was printed when a command fails silently', async () => {
    const failure = (await runShellCommand({
      command: 'node -e "process.exit(1)"',
      projectRoot: os.tmpdir(),
    }).catch((error: unknown) => error)) as { printed?: string };

    expect(failure.printed).toBeUndefined();
  });
});
