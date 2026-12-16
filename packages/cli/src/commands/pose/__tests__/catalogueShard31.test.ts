/**
 * SHARD 31 OF THE POSE CATALOGUE LAW (see ./support/catalogueShards.ts and ./catalogue.test.ts),
 * and reach shard 31 of the init render layer (see ./support/initRenderReach.ts).
 * Under `MINT_POSES=1` catalogue.test.ts mints every pose, so this shard stands aside.
 */
// First, so coverage is on before the CLI's render files compile.
import { INIT_RENDER_FILES, REACH_MESSAGE } from "./support/initRenderReach";
import { describe, expect, it, vi } from "vitest";
import { catalogue } from "../catalogue";
import {
  DIVERGED_MESSAGE,
  faultsOfReachShard,
  posesDivergingFromCommitted,
  posesLeakingASecretIntoACast,
  posesOfShard,
  posesWithLeftoverCalls,
  reachShardTitle,
  shardTitle,
} from "./support/catalogueShards";

const SHARD = 31;

vi.mock("../pose", async (importOriginal) =>
  (await import("./support/keptRuns")).posesRunOnce(
    await importOriginal<typeof import("../pose")>(),
  ),
);

const MINTING = process.env.MINT_POSES === "1";
const MINE = posesOfShard(catalogue(), SHARD);

describe("the pose catalogue under packages/cli/poses, shard 31", () => {
  // First, so the counts it reads are its own poses alone (see reachOf).
  it.skipIf(MINTING)(reachShardTitle(SHARD), async () => {
    const { files, ...faults } = await faultsOfReachShard(SHARD);

    // A render file coverage never saw would pass with nothing measured: each one must be seen.
    expect(files).toEqual(INIT_RENDER_FILES);
    expect(faults, REACH_MESSAGE).toEqual({ undrawn: [], drawnNow: [], witnessLost: [] });
  });

  it.skipIf(MINTING)(shardTitle(SHARD), async () => {
    expect(await posesDivergingFromCommitted(MINE), DIVERGED_MESSAGE).toEqual([]);
  });

  it.skipIf(MINTING)("no pose of this shard scripts a call its command never makes", async () => {
    expect(await posesWithLeftoverCalls(MINE)).toEqual([]);
  });

  it.skipIf(MINTING)("no secret the printout hides is in the cast of the pose", async () => {
    expect(await posesLeakingASecretIntoACast(MINE)).toEqual([]);
  });
});
