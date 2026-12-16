import path from 'path';

/**
 * The folder and each folder above it, nearest first, the disk's root last. A search that walks up
 * keeps its own stop rule and result: it takes the first folder holding what it looks for, and
 * leaves the last one out when the root does not count.
 */
function foldersUpToRoot(start: string): string[] {
  const folders = [start];
  while (path.dirname(folders[folders.length - 1]) !== folders[folders.length - 1]) {
    folders.push(path.dirname(folders[folders.length - 1]));
  }
  return folders;
}

export default foldersUpToRoot;
