import fs from 'fs';

/** Whether the path is a file; a missing path, a folder or a broken link is not. */
function isFile(file: string): boolean {
  return fs.statSync(file, { throwIfNoEntry: false })?.isFile() ?? false;
}

export default isFile;
