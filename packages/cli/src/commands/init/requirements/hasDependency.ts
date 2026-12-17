import { readFile } from "fs/promises";
import { getErrorWithCustomMessage, throwError } from "../../../helpers";
import { declaredDependencies } from "../../../helpers/projectJson";
import findPackageJsonPaths from "./findPackageJsonPaths";

async function hasDependency(
  packageJsonPath: string | null,
  packageName: string,
): Promise<boolean> {
  if (!packageJsonPath) return false;

  const dependencies = await readAllDependencies(packageJsonPath);

  return !!dependencies[packageName];
}

export default hasDependency;

/** Whether THIS APP's own package.json, or the monorepo root's (shared by every app), lists it. */
export async function isDeclared(packageName: string): Promise<boolean> {
  const { current, monorepoRoot } = await findPackageJsonPaths();

  return (
    (await hasDependency(current, packageName)) || (await hasDependency(monorepoRoot, packageName))
  );
}

/* ========================================================================== */

/** The declared dependencies (declaredDependencies) of the package.json at this path. */
export async function readAllDependencies(
  packageJsonPath: string,
): Promise<Record<string, string>> {
  let packageJson;

  try {
    packageJson = JSON.parse(await readFile(packageJsonPath, "utf-8"));
  } catch (error) {
    throwError({
      type: "unexpected",
      error: getErrorWithCustomMessage(error, `Invalid ${packageJsonPath}`),
    });
  }

  return declaredDependencies(packageJson);
}
