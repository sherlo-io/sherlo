import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import findGitRoot from "../findGitRoot";

let root: string;

beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "sherlo-git-root-")));
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(root, { recursive: true, force: true });
});

describe("the repository root of a folder", () => {
  it("is the nearest folder above it that holds .git, a folder or the file a worktree has", () => {
    fs.mkdirSync(path.join(root, "apps", "mobile"), { recursive: true });
    fs.mkdirSync(path.join(root, ".git"));
    expect(findGitRoot(path.join(root, "apps", "mobile"))).toBe(root);

    fs.writeFileSync(path.join(root, "apps", ".git"), "gitdir: elsewhere");
    expect(findGitRoot(path.join(root, "apps", "mobile"))).toBe(path.join(root, "apps"));
  });

  it("is null when no folder above it holds .git", () => {
    // The temp folder sits under no repository, so the walk reaches the file system's top.
    expect(findGitRoot(root)).toBeNull();
  });

  it("is the top of the disk when only the top of the disk holds .git", () => {
    const rootGit = path.join(path.parse(root).root, ".git");
    vi.spyOn(fs, "existsSync").mockImplementation((file) => file === rootGit);
    expect(findGitRoot(root)).toBe(path.parse(root).root);
  });
});
