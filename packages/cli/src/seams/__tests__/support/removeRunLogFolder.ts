/**
 * THE CLEAN-UP OF SETUP'S LOG FOLDER, for the tests that make an install fail. The folder is made
 * by the code under test, so its path is only trusted when it is a direct child of the system's temp
 * folder with setup's own prefix: a path that is empty, relative or anywhere else is never removed.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

export function removeRunLogFolder(logFile: string | undefined): void {
  if (!logFile) return;
  const folder = path.dirname(logFile);
  if (path.dirname(folder) === os.tmpdir() && path.basename(folder).startsWith('sherlo-init-')) {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}
