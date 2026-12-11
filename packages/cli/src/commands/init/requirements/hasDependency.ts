import { readFile } from 'fs/promises';
import { getErrorWithCustomMessage, throwError } from '../../../helpers';
import { declaredDependencies } from '../../../helpers/projectJson';

async function hasDependency(
  packageJsonPath: string | null,
  packageName: string
): Promise<boolean> {
  if (!packageJsonPath) return false;

  const dependencies = await readAllDependencies(packageJsonPath);

  return !!dependencies[packageName];
}

export default hasDependency;

/* ========================================================================== */

/** The declared dependencies (declaredDependencies) of the package.json at this path. */
export async function readAllDependencies(
  packageJsonPath: string
): Promise<Record<string, string>> {
  let packageJson;

  try {
    packageJson = JSON.parse(await readFile(packageJsonPath, 'utf-8'));
  } catch (error) {
    throwError({
      type: 'unexpected',
      error: getErrorWithCustomMessage(error, `Invalid ${packageJsonPath}`),
    });
  }

  return declaredDependencies(packageJson);
}
