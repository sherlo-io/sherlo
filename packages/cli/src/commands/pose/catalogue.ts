/**
 * THE POSE CATALOGUE - every pose this repository commits, and the screen each one renders.
 *
 * A scenario is a FILE WITH A NAME under `packages/cli/poses/`, grouped by command. There is no
 * table of scenarios in code: adding one is adding a file, and the law
 * (./__tests__/catalogue.test.ts) picks it up on the next run.
 *
 * Beside every `<name>.pose.json` sits `<name>.txt` - the bytes the tool printed for it, committed
 * and reviewed like any other source. The law re-renders each pose and compares; a change to the
 * tool's wording therefore shows up as a diff in the pull request that made it, rather than as a
 * surprise to a user months later.
 *
 * ONE PLACE FINDS THE POSES AND ONE PLACE RENDERS THEM, so the law and the re-mint can never
 * disagree about which files are in the catalogue or about how a screen is produced.
 */
import fs from 'fs';
import path from 'path';
import { runPose } from './poseOfTheCli';
import { formatRefusals } from './poseProblems';
import { readPoseDocument } from './readPose';

/** The catalogue's root, relative to this file's home in `src/commands/pose`. */
export const POSES_ROOT = path.join(__dirname, '..', '..', '..', 'poses');

/** One pose in the catalogue: where it lives, and where its committed screen lives. */
export type CataloguedPose = {
  /** `test/refusal-token-malformed` - the pose's name, as a reader says it. */
  name: string;
  posePath: string;
  screenPath: string;
  /**
   * `<name>.log.txt` beside an init pose: the log an AI agent reads when it runs the same setup
   * (no terminal, `CLAUDECODE` set), committed so that reader's words are reviewed too. Null for
   * every other command, whose agent log is not drawn.
   */
  agentLogPath: string | null;
};

/** Who reads a rendered pose: a person at a terminal, or an AI agent reading a pipe. */
export type PoseReader = 'person' | 'agent';

/** Every pose under `poses/`, in a stable order so two runs list them the same way. */
export function catalogue(root: string = POSES_ROOT): CataloguedPose[] {
  return findPoseFiles(root)
    .sort()
    .map((posePath) => {
      const name = path.relative(root, posePath).replace(/\.pose\.json$/, '');
      return {
        name,
        posePath,
        screenPath: posePath.replace(/\.pose\.json$/, '.txt'),
        agentLogPath: name.startsWith(`init${path.sep}`)
          ? posePath.replace(/\.pose\.json$/, '.log.txt')
          : null,
      };
    });
}

/**
 * The bytes one pose renders for its reader: the whole screen, then the exit code on a line of
 * its own. The agent's run is the same pose with `CLAUDECODE` set, as Claude Code sets it, and no
 * terminal.
 *
 * THE EXIT CODE IS PART OF THE COMMITTED BYTES. A screen that stayed the same while its exit code
 * changed from 0 to 1 is a product change of exactly the kind a CI notices and a reader does not,
 * so it is written where a reader cannot miss it rather than kept in a second file.
 */
export async function renderPose(posePath: string, reader: PoseReader = 'person'): Promise<string> {
  const pose = readPoseDocument(fs.readFileSync(posePath, 'utf8'));
  const { screen, exitCode, refusals } =
    reader === 'agent'
      ? await runPose({ ...pose, env: { ...pose.env, CLAUDECODE: '1' } }, { terminal: false })
      : await runPose(pose);

  const refusalBlock = refusals.length > 0 ? formatRefusals(refusals) : '';

  // A pose that stops while the command still waits has no exit to write: it says so instead.
  const ending =
    refusals.length > 0 ? '[exit 1]' : exitCode === null ? '[still waiting]' : `[exit ${exitCode}]`;

  return `${screen}${refusalBlock}\n${ending}\n`;
}

/* ========================================================================== */

function findPoseFiles(directory: string): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return findPoseFiles(entryPath);
    return entry.name.endsWith('.pose.json') ? [entryPath] : [];
  });
}
