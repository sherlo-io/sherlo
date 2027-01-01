/**
 * WHAT GIT SAYS ABOUT EACH FILE, last 12 months - one `git log --numstat`, no blame.
 *
 * Rework is counted from line totals alone: a commit that deletes lines from a file takes them
 * from the lines earlier commits added to that file in the 21 days before, oldest first. A
 * commit that touches more than SWEEP_FILES files is a sweep (a rename, a format) and says
 * nothing about any one file, so it counts for none.
 *
 * Fix commits count only when at least FIX_SHARE of the repo's commit subjects are `fix:` ones:
 * a repo that does not write them that way would be ranked on a handful of lucky matches. A
 * shallow clone is read as far as it goes, and says its history may be cut.
 *
 * A clone made without file contents (`--filter=blob:none`) would download them one commit at a time
 * to count lines. Git is told to use no remote, so it says at once that it cannot.
 */
import path from 'path';
import { quotedShellWord } from '../../helpers';
import { workstation } from '../../seams';
import type { FileHistory } from './suggestItems';

const REWORK_DAYS = 21;
const SWEEP_FILES = 30;
const FIX_SHARE = 0.05;
const FIX_SUBJECT = /^fix(\([^)]*\))?!?:/i;
const REVERT_SUBJECT = /^Revert "/;

/**
 * The history of the files in the app's folder and in `packageFolders`, every path from the app's
 * folder. `history` is undefined when git cannot read it, which is not a file with no commits.
 */
export async function gitHistory(
  projectRoot: string,
  packageFolders: string[]
): Promise<{ history: Map<string, FileHistory> | undefined; shallow: boolean }> {
  const history = new Map<string, FileHistory>();
  let output: string;
  let shallow: boolean;
  /** The app's folder from the top of the repository, where git's own paths start; '' at the top. */
  let appFolder: string;
  try {
    const answers = await workstation().readGit({
      command: 'git rev-parse --is-shallow-repository --show-prefix',
      projectRoot,
    });
    const [isShallow, prefix = ''] = answers.split('\n');
    shallow = isShallow.trim() === 'true';
    appFolder = prefix.trim();
  } catch {
    return { history: undefined, shallow: false };
  }
  // Git refuses the whole command for one folder outside the repository.
  const folders = packageFolders.filter(
    (folder) => !path.posix.join(appFolder, folder).startsWith('..')
  );
  try {
    output = await workstation().readGit({
      command:
        'git -c protocol.allow=never -c core.quotePath=false -c diff.relative=false log ' +
        '--since="12 months ago" --no-merges --no-renames --numstat --format="@@%ct%x09%s" ' +
        `-- ${['.', ...folders.map(quotedShellWord)].join(' ')}`,
      projectRoot,
    });
  } catch {
    return { history: undefined, shallow };
  }

  type Commit = {
    time: number;
    subject: string;
    files: { file: string; added: number; deleted: number }[];
  };
  const commits: Commit[] = [];
  for (const line of output.split('\n')) {
    if (line.startsWith('@@')) {
      const [time, ...subject] = line.slice(2).split('\t');
      commits.push({ time: Number(time), subject: subject.join('\t'), files: [] });
    } else if (line.includes('\t') && commits.length > 0) {
      const [added, deleted, file] = line.split('\t');
      if (added !== '-') {
        commits[commits.length - 1].files.push({
          file: path.posix.relative(appFolder, file),
          added: Number(added),
          deleted: Number(deleted),
        });
      }
    }
  }

  const countsFixes =
    commits.length > 0 &&
    commits.filter((commit) => FIX_SUBJECT.test(commit.subject)).length / commits.length >=
      FIX_SHARE;
  const pools = new Map<string, { time: number; left: number }[]>();
  for (const commit of commits.reverse()) {
    if (commit.files.length > SWEEP_FILES) continue;
    for (const { file, added, deleted } of commit.files) {
      const entry = history.get(file) ?? { changes: 0, rework: 0, reverts: 0, fixes: 0 };
      entry.changes += 1;
      if (REVERT_SUBJECT.test(commit.subject)) entry.reverts += 1;
      if (countsFixes && FIX_SUBJECT.test(commit.subject)) entry.fixes += 1;

      const pool = (pools.get(file) ?? []).filter(
        (written) => commit.time - written.time <= REWORK_DAYS * 86400
      );
      let toTake = deleted;
      for (const written of pool) {
        const taken = Math.min(written.left, toTake);
        written.left -= taken;
        toTake -= taken;
        entry.rework += taken;
      }
      pool.push({ time: commit.time, left: added });
      pools.set(
        file,
        pool.filter((written) => written.left > 0)
      );
      history.set(file, entry);
    }
  }
  return { history, shallow };
}
