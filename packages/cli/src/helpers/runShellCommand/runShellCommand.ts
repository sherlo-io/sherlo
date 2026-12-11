import executeCommand from './executeCommand';
import tryToFixPermissionAndRetryOnce from './tryToFixPermissionAndRetryOnce';

interface Options {
  command: string;
  projectRoot: string;
  encoding?: 'utf8' | 'buffer';
  env?: NodeJS.ProcessEnv;
  /**
   * 'merge' (default) inherits the CLI's ambient env; 'replace' runs the child
   * with ONLY the passed `env` for deterministic, command-independent output.
   * See executeCommand for details (SHERLO-1744).
   */
  envMode?: 'merge' | 'replace';
  /** Kill the command and reject when it runs longer than this many milliseconds. */
  timeoutMs?: number;
  /** A failure also carries both streams in the order printed: see executeCommand. */
  keepPrintedOrder?: boolean;
}

/**
 * Executes a shell command asynchronously
 * @returns Promise that resolves to the command stdout output with removed leading/trailing whitespace,
 * or rejects with an enhanced error containing both stdout and stderr if the command fails
 */
async function runShellCommand(options: Options & { encoding?: 'utf8' }): Promise<string>;
async function runShellCommand(options: Options & { encoding: 'buffer' }): Promise<Buffer>;
async function runShellCommand({
  command,
  projectRoot,
  encoding = 'utf8',
  env,
  envMode,
  timeoutMs,
  keepPrintedOrder,
}: Options): Promise<string | Buffer> {
  try {
    return await executeCommand({
      command,
      projectRoot,
      encoding,
      env,
      envMode,
      timeoutMs,
      keepPrintedOrder,
    });
  } catch (error) {
    if (
      error instanceof Error &&
      'stderr' in error &&
      (error as any).stderr?.includes('Permission denied')
    ) {
      return await tryToFixPermissionAndRetryOnce({
        error: error as Error & { stderr?: string },
        command,
        projectRoot,
        encoding,
        env,
        envMode,
      });
    }

    throw error;
  }
}

export default runShellCommand;
