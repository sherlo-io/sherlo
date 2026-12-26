/** Shard 30 of the pose catalogue (see ./catalogue.test.ts). It stands aside while minting. */
import { describe, expect, it } from 'vitest';
import { catalogue } from '../catalogue';
import * as shards from './support/catalogueShards';

const SHARD = 30;

const MINTING = process.env.MINT_POSES === '1';
const MINE = shards.posesOfShard(catalogue(), SHARD);

describe.skipIf(MINTING)(`the pose catalogue under packages/cli/poses, shard ${SHARD}`, () => {
  it(shards.shardTitle(SHARD), async () => {
    expect(await shards.posesDivergingFromCommitted(MINE), shards.DIVERGED_MESSAGE).toEqual([]);
  });

  it('no pose of this shard scripts a call its command never makes', async () => {
    expect(await shards.posesWithLeftoverCalls(MINE)).toEqual([]);
  });

  it('no secret the printout hides is in the cast of the pose', async () => {
    expect(await shards.posesLeakingASecretIntoACast(MINE)).toEqual([]);
  });
});
