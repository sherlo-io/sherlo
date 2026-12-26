/**
 * Git asked about a folder that is in no repository answers one thing: it is not one. A test file
 * whose projects are mostly such folders gives that answer without starting git, which a single run
 * of the tool asks about ten times. Inside a repository, and for every other program, the command
 * runs for real.
 *
 *     vi.mock('child_process', async (load) =>
 *       (await import('<path>/__tests__/outsideWorld/gitOutsideRepository')).withoutGitStarts(load)
 *     );
 */
import type * as ChildProcess from 'child_process';
import fs from 'fs';
import path from 'path';

export async function withoutGitStarts(load: <Module>() => Promise<Module>) {
  const childProcess = await load<typeof ChildProcess>();
  const real = childProcess.exec as (...args: unknown[]) => unknown;

  const exec = (command: string, ...rest: unknown[]) => {
    const [options, done] = rest as [{ cwd?: string }, Done];
    if (!command.startsWith('git ') || isInRepository(String(options.cwd))) {
      return real(command, ...rest);
    }

    const said = 'fatal: not a git repository (or any of the parent directories): .git';
    process.nextTick(done, Object.assign(new Error(command), { code: 128 }), '', said);
    return { stdout: null, stderr: null };
  };

  return { ...childProcess, exec };
}

type Done = (error: Error, stdout: string, stderr: string) => void;

function isInRepository(folder: string): boolean {
  if (fs.existsSync(path.join(folder, '.git'))) return true;
  const parent = path.dirname(folder);
  return parent !== folder && isInRepository(parent);
}
