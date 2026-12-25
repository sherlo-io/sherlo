/**
 * Fail-soft reader for the SDK protocol version a bundled build requires.
 *
 * Unlike init's getPackageVersion (which enforces that the located
 * package.json's `name` matches the specifier and throws otherwise), this
 * reader has no such guard: an npm-aliased install
 * (`@sherlo/react-native-storybook@npm:@sherlo-io/react-native-storybook@x`)
 * resolves to a package.json whose `name` differs from the specifier, but
 * whose `version` is still the real protocol-version requirement. The
 * returned value is the BASE semver (major.minor.patch) of that resolved
 * version - any prerelease/build-metadata suffix (e.g. the `-test.<run-id>`
 * or `-dev.<n>` tag a CI-republished build carries) is stripped, since it
 * marks how the build was produced, not which protocol it implements. Any
 * failure - missing package, unreadable/invalid package.json, missing
 * version field, unparseable version - degrades to `undefined`; this reader
 * never throws.
 */
import { readFileSync } from 'fs';
import { findSdkPackageJsonPath, toBaseSemver } from '../helpers/sdkPackage';

export function readBundledSdkProtocolVersion(projectRoot: string): string | undefined {
  const packageJsonPath = findSdkPackageJsonPath(projectRoot);
  if (!packageJsonPath) {
    return undefined;
  }

  try {
    const packageJson = JSON.parse(readFileSync(packageJsonPath, 'utf8'));
    return typeof packageJson.version === 'string' ? toBaseSemver(packageJson.version) : undefined;
  } catch {
    return undefined;
  }
}

export default readBundledSdkProtocolVersion;
