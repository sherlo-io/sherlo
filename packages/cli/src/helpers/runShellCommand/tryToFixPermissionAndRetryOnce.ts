import { exec } from 'child_process';
import { existsSync } from 'fs';
import { dirname } from 'path';

/**
 * Makes the file a permission error names executable, then throws the original error
 */
async function tryToFixPermissionAndRetryOnce({
  error,
  projectRoot,
}: {
  error: Error & { stderr?: string };
  projectRoot: string;
}): Promise<never> {
  const filePath = extractFilePath(error.stderr || '');

  if (filePath && isValidFilePath(filePath)) {
    await makeFileExecutable({ filePath, projectRoot });
  }

  throw error;
}

export default tryToFixPermissionAndRetryOnce;

/* ========================================================================== */

/**
 * Extracts file path from a permission denied error message
 */
function extractFilePath(errorMessage: string): string | null {
  // Looking for patterns like "sh: /path/to/file: Permission denied"
  const match = errorMessage.match(/sh:\s+([^:]+):\s+Permission denied/);

  return match?.[1] || null;
}

/**
 * Validates that the string looks like a file path
 */
function isValidFilePath(path: string): boolean {
  // Basic validation: starts with / and parent directory exists
  return path.startsWith('/') && existsSync(dirname(path));
}

/**
 * Makes a file executable using chmod +x, resolving whether or not chmod succeeded
 */
function makeFileExecutable({
  filePath,
  projectRoot,
}: {
  filePath: string;
  projectRoot: string;
}): Promise<void> {
  return new Promise((resolve) => {
    exec(`chmod +x "${filePath}"`, { cwd: projectRoot }, () => resolve());
  });
}
