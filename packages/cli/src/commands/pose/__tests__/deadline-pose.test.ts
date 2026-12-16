/**
 * A WAIT THAT RUNS OUT AGAINST A POSE - the posed clock passes the deadline while the build is
 * still running, and the tool prints its deadline closer and exits 3.
 */
import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { POSES_ROOT } from '../catalogue';
import { runPose } from '../pose';
import { readPoseDocument } from '../readPose';
import { EXIT_TIMEOUT } from '../../../helpers/exitCodes';
import './support/withoutNpx';

function waitRunsOutPose() {
  const posePath = path.join(POSES_ROOT, 'test', 'wait-runs-out.pose.json');
  return readPoseDocument(fs.readFileSync(posePath, 'utf8'));
}

/** The pose, run once for both cases (each run costs a share of a busy machine's five seconds), with how long it took. */
let runKept: Promise<{ posed: Awaited<ReturnType<typeof runPose>>; elapsedMs: number }> | undefined;

function waitRunsOutRun() {
  runKept ??= (async () => {
    const startedAt = Date.now();
    const posed = await runPose(waitRunsOutPose());
    return { posed, elapsedMs: Date.now() - startedAt };
  })();
  return runKept;
}

describe('a wait that runs out is posable', () => {
  it('a wait whose deadline passes before the build finishes prints the deadline closer and exits 3', async () => {
    const {
      posed: { screen, exitCode, refusals },
    } = await waitRunsOutRun();

    expect(refusals).toEqual([]);
    // The minutes read `<WAIT_MINUTES>`: a run that reached this closer passed a clock of its own,
    // so the masker folds the number on every screen (../maskScreen). The closer and the exit code
    // are what this case is about, and both are here.
    expect(screen).toContain('! Stopped waiting after <WAIT_MINUTES> minute.');
    expect(exitCode).toBe(EXIT_TIMEOUT);
  });

  it('a getBuildStatus answer of running is read as many times as the posed clock allows and no more', async () => {
    const {
      posed: { refusals, unusedCalls },
      elapsedMs,
    } = await waitRunsOutRun();

    // The pose scripts exactly one `getBuildStatus` answer, after the three calls that open the
    // build. Every scripted call consumed (`unusedCalls` empty) with none refused means the wait
    // polled it exactly once before its clock - not the wall clock - passed the deadline: never a
    // second read, and never a read the pose could not answer.
    expect(refusals).toEqual([]);
    expect(unusedCalls).toEqual([]);

    // No timer was awaited: a posed wait's sleep resolves at once, so a run that actually sat out
    // a real 15-second poll interval (or the wait's own deadline) would blow this budget by orders
    // of magnitude.
    expect(elapsedMs).toBeLessThan(1000);
  });
});
