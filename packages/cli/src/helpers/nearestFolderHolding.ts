import fs from "fs";
import path from "path";
import foldersUpToRoot from "./foldersUpToRoot";

/**
 * The nearest folder at or above `start` that holds `name` (a file, a folder, or a path under it),
 * undefined when none does. `rootCounts` says whether the disk's root is looked in too. `start` is
 * walked as given: a caller that wants an absolute answer resolves it first.
 */
function nearestFolderHolding(
  start: string,
  name: string,
  { rootCounts }: { rootCounts: boolean },
): string | undefined {
  const folders = foldersUpToRoot(start);
  return (rootCounts ? folders : folders.slice(0, -1)).find((folder) =>
    fs.existsSync(path.join(folder, name)),
  );
}

export default nearestFolderHolding;
