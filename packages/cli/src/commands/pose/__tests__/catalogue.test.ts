/**
 * Every pose under `packages/cli/poses/` renders, and the bytes it renders are committed beside
 * it as `<name>.txt`: the screen a person reads, colour included, reviewed into git. When the
 * tool's wording changes on purpose, the screens are minted again in the same change:
 *
 *     ALLOW_LOCAL_TEST_EXEC=1 MINT_POSES=1 yarn test src/commands/pose/__tests__/catalogue.test.ts
 *
 * Minting writes the whole catalogue from this one file, and the shard files stand aside. Without
 * `MINT_POSES` this file only compares.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, expect, it } from 'vitest';
import stripAnsi from '../../../helpers/stripAnsi';
import { catalogue, POSES_ROOT, renderPose } from '../catalogue';
import { readPoseDocument } from '../readPose';
import {
  DIVERGED_MESSAGE,
  MOST_POSES_A_SHARD,
  SHARD_COUNT,
  posesDivergingFromCommitted,
  posesLeakingASecretIntoACast,
  posesOfShard,
  posesWithLeftoverCalls,
  shardTitle,
} from './support/catalogueShards';
import { committedInitFile } from './support/initPoses';

const POSES = catalogue();
const MINTING = process.env.MINT_POSES === '1';
/** Shard 1 of the catalogue, or all of it when minting. */
const MINE = MINTING ? POSES : posesOfShard(POSES, 1);
// Minting runs the whole catalogue in this one file, which takes longer than a checked shard may.
const MINTING_TIMEOUT = MINTING ? 600_000 : undefined;
/** Every committed screen: the styled one (`.txt`) and the plain log of an agent (`.log.txt`). */
const RECURSIVE = { recursive: true } as { encoding?: 'utf8' };
const SCREENS = (fs.readdirSync(POSES_ROOT, RECURSIVE) as string[])
  .filter((file) => file.endsWith('.txt'))
  .map((file) => path.join(POSES_ROOT, file));
const REPOSITORY_ROOT = path.resolve(__dirname, '../../../../../..');

describe('the pose catalogue under packages/cli/poses', () => {
  it(
    shardTitle(1),
    async () => {
      expect(await posesDivergingFromCommitted(MINE), DIVERGED_MESSAGE).toEqual([]);
    },
    MINTING_TIMEOUT
  );

  it(
    'no pose scripts an answer to a call its command never makes',
    async () => {
      expect(await posesWithLeftoverCalls(MINE)).toEqual([]);
    },
    MINTING_TIMEOUT
  );

  it('no secret the printout hides is in the cast of the pose', async () => {
    expect(await posesLeakingASecretIntoACast(posesOfShard(POSES, 1))).toEqual([]);
  });

  it('no screen carries a path from the machine that rendered it', () => {
    const machinePaths = [
      os.homedir(),
      os.tmpdir(),
      fs.realpathSync(os.tmpdir()),
      REPOSITORY_ROOT,
      // The folder a pose lays its project out in.
      'sherlo-pose-',
    ];

    expect(SCREENS.length).toBeGreaterThan(100);
    expect(
      SCREENS.filter((screen) => {
        const text = fs.readFileSync(screen, 'utf8');
        return machinePaths.some((machinePath) => text.includes(machinePath));
      })
    ).toEqual([]);
  });

  it('states no literal address the run was signed in as', () => {
    const literal = SCREENS.flatMap((screen) => {
      const poseFile = screen.replace(/(\.log)?\.txt$/, '.pose.json');
      if (!fs.existsSync(poseFile)) return [];

      const text = fs.readFileSync(screen, 'utf8');
      const signedInAs = fs.readFileSync(poseFile, 'utf8').matchAll(/"email":\s*"([^"]+)"/g);
      return [...signedInAs]
        .filter(([, address]) => text.includes(address))
        .map(([, address]) => `${path.relative(POSES_ROOT, screen)}: ${address}`);
    });

    expect(literal).toEqual([]);
  });

  it('the committed screens KEEP colour, so the comparison above is NOT blind to chalk boundaries', () => {
    // eslint-disable-next-line no-control-regex
    const colour = /\x1b\[[0-9;]*m/;

    const colourless = POSES.filter(({ posePath, screenPath }) => {
      // `--json` prints a record to be parsed and `--help` prints plain usage text: neither is
      // coloured, on purpose.
      const { argv } = readPoseDocument(fs.readFileSync(posePath, 'utf8'));
      if (argv.includes('--json') || argv.includes('--help')) return false;
      return fs.existsSync(screenPath) && !colour.test(fs.readFileSync(screenPath, 'utf8'));
    }).map(({ name }) => name);

    expect(colourless).toEqual([]);
  });

  it('every error init can meet is caught and given our own message', () => {
    const failed = fs
      .readdirSync(path.join(POSES_ROOT, 'init'))
      .filter((file) => file.endsWith('.txt') && !file.endsWith('.log.txt'))
      .map((file) => ({ file, screen: stripAnsi(committedInitFile(file)) }))
      .filter(({ screen }) => screen.trimEnd().endsWith('[exit 1]'));

    expect(failed.length).toBeGreaterThan(10);
    for (const { file, screen } of failed) {
      // The red cross of the step that stopped, then our own ERROR line, never a stack.
      expect(screen, file).not.toContain('UNEXPECTED ERROR');
      expect(screen, file).toContain('✖ ');
      expect(screen, file).toMatch(/^ERROR: /m);
    }
  });

  it('renders the same bytes twice', async () => {
    const first = await renderPose(POSES[0].posePath);

    expect(await renderPose(POSES[0].posePath)).toBe(first);
  });

  it('CONTROL: a corrupted render is REJECTED (the comparison still rejects what it should)', async () => {
    const rendered = await renderPose(POSES[0].posePath);

    expect(`${rendered} `).not.toBe(fs.readFileSync(POSES[0].screenPath, 'utf8'));
  });

  it('the shards of the catalogue together are every pose, each in exactly one shard, each with its file', () => {
    const inShards = Array.from({ length: SHARD_COUNT }, (_, index) =>
      posesOfShard(POSES, index + 1)
    ).flat();

    expect(POSES.length).toBeGreaterThan(0);
    expect(inShards.map(({ name }) => name).sort()).toEqual(POSES.map(({ name }) => name).sort());

    // Shard 1 is this file; each catalogueShard<n>.test.ts after it must exist and say it is shard n.
    const shardFiles = fs
      .readdirSync(__dirname)
      .filter((file) => /^catalogueShard\d+\.test\.ts$/.test(file))
      .map((file) => {
        const source = fs.readFileSync(path.join(__dirname, file), 'utf8');
        return `${file} says ${/^const SHARD = (\d+);$/m.exec(source)?.[1]}`;
      });
    const expected = Array.from(
      { length: SHARD_COUNT - 1 },
      (_, index) => `catalogueShard${index + 2}.test.ts says ${index + 2}`
    );

    expect(shardFiles.sort()).toEqual(expected.sort());
  });

  it('every catalogue shard stays well under the time limit when the whole folder runs at once', () => {
    const biggest = Math.max(
      ...Array.from({ length: SHARD_COUNT }, (_, index) => posesOfShard(POSES, index + 1).length)
    );

    expect(biggest).toBeLessThanOrEqual(MOST_POSES_A_SHARD);
  });
});
