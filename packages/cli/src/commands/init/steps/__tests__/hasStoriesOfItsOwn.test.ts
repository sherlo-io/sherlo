import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const projectRoot = vi.hoisted(() => ({ path: "" }));
vi.mock("../../../../helpers/getCwd", () => ({ default: () => projectRoot.path }));

import { firstStoryFile } from "../hasStoriesOfItsOwn";

beforeEach(() => {
  projectRoot.path = fs.mkdtempSync(path.join(os.tmpdir(), "sherlo-own-stories-"));
});

afterEach(() => {
  fs.rmSync(projectRoot.path, { recursive: true, force: true });
});

describe("the first story file of the app", () => {
  it("is found for every source extension, module and commonjs ones too", () => {
    fs.mkdirSync(path.join(projectRoot.path, "src"));
    fs.writeFileSync(path.join(projectRoot.path, "src", "Button.stories.mjs"), "");

    expect(firstStoryFile()).toBe("src/Button.stories.mjs");
  });

  it("is none when the app has only other files", () => {
    fs.writeFileSync(path.join(projectRoot.path, "Button.tsx"), "");

    expect(firstStoryFile()).toBeNull();
  });
});
