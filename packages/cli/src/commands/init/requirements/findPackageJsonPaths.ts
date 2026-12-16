import { findUp } from 'find-up';
import { existsSync } from 'fs';
import { readFile } from 'fs/promises';
import { dirname, join, relative } from 'path';
import getCwd from '../../../helpers/getCwd';
import nearestFolderHolding from '../../../helpers/nearestFolderHolding';
import throwError from '../../../helpers/throwError';
import { renderInvalidJson } from '../../../render/initAppRefusals';

async function findPackageJsonPaths(): Promise<{
  current: string | null;
  monorepoRoot: string | null;
}> {
  const cwd = getCwd();
  const currentPath = join(cwd, PACKAGE_JSON);

  const current = existsSync(currentPath) ? currentPath : null;

  // If current directory has package.json, check if it's monorepo root
  if (current && (await isMonorepoRoot(current))) {
    return { current, monorepoRoot: current };
  }

  // If not, look for monorepo root in parent directories
  const parentPath = await findUp(PACKAGE_JSON, {
    cwd: join(cwd, '..'),
  });

  const monorepoRoot = parentPath && (await isMonorepoRoot(parentPath)) ? parentPath : null;

  return { current, monorepoRoot };
}

export default findPackageJsonPaths;

/**
 * Finds node_modules/<packageName>/package.json from the project folder upward, by the folder the
 * package is installed in. An alias ("react-native": "npm:other@1") installs a package whose
 * name field differs from its folder, so the name is never compared. `from` is the project folder,
 * the command's own folder when not given.
 */
export function findInstalledPackageJsonPath(
  packageName: string,
  from: string = getCwd()
): string | null {
  const installedFile = join('node_modules', packageName, PACKAGE_JSON);
  const folder = nearestFolderHolding(from, installedFile, { rootCounts: true });
  return folder === undefined ? null : join(folder, installedFile);
}

/* ========================================================================== */

const PACKAGE_JSON = 'package.json';

async function isMonorepoRoot(packageJsonPath: string): Promise<boolean> {
  let packageJson;

  try {
    packageJson = JSON.parse(await readFile(packageJsonPath, 'utf-8'));
  } catch (error) {
    // The person's own file is at fault, not Sherlo: the parser's line and column, never a bug report.
    throwError(
      renderInvalidJson({
        path: relative(getCwd(), packageJsonPath) || packageJsonPath,
        reason: (error as Error).message,
      })
    );
  }

  // Check for workspaces in package.json (npm/yarn/bun)
  if (packageJson.workspaces) return true;

  return existsSync(pnpmWorkspaceFile(dirname(packageJsonPath)));
}

/** pnpm lists a monorepo's workspaces in this file beside the root package.json, not in it. */
export function pnpmWorkspaceFile(rootFolder: string): string {
  return join(rootFolder, 'pnpm-workspace.yaml');
}
