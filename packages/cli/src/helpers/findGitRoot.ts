import path from 'path';
import nearestFolderHolding from './nearestFolderHolding';

/**
 * The repository's root: the nearest folder at or above `folder` holding `.git` (a folder, or the
 * file a worktree has), null when none does.
 */
export default function findGitRoot(folder: string): string | null {
  return nearestFolderHolding(path.resolve(folder), '.git', { rootCounts: true }) ?? null;
}
