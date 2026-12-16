import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import findInFiles from "../findInFiles";

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "sherlo-find-in-files-"));
  fs.mkdirSync(path.join(root, "skipped"));
  fs.mkdirSync(path.join(root, "kept"));
  fs.writeFileSync(path.join(root, "skipped", "a.txt"), "");
  fs.writeFileSync(path.join(root, "kept", "b.txt"), "");
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe("the first result found in the files below a folder", () => {
  it("is the first file that gives one, in a folder not skipped", () => {
    const found = findInFiles(
      root,
      (folder) => path.basename(folder) === "skipped",
      (file) => path.basename(file),
    );
    expect(found).toBe("b.txt");
  });

  it("is null when no file gives one", () => {
    expect(
      findInFiles(
        root,
        () => false,
        () => null,
      ),
    ).toBeNull();
  });
});
