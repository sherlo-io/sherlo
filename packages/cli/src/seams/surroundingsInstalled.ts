/**
 * WHAT THE SURROUNDINGS SEAM (./surroundings) ANSWERS, and the surroundings a posed run installed in
 * place of the real ones. It stands below the seam so that ./savedLogins, which the live half is
 * reached from, can ask the clock in force too.
 */
import type { GitInfo } from './getGitInfo';
import type { FolderHistory } from '../render/initStorybookRefusals';

/** What a command reads from outside its project folder. */
export type Surroundings = {
  /**
   * Make this run's settings the ones every `process.env` read answers from.
   * Returns the function that puts back what was there before.
   */
  installSettings(): () => void;
  /** What the git read answers for a project folder. */
  readGitInfo(projectRoot: string, options?: { branchOverride?: string }): Promise<GitInfo>;
  /**
   * Where the project's repository is published: the address of EVERY remote it names, whatever
   * the remote is called (`origin` is only git's default name), empty when it has none yet (or is
   * no repository at all). Setup reads it to decide whether to add a GitHub workflow.
   */
  readGitRemotes(projectRoot: string): Promise<string[]>;
  /**
   * What git knows of a folder (relative to the project folder) that is gone from it. Setup reads
   * it to tell a missing Storybook folder that can be restored - and print the exact command that
   * restores it - from one git never held, and says nothing of git when git could not answer.
   */
  folderHistory(projectRoot: string, folder: string): Promise<FolderHistory>;
  /**
   * What the clock answers while a command waits, in milliseconds since the epoch - the wait
   * loop's deadline and every "has the deadline passed" read come through here.
   */
  now(): number;
  /** Let time pass between two polls of the wait loop. A posed run never sleeps: its clock is the pose's. */
  sleep(ms: number): Promise<void>;
};

let installed: Surroundings | undefined;

/** The surroundings a posed run or a test installed; undefined when the real ones are in force. */
export function installedSurroundings(): Surroundings | undefined {
  return installed;
}

/** Install surroundings for the duration of one posed run; the returned function undoes it. */
export function installSurroundings(next: Surroundings): () => void {
  const previous = installed;
  installed = next;
  return () => {
    installed = previous;
  };
}

/** The time by the surroundings in force, in milliseconds since the epoch. */
export function timeNow(): number {
  return installed ? installed.now() : Date.now();
}
