import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it, vi } from "vitest";

const projectRoot = vi.hoisted(() => ({ path: "" }));
vi.mock("../../../../helpers/getCwd", () => ({ default: () => projectRoot.path }));

import { firstExistingFile, storybookFile } from "../storybookFolder";

function appWith(files: string[]): void {
  projectRoot.path = fs.mkdtempSync(path.join(os.tmpdir(), "storybook-folder-"));
  for (const name of files) {
    fs.mkdirSync(path.dirname(path.join(projectRoot.path, name)), { recursive: true });
    fs.writeFileSync(path.join(projectRoot.path, name), "");
  }
}

afterEach(() => {
  fs.rmSync(projectRoot.path, { recursive: true, force: true });
});

describe("the Storybook files setup looks for", () => {
  it("picks the first existing Storybook file in the shared extension order", () => {
    appWith([".rnstorybook/index.js", ".rnstorybook/index.tsx", ".rnstorybook/main.jsx"]);

    expect(storybookFile(".rnstorybook", "index")).toBe(".rnstorybook/index.tsx");
    expect(storybookFile(".rnstorybook", "main")).toBe(".rnstorybook/main.jsx");
  });

  it("passes over a folder named like a Storybook file and picks the file after it", () => {
    appWith([
      ".rnstorybook/index.ts/inner.txt",
      ".rnstorybook/index.js",
      "App.tsx/inner.txt",
      "App.js",
    ]);

    expect(storybookFile(".rnstorybook", "index")).toBe(".rnstorybook/index.js");
    expect(firstExistingFile(projectRoot.path, ["App"], ["tsx", "js"])).toBe("App.js");
  });

  it("names the .ts file the installer writes when the folder has none yet", () => {
    appWith([".rnstorybook/preview.ts"]);

    expect(storybookFile(".rnstorybook", "index")).toBe(".rnstorybook/index.ts");
  });

  it("takes the base names in order and each one in the extensions it is given", () => {
    appWith(["src/App.js", "App.jsx", "App.ts"]);

    expect(firstExistingFile(projectRoot.path, ["App", "src/App"], ["tsx", "ts", "jsx"])).toBe(
      "App.ts",
    );
    expect(firstExistingFile(projectRoot.path, ["src/App", "App"], ["tsx", "js"])).toBe(
      "src/App.js",
    );
    expect(firstExistingFile(projectRoot.path, ["App"], ["tsx"])).toBeNull();
  });
});
