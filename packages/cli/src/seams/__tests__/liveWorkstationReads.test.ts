/**
 * WHAT THE LIVE WORKSTATION READS FROM YARN AND PNPM: the age gate in minutes and the pnpm version,
 * each the number or version the command printed, and null when it fails or prints anything else.
 * The shell runner is mocked at its leaf, so no package manager runs.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { liveWorkstation } from '../workstation';

const shell = vi.hoisted(() => ({
  commands: [] as string[],
  timeLimits: [] as (number | undefined)[],
  answer: '' as string | Error,
}));

vi.mock('../../helpers/runShellCommand/executeCommand', () => ({
  default: async ({ command, timeoutMs }: { command: string; timeoutMs?: number }) => {
    shell.commands.push(command);
    shell.timeLimits.push(timeoutMs);
    if (shell.answer instanceof Error) throw shell.answer;
    return shell.answer;
  },
}));

beforeEach(() => {
  shell.commands = [];
  shell.timeLimits = [];
  shell.answer = '';
});

describe('what the live workstation reads from yarn and pnpm', () => {
  it("answers Yarn's age gate in minutes, from its own config command", async () => {
    shell.answer = '1440';

    expect(await liveWorkstation.readYarnAgeGateMinutes('/app')).toBe(1440);
    expect(shell.commands).toEqual(['yarn config get npmMinimalAgeGate']);
  });

  it('answers null for an age gate that Yarn fails to print or prints as no number', async () => {
    shell.answer = 'undefined';
    expect(await liveWorkstation.readYarnAgeGateMinutes('/app')).toBeNull();

    shell.answer = new Error('yarn: command not found');
    expect(await liveWorkstation.readYarnAgeGateMinutes('/app')).toBeNull();
  });

  it('answers the version pnpm prints, and null when it prints none or fails', async () => {
    shell.answer = '10.4.1';
    expect(await liveWorkstation.readPnpmVersion('/app')).toBe('10.4.1');
    expect(shell.commands).toEqual(['pnpm --version']);

    shell.answer = 'not a version';
    expect(await liveWorkstation.readPnpmVersion('/app')).toBeNull();

    shell.answer = new Error('pnpm: command not found');
    expect(await liveWorkstation.readPnpmVersion('/app')).toBeNull();
  });

  it('gives each read ten seconds before it counts as no answer', async () => {
    shell.answer = '10.4.1';
    await liveWorkstation.readYarnAgeGateMinutes('/app');
    await liveWorkstation.readPnpmVersion('/app');

    expect(shell.timeLimits).toEqual([10_000, 10_000]);
  });
});
