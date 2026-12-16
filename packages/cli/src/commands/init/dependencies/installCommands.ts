import { type Agent, resolveCommand } from 'package-manager-detector';
import { SHERLO_REACT_NATIVE_STORYBOOK_PACKAGE_NAME } from '../../../constants';

/**
 * The command as the tool runs it: Yarn 2+ gets `--json`, which alone lets it tell an error from a
 * warning (../../../render/installOutput). Every other manager runs the command as it is.
 */
export function withYarnJson(tool: Agent, command: string): string {
  return tool === 'yarn@berry' ? `${command} --json` : command;
}

/**
 * The package manager's own line, as a person types it: adding or removing these packages,
 * installing what package.json names (`npm i`), installing exactly what the lock file says
 * (`npm ci`), or running a package's command (`yarn dlx`, `npx`).
 */
export function managerCommand(
  tool: Agent,
  intent: 'add' | 'uninstall' | 'install' | 'frozen' | 'execute',
  packageSpecs: string[]
): string {
  // Each of these resolves for every manager package-manager-detector knows.
  const { command, args } = resolveCommand(tool, intent, packageSpecs)!;
  return `${command} ${args.join(' ')}`;
}

/**
 * The SDK a new install asks the package manager for. SHERLO_SDK_PATH
 * installs from local source: a .tgz through file: (a real copy into node_modules, which Metro and
 * EAS need to resolve it), a directory through portal: (a symlink, for directory-based dev
 * iteration). SHERLO_SDK_VERSION names a published version. Otherwise it is the range the running
 * CLI's version asks for ({@link sherloSdkVersionRange}).
 */
export function sherloSdkPackageSpec(
  localSdkPath: string | undefined,
  sdkVersion: string | undefined,
  runningCliVersion: string
): string {
  if (localSdkPath) {
    const localSdkProtocol = localSdkPath.endsWith('.tgz') ? 'file' : 'portal';
    return `${SHERLO_REACT_NATIVE_STORYBOOK_PACKAGE_NAME}@${localSdkProtocol}:${localSdkPath}`;
  }

  return `${SHERLO_REACT_NATIVE_STORYBOOK_PACKAGE_NAME}@${sdkVersion || sherloSdkVersionRange(runningCliVersion)}`;
}

/**
 * The SDK versions a CLI of this version asks for: a range on its major (`^3`), never its exact
 * version, because Yarn 4 refuses a version under a day old when it is named exactly (YN0016),
 * while from a range every manager takes the newest it allows. A prerelease CLI (`3.0.0-alpha.0`)
 * asks for its exact version: a `^` range never matches a prerelease.
 */
export function sherloSdkVersionRange(runningCliVersion: string): string {
  const isPrerelease = runningCliVersion.includes('-');
  return isPrerelease ? runningCliVersion : `^${runningCliVersion.split('.')[0]}`;
}
