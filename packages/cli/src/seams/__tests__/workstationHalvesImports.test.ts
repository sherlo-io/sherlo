/**
 * THE WORKSTATION'S TWO HALVES ARE REACHED THROUGH ITS SEAM: seams/workstation.ts re-exports the
 * live and the posed half, so every other file names the seam, never a half - its siblings in
 * src/seams, the tests and the pose contracts too. One scan over every source, test and contract
 * file lists each stray importer at once, a type import and a mock included.
 */
import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

const REPO_ROOT = path.resolve(__dirname, "../../../../..");
const SEAMS = path.join(REPO_ROOT, "packages/cli/src/seams");
const HALVES = ["liveWorkstation", "posedWorkstation"].map((name) => path.join(SEAMS, name));
const THE_SEAM = path.join(SEAMS, "workstation.ts");

function listSourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) listSourceFiles(full, out);
    else if (/\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

function namesAHalf(file: string): boolean {
  const text = fs.readFileSync(file, "utf8");
  return [...text.matchAll(/['"](\.{1,2}\/[^'"]+)['"]/g)].some((match) =>
    HALVES.includes(path.resolve(path.dirname(file), match[1]!).replace(/\.tsx?$/, "")),
  );
}

describe("the workstation halves", () => {
  it("no file but the workstation seam imports the live or the posed workstation by its own path", () => {
    const stray = ["packages/cli/src", "contracts"]
      .flatMap((folder) => listSourceFiles(path.join(REPO_ROOT, folder)))
      .filter((file) => file !== THE_SEAM)
      .filter(namesAHalf)
      .map((file) => path.relative(REPO_ROOT, file));

    expect(stray).toEqual([]);
  });
});
