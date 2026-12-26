/**
 * Git asked about a folder that is in no repository answers one thing: it is not one. A test file
 * whose projects are mostly such folders gives that answer without starting git, which a single run
 * of the tool asks about ten times. Inside a repository the command runs for real.
 *
 *     vi.mock('<path>/helpers/runShellCommand/executeCommand', async (load) =>
 *       (await import('<path>/__tests__/outsideWorld/gitOutsideRepository')).withoutGitStarts(load)
 *     );
 */
import fs from 'fs';
import path from 'path';

type ExecuteCommand = typeof import('../../helpers/runShellCommand/executeCommand').default;

export async function withoutGitStarts(load: <Module>() => Promise<Module>) {
  const { default: execute } = await load<{ default: ExecuteCommand }>();

  return {
    default: ((options) => {
      const { command, projectRoot } = options;
      if (!command.startsWith('git ') || isInRepository(projectRoot)) return execute(options);
      return Promise.reject(
        Object.assign(new Error(`\`${command}\` command failed`), {
          code: 128,
          stderr: 'fatal: not a git repository (or any of the parent directories): .git',
        })
      );
    }) as ExecuteCommand,
  };
}

function isInRepository(folder: string): boolean {
  if (fs.existsSync(path.join(folder, '.git'))) return true;
  const parent = path.dirname(folder);
  return parent !== folder && isInRepository(parent);
}
