/**
 * WHERE THE APP'S STORYBOOK FOLDER IS, found the way Sherlo's Metro wrapper finds it
 * (packages/react-native-storybook/metro/ensureStorybookRequires.js, resolveConfigDir): the
 * `configPath` the Metro config gives withStorybook, else `.rnstorybook` (Storybook 9 and later),
 * else `.storybook` (Storybook 8, kept by an app upgraded from it). Setup's every look at the folder
 * - which setup the app uses, which stories are its own, the next steps' file names - asks here, so
 * none of them names a folder the app does not have.
 *
 * An app upgraded from 8 keeps `.storybook`, and a lookup of
 * `.rnstorybook` alone counted its examples as the app's stories and named a missing folder.
 */
import fs from 'fs';
import path from 'path';
import getCwd from '../../../helpers/getCwd';
import getMetroConfigPath from '../metroConfig/getMetroConfigPath';
import readMetroConfigCode from '../metroConfig/readMetroConfigCode';

/** The folder Storybook 9 and later lays its files in, the one setup's installer writes. */
export const NEWEST_STORYBOOK_FOLDER = '.rnstorybook';

/** Storybook's own default folders, newest first - the order the Metro wrapper tries them in. */
export const DEFAULT_STORYBOOK_FOLDERS = [NEWEST_STORYBOOK_FOLDER, '.storybook'];

/**
 * The folder relative to the app's folder (`.storybook`), or null when the app has none.
 *
 * A `configPath` read from the Metro config's parsed code: a plain string is resolved against the
 * app's folder, as the wrapper's `path.resolve(projectRoot, configPath)` does; one built from
 * `__dirname` against the Metro config's own folder, which is not the app's when the config lives
 * in `.config/`. A variable the config sets to a string or to `__dirname`, and `process.cwd()`, are
 * followed (./metroConfig/readMetroConfigCode). Any other computed value cannot be known without
 * running the config, so the defaults are tried as if none were given.
 */
function storybookFolder(): string | null {
  const metroConfigPath = getMetroConfigPath();
  const configPath = metroConfigPath
    ? readMetroConfigCode(fs.readFileSync(metroConfigPath, 'utf8'))?.configPath
    : null;
  if (metroConfigPath && configPath) {
    const base = configPath.against === 'config-folder' ? path.dirname(metroConfigPath) : getCwd();
    return path.relative(getCwd(), path.resolve(base, configPath.path)) || '.';
  }

  return DEFAULT_STORYBOOK_FOLDERS.find((name) => fs.existsSync(path.join(getCwd(), name))) ?? null;
}

export default storybookFolder;

/**
 * The folder's `index` or `main` file as the app has it (`.storybook/main.js`), so a next step names
 * the file the person opens, never a guess. With none there yet, the `.ts` Storybook's installer
 * writes.
 */
export function storybookFile(folder: string, baseName: 'index' | 'main'): string {
  const base = path.posix.join(folder, baseName);
  return firstExistingFile(getCwd(), [base]) ?? `${base}.ts`;
}

/**
 * The first file that exists in `root` among each of `baseNames` (from `root`, written with
 * `/`), the base names in order, each found by the SDK's own search
 * (packages/react-native-storybook/metro/sourceFiles.js, `index.ts` before `index.tsx`) in the
 * `order` it names; the file as `base + extension` from `root`, or null when none exists. Only the
 * answer is made relative here: the search is the SDK's.
 */
export function firstExistingFile(
  root: string,
  baseNames: string[],
  order: 'typescript-first' | string[] = 'typescript-first'
): string | null {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const sourceFiles = require('../../../../../react-native-storybook/metro/sourceFiles') as {
    firstExistingSourceFile(basePath: string, order: 'typescript-first' | string[]): string | null;
  };
  for (const baseName of baseNames) {
    const found = sourceFiles.firstExistingSourceFile(path.join(root, baseName), order);
    if (found) return baseName + path.extname(found);
  }
  return null;
}
