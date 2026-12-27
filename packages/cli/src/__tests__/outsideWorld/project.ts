/** The project a test stands in: real files in a folder of its own, and real git when it asks. */
import { execFileSync } from "child_process";
import fs from "fs";
import path from "path";

/** What each file holds, by its path in the project; an object is written as JSON. */
export type ProjectFiles = Record<string, string | Buffer | object>;

const DEFAULT_FILES: ProjectFiles = {
  "package.json": { name: "my-app", version: "1.0.0", main: "index.js" },
  "index.js": [
    "import { AppRegistry } from 'react-native';",
    "import App from './App';",
    "",
    "AppRegistry.registerComponent('my-app', () => App);",
    "",
  ].join("\n"),
};

export function createProject(
  root: string,
  files: ProjectFiles,
  { git }: { git: boolean },
): string {
  const projectRoot = fs.mkdtempSync(path.join(root, "project-"));
  writeFiles(projectRoot, { ...DEFAULT_FILES, ...files });
  if (git) commitEverything(projectRoot);
  return projectRoot;
}

/** Writes each file under the folder, making the folders on the way. */
export function writeFiles(folder: string, files: ProjectFiles): void {
  for (const [file, content] of Object.entries(files)) {
    const filePath = path.join(folder, file);
    const isJson = typeof content === "object" && !Buffer.isBuffer(content);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, isJson ? `${JSON.stringify(content, null, 2)}\n` : content);
  }
}

/** One repository on the branch `main`, holding one commit. */
function commitEverything(projectRoot: string): void {
  const git = (...args: string[]) => execFileSync("git", args, { cwd: projectRoot, stdio: "pipe" });

  git("init", "--quiet", "--initial-branch=main");
  git("config", "user.name", "Anna");
  git("config", "user.email", "anna@example.com");
  git("add", "--all");
  git("commit", "--quiet", "--message", "first commit");
}
