import fs from "fs";
import path from "path";

/**
 * THE FIRST RESULT A VISIT FINDS in the files below `folder`, walked in the order the system lists
 * them, a subfolder at its place among the files. `skipFolder` names a folder the walk does not
 * enter; `visit` gets each file's path and returns what it found there, or null for nothing. The
 * walk ends at the first result; null when no file gives one.
 */
function findInFiles<Found>(
  folder: string,
  skipFolder: (folderPath: string) => boolean,
  visit: (filePath: string) => Found | null,
): Found | null {
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    const entryPath = path.join(folder, entry.name);
    let found: Found | null = null;
    if (!entry.isDirectory()) found = visit(entryPath);
    else if (!skipFolder(entryPath)) found = findInFiles(entryPath, skipFolder, visit);
    if (found !== null) return found;
  }
  return null;
}

export default findInFiles;
