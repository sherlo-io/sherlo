/**
 * THE SURROUNDINGS SEAM - the settings a command reads from its environment, and what the git
 * read answers.
 *
 * These are the two facts a command takes from OUTSIDE the project folder, and neither of them
 * is something a pose can be asked to do without: `SKIP_INTRO` decides whether the logo prints,
 * `CI` decides whether the closer carries its machine line, and the branch and commit a run
 * reports are whatever git said when it was asked.
 *
 *     live   - the process's own environment, and a real `git` in the project folder.
 *     posed  - the pose's `env`, and the pose's `git`.
 *
 * WHY THE SETTINGS ARE INSTALLED RATHER THAN READ THROUGH A METHOD. A setting is read in a dozen
 * places across the tool - the intro, the closer, the branch resolver's whole CI-provider ladder,
 * the endpoint override - and every one of them reads `process.env`. Routing each through an
 * accessor would be a large diff whose only content is plumbing, and it would still have to be
 * complete to be worth anything: one missed read and a posed run inherits the machine it ran on.
 * Swapping the environment itself is complete by construction, which is the property that matters.
 */
import type { GitInfo } from '../helpers/getGitInfo';
import { degradeGitInfo, readGitInfoFromDisk } from '../helpers/getGitInfo';
import { LIVE_WEB_APP } from '../helpers/getAppDomain';
import runShellCommand from '../helpers/runShellCommand';
import { emit } from '../helpers/transcriptSink';

/** The longest a git read may take before setup counts it as failed. */
const GIT_READ_TIME_LIMIT_MS = 10_000;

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

/**
 * What git knows of a folder gone from the project:
 *
 *     in-last-commit  - the last commit still holds it: it was deleted and the deletion not committed
 *     deleted         - a commit deleted it, with that commit's short hash
 *     never           - git's history never held it
 *     unknown         - no repository, or the git read failed: nothing is known either way
 */
export type FolderHistory =
  | { held: 'in-last-commit' }
  | { held: 'deleted'; commit: string }
  | { held: 'never' }
  | { held: 'unknown' };

/**
 * More sleeps than any pose scripts polls for: one sleep follows each poll, and a pose scripts its
 * polls one by one.
 */
const MOST_SLEEPS_IN_A_POSED_RUN = 1000;

