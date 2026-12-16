import path from "path";

/** The path written with forward slashes, whatever separator the system uses. */
function toPosixPath(filePath: string): string {
  return filePath.split(path.sep).join("/");
}

export default toPosixPath;
