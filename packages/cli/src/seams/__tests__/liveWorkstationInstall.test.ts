/**
 * A LIVE INSTALL THAT FAILS: the live workstation throws everything the package manager printed
 * and writes it, under the command that ran, into setup's own log file.
 */
import fs from 'fs';
import path from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { liveWorkstation } from '../workstation';
import type { InstallFailure } from '../installFailures';

vi.mock('../../helpers/runShellCommand/executeCommand', () => ({
  default: () =>
    Promise.reject(
      Object.assign(new Error('exit code 1'), { stdout: 'Resolving packages', stderr: 'ERR 404' })
    ),
}));

let logFolder: string | undefined;

afterEach(() => {
  if (logFolder) fs.rmSync(logFolder, { recursive: true, force: true });
});

describe('a live install that fails', () => {
  it('throws what the package manager printed and keeps it in the log file under its command', async () => {
    const failure = (await liveWorkstation
      .addPackage({
        packageSpec: '@sherlo/react-native-storybook',
        command: 'yarn add @sherlo/react-native-storybook',
        projectRoot: '/nowhere',
      })
      .catch((error: unknown) => error)) as InstallFailure;
    logFolder = path.dirname(failure.logFile);

    expect(failure.output).toBe('Resolving packages\nERR 404');
    expect(fs.readFileSync(failure.logFile, 'utf8')).toBe(
      '$ yarn add @sherlo/react-native-storybook\n\nResolving packages\nERR 404\n'
    );
  });
});