/** The shipped answers: the process's own environment, a real `git`, the wall clock. */
export const liveSurroundings: Surroundings = {
  // The process's environment is already the answer, so there is nothing to install and nothing
  // to undo.
  installSettings: () => () => undefined,
  readGitInfo: readGitInfoFromDisk,
  readGitRemotes: async (projectRoot) => {
    // A failed read (no repository, no git) answers like a repository with no remote.
    const printed = await runShellCommand({
      command: 'git remote -v',
      projectRoot,
      timeoutMs: GIT_READ_TIME_LIMIT_MS,
    }).catch(() => '');
    // Each line reads `<name>  <address> (fetch)`; the push lines repeat the same addresses.
    const fetchAddresses = printed
      .split('\n')
      .map((line) => /^\S+\s+(.+?)\s+\(fetch\)$/.exec(line.trim())?.[1])
      .filter((address): address is string => address !== undefined);
    return [...new Set(fetchAddresses)];
  },
  folderHistory: async (projectRoot, folder) => {
    const read = (command: string) =>
      runShellCommand({ command, projectRoot, timeoutMs: GIT_READ_TIME_LIMIT_MS });
    const quotedFolder = `'${folder.replace(/'/g, `'\\''`)}'`;
    try {
      // A folder outside a repository, or any git read that failed, is unknown.
      await read('git rev-parse --git-dir');
      if ((await read(`git ls-tree HEAD -- ${quotedFolder}`)) !== '') {
        return { held: 'in-last-commit' };
      }
      const commit = await read(`git log -1 --diff-filter=D --format=%h -- ${quotedFolder}`);
      return commit === '' ? { held: 'never' } : { held: 'deleted', commit };
    } catch {
      return { held: 'unknown' };
    }
  },
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

/**
 * What the git read answers - from a real repository, or from whatever a pose says instead.
 * EVERY caller in the tool comes through here; ../helpers/getGitInfo has no default export, so
 * there is no second way in.
 */
export function getGitInfo(
  projectRoot: string,
  options?: { branchOverride?: string }
): Promise<GitInfo> {
  return surroundings().readGitInfo(projectRoot, options);
}

let installed: Surroundings = liveSurroundings;

/** The surroundings in force. */
export function surroundings(): Surroundings {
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

/**
 * What the git read answers. `"none"` is a folder that is not a repository at all;
 * `"unavailable"` is a read that failed (the tool prints its own warning for it); otherwise the
 * three facts the tool asks for.
 */
export type PosedGit =
  | {
      branch: string;
      commit: string;
      dirty: boolean;
      /** Git's own sentence when the tool's fetch of 200 commits of a shallow clone was refused. */
      historyFetchRefused?: string;
      /** The address of every remote the repository names; left out for a repository that has none yet. */
      remotes?: string[];
      /**
       * Folders git's history held that are gone from the project now, each with the short hash of
       * the commit that deleted it, or null when the deletion is not committed and the last commit
       * still holds the folder; left out when there are none.
       */
      gone?: Array<{ folder: string; deletedIn: string | null }>;
    }
  | 'none'
  | 'unavailable';

/**
 * The surroundings a pose declares.
 *
 * `'none'` and `'unavailable'` both take the branch a FAILED git read takes today - the tool has
 * exactly one of those, {@link degradeGitInfo}, and it warns and carries on with unknowns. They
 * are told apart by the sentence the warning carries, which is the only thing about them a user
 * ever sees.
 *
 * The stand-in error's `stack` is set rather than left to node, because the warning prints the
 * error itself: a real stack names this machine's file paths, and a screen committed to a
 * catalogue cannot carry those.
 */
export function posedSurroundings({
  env,
  git,
  clock = [],
  startedAt,
  waitForPlay,
}: {
  env: Record<string, string>;
  git: PosedGit;
  /** The instants the clock answers, in order; after the last it stands still (the pose's `clock`). */
  clock?: string[];
  /** Where the clock stands before the first instant - the pose's `push.now`, or this run's own start. */
  startedAt?: string;
  /** A PLAYED run's wait: every sleep lets this pass (a fixed 2 seconds of virtual time). Absent, a sleep is instant. */
  waitForPlay?: () => Promise<void>;
}): Surroundings {
  // THE POSED CLOCK: each read hands out the next instant the pose listed; once the list is spent
  // the clock stands still at the last one, and a pose that listed none stands at `startedAt` for
  // the whole run. Time never passes on its own, so a posed wait ends only through the pose.
  const instants = clock.map((instant) => Date.parse(instant));
  let standing = startedAt === undefined ? Date.now() : Date.parse(startedAt);
  let next = 0;
  let sleepsSoFar = 0;

  return {
    now: () => {
      if (next < instants.length) standing = instants[next++];
      return standing;
    },

    // A posed run never waits on a timer: the instants above are the whole passage of time.
    //
    // SO A POSED SLEEP IS COUNTED. A wait retries every error but a refused login, and once the
    // pose stops answering, every retry is an error; with the clock standing still and no timer
    // between two retries, the loop would spin on promises alone, where no test's time limit can
    // fire, and hang the whole suite. Past a count no pose's script reaches, the run stops.
    sleep: async () => {
      sleepsSoFar += 1;
      if (sleepsSoFar > MOST_SLEEPS_IN_A_POSED_RUN) {
        throw new Error(
          `the posed run slept ${MOST_SLEEPS_IN_A_POSED_RUN} times and its wait never ended - ` +
            "the pose's answers, or its clock, never let the command stop waiting"
        );
      }
      await waitForPlay?.();
    },

    installSettings: () => {
      const previous = process.env;
      // A posed run is the live product: its links name the live web app, whatever stage this
      // build of the API client was made for, unless the pose says otherwise.
      process.env = { SHERLO_APP_URL: LIVE_WEB_APP, ...env };
      return () => {
        process.env = previous;
      };
    },

    readGitRemotes: async () => (typeof git === 'object' ? (git.remotes ?? []) : []),

    // A pose with no repository, or one whose git read fails, knows nothing of any folder.
    folderHistory: async (_projectRoot: string, folder: string): Promise<FolderHistory> => {
      if (typeof git !== 'object') return { held: 'unknown' };
      const gone = git.gone?.find((entry) => entry.folder === folder);
      if (!gone) return { held: 'never' };
      if (gone.deletedIn === null) return { held: 'in-last-commit' };
      return { held: 'deleted', commit: gone.deletedIn };
    },

    readGitInfo: async (_projectRoot: string, options?: { branchOverride?: string }) => {
      // THE WORDING IS GIT'S OWN. `readGitInfoFromDisk` degrades on the stderr of a failed
      // `git rev-parse HEAD` (see ../helpers/gitFailureReason), and this is the exact
      // sentence git 2.x has printed for that failure since 1.8.5 (2013): a folder with no `.git`
      // anywhere above it. A posed `git: 'none'` must fail with that same sentence, or a screen
      // built on the pose is proof of nothing about the real failure it stands in for.
      if (git === 'none') {
        return degradeGitInfo(
          statedError('fatal: not a git repository (or any of the parent directories): .git')
        );
      }
      if (git === 'unavailable') return degradeGitInfo(statedError('the git read failed'));

      if (git.historyFetchRefused !== undefined) {
        emit({ kind: 'git-history-fetch-refused', reason: git.historyFetchRefused });
      }

      return {
        // `--git-branch` overrides whatever git said, on a posed run exactly as on a live one.
        branchName: options?.branchOverride ?? git.branch,
        commitHash: git.commit,
        // The commit's SUBJECT LINE. The contract does not carry one and a pose may not
        // supply a sentence, so it is stated here once: nothing the tool prints reads this
        // field - it is composed into the `openBuild` payload and nowhere else.
        commitName: 'unknown',
        isDirty: git.dirty,
      };
    },
  };
}

/* ========================================================================== */

/** An error whose printed form is the sentence it was given, and nothing about this machine. */
function statedError(message: string): Error {
  const error = new Error(message);
  error.stack = `Error: ${message}`;
  return error;
}
