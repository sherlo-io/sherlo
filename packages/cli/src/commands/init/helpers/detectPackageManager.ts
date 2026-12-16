/**
 * WHICH PACKAGE MANAGER A FOLDER USES, as package-manager-detector names it, read off the project
 * itself: its lockfile, or package.json's `packageManager` field. Nothing is guessed: a folder with
 * neither stops setup with a refusal that names no tool, as npm or any other pick may not be the
 * person's. Setup checks the app first, so the stop comes before anything was changed.
 *
 * The detector tells modern Yarn (2 and newer, `yarn@berry`) only by a `packageManager`
 * field; a project without one, whose yarn.lock modern Yarn wrote, would be read as Yarn 1 and get
 * Yarn 1's commands and output reading. So a `yarn` answer is checked against what modern Yarn
 * leaves behind in the folder holding the lockfile: the `__metadata:` block it writes at the top of
 * every yarn.lock (Yarn 1 never writes it), or the `yarnPath:` its .yarnrc.yml points at a
 * checked-in Yarn release with.
 */
import path from 'path';
import { type Agent, detect, LOCKS } from 'package-manager-detector';
import { getCwd, throwError } from '../../../helpers';
import foldersUpToRoot from '../../../helpers/foldersUpToRoot';
import isFile from '../../../helpers/isFile';
import nearestFolderHolding from '../../../helpers/nearestFolderHolding';
import { readProjectJson } from '../../../helpers/projectJson';
import { renderNoPackageManager, renderTwoLockfiles } from '../../../render/initAppRefusals';
import { readIfThere } from '../../../seams/iosConfiguration';

async function detectPackageManager(folder: string): Promise<Agent> {
  refuseTwoLockfiles(folder);

  const agent = (await detect({ cwd: folder }))?.agent;
  if (agent === undefined) return throwError(renderNoPackageManager());
  if (agent !== 'yarn') return agent;

  const lockFolder = folderHoldingYarnLock(folder);
  if (lockFolder === undefined) return agent;
  return isModernYarnFolder(lockFolder) ? 'yarn@berry' : agent;
}

export default detectPackageManager;

/** The lock file a package manager writes (npm's first, `package-lock.json`); none for Yarn 2+. */
export function lockFileOf(agent: Agent): string | undefined {
  return Object.keys(LOCKS).find((lockfile) => LOCKS[lockfile] === agent);
}

/* ========================================================================== */

/**
 * TWO MANAGERS' LOCKFILES ARE REFUSED, NEVER PICKED BETWEEN: the detector stops at the nearest
 * folder holding any lockfile and, with no `packageManager` field there, takes the first in its own
 * order (bun, deno, pnpm, yarn, npm), which says nothing about which one the person runs. A field
 * there settles it, as it settles it for the detector. bun.lock beside bun.lockb is one manager.
 */
function refuseTwoLockfiles(folder: string): void {
  // The root folder is not searched.
  for (const directory of foldersUpToRoot(path.resolve(folder)).slice(0, -1)) {
    const lockfiles = Object.keys(LOCKS).filter((lockfile) =>
      isFile(path.join(directory, lockfile))
    );
    if (lockfiles.length > 0) {
      const managers = new Set(lockfiles.map((lockfile) => LOCKS[lockfile]));
      if (managers.size > 1 && !hasPackageManagerField(directory)) {
        throwError(
          renderTwoLockfiles({
            lockfiles: lockfiles.map((lockfile) =>
              path.relative(getCwd(), path.join(directory, lockfile))
            ),
            managers: [...managers],
          })
        );
      }
      return;
    }
  }
}

/** What the folder's package.json holds in its `packageManager` field, as written. */
function packageManagerField(folder: string): unknown {
  return readProjectJson(folder, 'package.json')?.packageManager;
}

/** Whether the folder's package.json names a package manager in its `packageManager` field. */
export function hasPackageManagerField(folder: string): boolean {
  return typeof packageManagerField(folder) === 'string';
}

/**
 * The nearest folder at or above this one with a yarn.lock, walked as the detector walks: Yarn's
 * project folder.
 */
export function folderHoldingYarnLock(folder: string): string | undefined {
  return nearestFolderHolding(path.resolve(folder), 'yarn.lock', { rootCounts: false });
}

function isModernYarnFolder(lockFolder: string): boolean {
  const lockText = readIfThere(path.join(lockFolder, 'yarn.lock')) ?? '';
  if (/^__metadata:/m.test(lockText)) return true;

  const yarnrcText = readIfThere(path.join(lockFolder, '.yarnrc.yml')) ?? '';
  return /^yarnPath:/m.test(yarnrcText);
}
