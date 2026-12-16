import fs from 'fs';

/** Whether the path is a file; a missing path, a folder or a broken link is not. */
function isFile(file: string): boolean {
  return fs.statSync(file, { throwIfNoEntry: false })?.isFile() ?? false;
}

/** Whether the path is a folder; a missing path, a file or a broken link is not. */
export function isFolder(folder: string): boolean {
  return fs.statSync(folder, { throwIfNoEntry: false })?.isDirectory() ?? false;
}

export default isFile;
