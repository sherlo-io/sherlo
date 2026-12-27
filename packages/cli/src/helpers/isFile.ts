import fs from "fs";

/**
 * Whether the path is a file or a folder, as `kind` says; a missing path, a path of the other kind
 * or a broken link is neither.
 */
export function isPathOfKind(target: string, kind: "file" | "folder"): boolean {
  const stat = fs.statSync(target, { throwIfNoEntry: false });
  return (kind === "file" ? stat?.isFile() : stat?.isDirectory()) ?? false;
}

/** Whether the path is a file; a missing path, a folder or a broken link is not. */
function isFile(file: string): boolean {
  return isPathOfKind(file, "file");
}

export default isFile;
