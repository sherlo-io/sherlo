/**
 * THE CATALOGUE LAW, CUT INTO SHARDS. Running a pose is real work and a test file is held to five
 * seconds of its own work, while every test file of the folder runs at once on the same cores, so
 * the catalogue is checked by 32 test files: `catalogue.test.ts` holds shard 1 and the other
 * cases, `catalogueShard2.test.ts` to `catalogueShard32.test.ts` hold the rest. A pose belongs to
 * the shard its place in the sorted catalogue gives it; `catalogue.test.ts` checks that the shards
 * together are the whole catalogue, that each shard has its file and that no shard holds more
 * poses than MOST_POSES_A_SHARD. Shard n also checks reach shard n of the init render layer (see
 * ./initRenderReach.ts).
 */
// First, so coverage is on before the CLI's render files compile.
import { initPoses, reachOf, reachShardFaults, type Reach } from "./initRenderReach";
import fs from "fs";
import type { CataloguedPose, PoseReader } from "../../catalogue";
import { catalogue, renderPose } from "../../catalogue";
import { runPose } from "../../pose";
import { readPoseDocument } from "../../readPose";
import { keepRunsOfPoses } from "./keptRuns";
// Importing it makes every `npx` start fail at once: see the file for the measurement.
import "./withoutNpx";

export const SHARD_COUNT = 32;

/**
 * The most poses one shard may hold. MEASURED: 305 poses rendered one after the other took 7.5 s,
 * 25 ms a pose (an init pose renders twice), once `npx` no longer runs (see ./withoutNpx; before
 * that it was 41.2 s). Sixteen poses are about 0.4 s of work, a twelfth of the five second limit,
 * which leaves room for a full run of the folder slowing a file three or four times. A catalogue
 * that outgrows this raises SHARD_COUNT and adds the shard files.
 */
export const MOST_POSES_A_SHARD = 16;

/** The title every shard's committed-bytes case begins with: the one the book pages cite. */
export const COMMITTED_BYTES_TITLE =
  "every catalog pose renders and its rendered bytes are committed beside it";

/** The poses shard `shard` (1 to SHARD_COUNT) checks: every SHARD_COUNT-th pose of the catalogue. */
export function posesOfShard(poses: CataloguedPose[], shard: number): CataloguedPose[] {
  return poses.filter((_, place) => place % SHARD_COUNT === shard - 1);
}

/** The title of shard `shard`'s case: the cited title, then which shard it is. */
export function shardTitle(shard: number): string {
  return `${COMMITTED_BYTES_TITLE} (shard ${shard} of ${SHARD_COUNT})`;
}

/** The init poses reach shard `shard` runs, in catalogue shard `shard`: every SHARD_COUNT-th. */
export function posesOfReachShard(poses: CataloguedPose[], shard: number): CataloguedPose[] {
  return initPoses(poses).filter((_, place) => place % SHARD_COUNT === shard - 1);
}

/** The title of reach shard `shard`'s case. */
export function reachShardTitle(shard: number): string {
  return (
    "every render function, and every branch of one that prints its own words, is reached by " +
    `some init pose (reach shard ${shard} of ${SHARD_COUNT})`
  );
}

/** Renders each pose for a person and an agent with no kept run, so its code runs again. */
async function renderAfresh(poses: CataloguedPose[]): Promise<void> {
  keepRunsOfPoses(false);
  try {
    for (const { posePath } of poses) {
      await renderPose(posePath, "person");
      await renderPose(posePath, "agent");
    }
  } finally {
    keepRunsOfPoses(true);
  }
}

/** What reach shard `shard` finds wrong, and the render files it saw. */
export function faultsOfReachShard(shard: number) {
  return reachShardFaults(posesOfReachShard(catalogue(), shard), renderAfresh);
}

/** The reach of each init pose on its own, in catalogue order, and the render files seen. */
export async function reachOfEachInitPose(): Promise<{
  reaches: Array<{ name: string; reach: Reach }>;
  files: string[];
}> {
  const reaches: Array<{ name: string; reach: Reach }> = [];
  const files = new Set<string>();
  for (const pose of initPoses(catalogue())) {
    const measured = await reachOf(() => renderAfresh([pose]));
    reaches.push({ name: pose.name, reach: measured.reach });
    measured.files.forEach((file) => files.add(file));
  }
  return { reaches, files: [...files].sort() };
}

