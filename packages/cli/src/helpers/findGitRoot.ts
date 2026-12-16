import fs from 'fs';
import path from 'path';
import foldersUpToRoot from './foldersUpToRoot';

/**
 * The repository's root: the nearest folder at or above `folder` holding `.git` (a folder, or the
 * file a worktree has), null when none does.
 */
export default function findGitRoot(folder: string): string | null {
  return (
    foldersUpToRoot(path.resolve(folder)).find((current) =>
      fs.existsSync(path.join(current, '.git'))
    ) ?? null
  );
}
