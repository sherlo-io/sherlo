import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import nearestFolderHolding from "../nearestFolderHolding";

let root: string;

beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "sherlo-nearest-folder-")));
  fs.mkdirSync(path.join(root, "apps", "mobile"), { recursive: true });
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe("the nearest folder holding a name", () => {
  it("is the closest folder at or above the start that holds it", () => {
    const mobile = path.join(root, "apps", "mobile");
    fs.writeFileSync(path.join(root, "marker"), "");
    expect(nearestFolderHolding(mobile, "marker", { rootCounts: false })).toBe(root);

    fs.writeFileSync(path.join(mobile, "marker"), "");
    expect(nearestFolderHolding(mobile, "marker", { rootCounts: false })).toBe(mobile);
  });

  it("finds a path under a folder, and is undefined when no folder holds the name", () => {
    fs.mkdirSync(path.join(root, "node_modules", "pkg"), { recursive: true });
    fs.writeFileSync(path.join(root, "node_modules", "pkg", "package.json"), "{}");
    const start = path.join(root, "apps", "mobile");
    expect(
      nearestFolderHolding(start, path.join("node_modules", "pkg", "package.json"), {
        rootCounts: true,
      }),
    ).toBe(root);
    expect(nearestFolderHolding(start, "no-such-name-here", { rootCounts: true })).toBeUndefined();
  });

  it("looks in the disk root only when the root counts", () => {
    const rootFolder = path.parse(root).root;
    // The first folder of the temp path is held by the root and by no folder under it.
    const name = path.relative(rootFolder, root).split(path.sep)[0];
    expect(nearestFolderHolding(root, name, { rootCounts: true })).toBe(rootFolder);
    expect(nearestFolderHolding(root, name, { rootCounts: false })).toBeUndefined();
  });
});
