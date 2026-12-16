/**
 * EVERY PIECE OF SETUP'S MESSAGE CODE IS DRAWN BY SOME POSE (see ./support/initRenderReach.ts).
 *
 * The reach shards are cases of the catalogue shard files (reach shard n in catalogue shard n,
 * catalogue.test.ts holding shard 1), which also mint the witness file under `MINT_POSES=1`. This
 * file checks the witness file the shards share, their size and that each has its case.
 */
// First, so coverage is on before the CLI's render files compile.
import {
  LISTED,
  MOST_POSES_A_REACH_SHARD,
  initPoses,
  readWitnesses,
} from "./support/initRenderReach";
import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { catalogue } from "../catalogue";
import { SHARD_COUNT, posesOfReachShard } from "./support/catalogueShards";

describe("the init render layer", () => {
  it("the witness file names init poses only, and no listed message", () => {
    const names = new Set(initPoses(catalogue()).map(({ name }) => name));
    const witnesses = readWitnesses();

    expect(Object.values(witnesses).filter((pose) => !names.has(pose))).toEqual([]);
    expect(Object.keys(witnesses).filter((message) => message in LISTED)).toEqual([]);
  });

  it("every render reach shard stays well under the time limit", () => {
    const poses = catalogue();
    const biggest = Math.max(
      ...Array.from(
        { length: SHARD_COUNT },
        (_, index) => posesOfReachShard(poses, index + 1).length,
      ),
    );

    expect(biggest).toBeLessThanOrEqual(MOST_POSES_A_REACH_SHARD);
  });

  it("each reach shard has its file", () => {
    // A reach shard no file runs is a slice of the init poses nobody checks, a file that loads the
    // CLI before ./support/initRenderReach measures nothing, and a reach case after another case
    // reads that case's counts too. Shard 1 is catalogue.test.ts; each catalogueShard<n>.test.ts
    // runs reach shard n as its first case, importing that file before anything else.
    const files = [
      "catalogue.test.ts",
      ...Array.from(
        { length: SHARD_COUNT - 1 },
        (_, index) => `catalogueShard${index + 2}.test.ts`,
      ),
    ];
    const runningTheirShard = files.filter((file) => {
      const text = fs.readFileSync(path.join(__dirname, file), "utf8");
      const firstImport = /^import [^;]*? from ["']([^"']+)["'];$/ms.exec(text)?.[1];
      const firstCase = /^ {2}it\b.*$/m.exec(text)?.[0] ?? "";
      const shard = file === "catalogue.test.ts" ? "1" : "SHARD";
      return (
        firstImport === "./support/initRenderReach" &&
        firstCase.includes(`reachShardTitle(${shard})`) &&
        text.includes(`faultsOfReachShard(${shard})`)
      );
    });

    expect(runningTheirShard).toEqual(files);
  });
});
