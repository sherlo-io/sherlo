/** THE INSTALLED SDK - where its package.json is, and the version it is compared by. */
import { existsSync } from 'fs';
import { dirname, join } from 'path';
import { SHERLO_REACT_NATIVE_STORYBOOK_PACKAGE_NAME } from '../constants';

/**
 * Matches a leading major.minor.patch triplet followed by a prerelease
 * (`-...`), build-metadata (`+...`), or end-of-string boundary - so
 * `2.0.1abc` is rejected rather than truncated to `2.0.1`.
 */
const BASE_SEMVER_PATTERN = /^(\d+\.\d+\.\d+)(?:[-+]|$)/;

/**
 * The major.minor.patch of a version, or undefined when it has none. Every place that records or
 * sends an SDK protocol version goes through it, so a base build and a push compare alike.
 */
export function toBaseSemver(version: string): string | undefined {
  return BASE_SEMVER_PATTERN.exec(version)?.[1];
}

/** The installed SDK's package.json, found from its entry file; undefined when it is not installed. */
export function findSdkPackageJsonPath(projectRoot: string): string | undefined {
  try {
    const packagePath = require.resolve(SHERLO_REACT_NATIVE_STORYBOOK_PACKAGE_NAME, {
      paths: [projectRoot],
    });

    let currentDir = dirname(packagePath);
    for (;;) {
      const candidate = join(currentDir, 'package.json');
      if (existsSync(candidate)) return candidate;

      const parentDir = dirname(currentDir);
      if (parentDir === currentDir) return undefined;
      currentDir = parentDir;
    }
  } catch {
    // Not installed, or not resolvable: callers treat it as "no SDK to read".
    return undefined;
  }
}