/**
 * The poses of `poses` whose rendered bytes are not the committed ones, each with where: the
 * person's screen, and an init pose's agent log too. Under `MINT_POSES=1` it writes the bytes
 * instead and reports nothing.
 */
export async function posesDivergingFromCommitted(poses: CataloguedPose[]): Promise<string[]> {
  const diverged: string[] = [];

  for (const { name, posePath, screenPath, agentLogPath } of poses) {
    const renders: Array<{ reader: PoseReader; filePath: string; label: string }> = [
      { reader: "person", filePath: screenPath, label: name },
      ...(agentLogPath
        ? [{ reader: "agent" as const, filePath: agentLogPath, label: `${name} (agent log)` }]
        : []),
    ];

    for (const { reader, filePath, label } of renders) {
      const rendered = await renderPose(posePath, reader);

      if (process.env.MINT_POSES === "1") {
        fs.writeFileSync(filePath, rendered);
        continue;
      }

      if (!fs.existsSync(filePath)) {
        diverged.push(`${label} - no committed screen`);
        continue;
      }

      const committed = fs.readFileSync(filePath, "utf8");
      if (rendered === committed) continue;

      diverged.push(`${label} - ${describeFirstDivergence(rendered, committed)}`);
    }
  }

  return diverged;
}

/** What a failing committed-bytes case says. */
export const DIVERGED_MESSAGE =
  "THE TOOL NO LONGER PRINTS WHAT THESE SCREENS COMMITTED. A committed screen is the " +
  "tool's own output for that pose, reviewed into git by a person; a divergence means the " +
  "screen a real user reads has changed - its wording, its colour, its blank lines, its " +
  "box or its exit code. That is a product change to argue for, not a file to re-record: " +
  "if the new screen is intended, re-mint it in the same PR (see catalogue.test.ts's header) " +
  "and say so.";

/** The poses of `poses` that script an answer to a call their command never makes, with which. */
export async function posesWithLeftoverCalls(poses: CataloguedPose[]): Promise<string[]> {
  const withLeftovers: string[] = [];

  for (const { name, posePath } of poses) {
    const { unusedCalls } = await runPose(readPoseDocument(fs.readFileSync(posePath, "utf8")));

    if (unusedCalls.length > 0) {
      withLeftovers.push(`${name} - ${unusedCalls.map(({ call }) => call).join(", ")}`);
    }
  }

  return withLeftovers;
}

/**
 * The poses of `poses` whose cast, played, holds a secret the printout hides, each named by its
 * path in the catalogue. Only a pose that names a secret (a mask or an `sht_` token) can leak one.
 */
export async function posesLeakingASecretIntoACast(poses: CataloguedPose[]): Promise<string[]> {
  const leaking: string[] = [];

  for (const { name, posePath } of poses) {
    const text = fs.readFileSync(posePath, "utf8");
    const document = readPoseDocument(text);
    const secrets = [...Object.values(document.masks), ...(text.match(/sht_[A-Za-z0-9]+/g) ?? [])];
    if (secrets.length === 0) continue;

    const played = await runPose(document, { terminal: true, play: "unused.cast" });
    const castSeen = played.chunks.map(({ data }) => data).join("");
    const leaked = secrets.filter(
      (literal) => !played.screen.includes(literal) && castSeen.includes(literal),
    );

    if (leaked.length > 0) leaking.push(`${name} - ${leaked.length} secret(s) in the cast`);
  }

  return leaking;
}

/**
 * The first line the two screens disagree on, said so a reader can act on it without opening a
 * diff tool. Escapes are shown, because a moved style boundary is exactly the kind of change
 * this catalogue exists to catch and it is invisible otherwise.
 */
function describeFirstDivergence(rendered: string, committed: string): string {
  const renderedLines = rendered.split("\n");
  const committedLines = committed.split("\n");

  for (let line = 0; line < Math.max(renderedLines.length, committedLines.length); line += 1) {
    if (renderedLines[line] === committedLines[line]) continue;

    return (
      `line ${line + 1}: committed ${JSON.stringify(committedLines[line] ?? null)}, ` +
      `now ${JSON.stringify(renderedLines[line] ?? null)}`
    );
  }

  return "the screens differ in a way a line-by-line read cannot see";
}
