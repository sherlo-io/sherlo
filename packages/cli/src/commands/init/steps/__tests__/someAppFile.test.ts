import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";
import { someAppFile } from "..";

const startedIn = process.cwd();
let projectRoot = "";

/** A new app holding these files, which the search then runs in. */
function appWith(files: string[]): void {
  projectRoot = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "some-app-file-")));
  for (const name of files) {
    fs.mkdirSync(path.dirname(path.join(projectRoot, name)), { recursive: true });
    fs.writeFileSync(path.join(projectRoot, name), "");
  }
  process.chdir(projectRoot);
}

const isStory = (filePath: string): boolean => filePath.endsWith(".stories.tsx");

afterEach(() => {
  process.chdir(startedIn);
  fs.rmSync(projectRoot, { recursive: true, force: true });
});

describe("the search for a file of the app", () => {
  it("finds a matching file two folders down and skips node_modules", () => {
    appWith(["node_modules/pkg/Button.stories.tsx", "src/components/Button.stories.tsx"]);
    const seen: string[] = [];
    expect(
      someAppFile((filePath) => {
        seen.push(path.relative(projectRoot, filePath));
        return isStory(filePath);
      }),
    ).toBe(true);
    expect(seen).toEqual(["src/components/Button.stories.tsx"]);
  });

  it("finds nothing in the git, native and Storybook folders", () => {
    appWith([
      ".git/a.stories.tsx",
      "ios/a.stories.tsx",
      "android/a.stories.tsx",
      ".rnstorybook/a.stories.tsx",
      "src/ios/a.stories.tsx",
    ]);
    expect(someAppFile(isStory)).toBe(false);
  });
});
