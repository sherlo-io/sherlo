import * as fs from 'fs';
import { createRequire } from 'module';
import * as path from 'path';
import { readProjectJson } from '../../../helpers/projectJson';

/**
 * The main entry the app's package.json names, as written (such as `index.ts` or
 * `expo-router/entry`), or `index.js` when it names none. For a file that requires the entry by
 * name; the file a bundler is handed is {@link detectEntryFile}.
 */
export function readMainAsWritten(projectRoot: string): string {
  const main = readProjectJson(projectRoot, 'package.json')?.main;
  return typeof main === 'string' && main.length > 0 ? main : 'index.js';
}

/**
 * The entry file the bundler is handed, found in the order Expo's own CLI finds it: a main that is
 * a path of the app stays as written; a main that node's resolution finds from the app's root as a
 * package's file (such as `expo-router/entry`) becomes that file's real path; no main is
 * `index.js`. A main naming a package the app depends on that is not installed is refused here,
 * before any bundler starts.
 */
function detectEntryFile(projectRoot: string): string {
  const main = readMainAsWritten(projectRoot);
  // A path of the app (its first part is a file or folder there, as `.` and `..` always are) comes
  // before a package of the same name, as in Expo.
  if (fs.existsSync(path.join(projectRoot, main.split('/')[0]))) return main;

  const appRequire = createRequire(path.join(projectRoot, 'package.json'));
  try {
    return fs.realpathSync(appRequire.resolve(main));
  } catch {
    // Not a file node finds in a package: an app's own file not written yet, or a missing package.
  }

  const packageName = main
    .split('/')
    .slice(0, main.startsWith('@') ? 2 : 1)
    .join('/');
  const packageJson = readProjectJson(projectRoot, 'package.json');
  const isDependency =
    packageName in { ...packageJson?.dependencies, ...packageJson?.devDependencies };
  const isInstalled = (appRequire.resolve.paths(packageName) ?? []).some((folder) =>
    fs.existsSync(path.join(folder, packageName))
  );
  if (isDependency && !isInstalled) {
    throw new Error(
      `The "main" field in ${path.join(projectRoot, 'package.json')} is "${main}", a file of the package ${packageName}, and that package is not installed in ${projectRoot}. Sherlo stopped before bundling, so nothing was uploaded and nothing was tested. Install the app's packages with the package manager the app uses, then run npx sherlo test again.`
    );
  }
  return main;
}

export default detectEntryFile;
