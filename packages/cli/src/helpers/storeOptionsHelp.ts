/**
 * THE HELP WORDS OF THE FLAGS THAT NAME WHERE SHERLO KEEPS WHAT IT MADE on this machine: the local
 * build cache (`sherlo test`, `sherlo build`) and the kept bundles (`sherlo bundle`). Both live in
 * Sherlo's cache folder (../commands/test/appBuild/cacheFolder), and both stay out of `--help`.
 * `start.ts` lists them.
 */
import { KEEP_BUNDLES_OPTION } from '../constants';
import { BUILD_CACHE_OPTION } from '../commands/test/appBuild/buildSettings';
import { CACHE_DIR_ENV_VAR } from '../commands/test/appBuild/cacheFolder';

/** The flags as `--help` words them, keyed by the option's name. */
export const STORE_OPTION_DEFINITION: Record<string, [string, string]> = {
  [BUILD_CACHE_OPTION]: [
    '--build-cache <dir>',
    'Where app builds are kept between runs (default: build-cache in ' +
      `${CACHE_DIR_ENV_VAR}, else in the computer's cache folder). A build whose native code and build settings are ` +
      'unchanged is taken from here instead of compiled.',
  ],
  // The honest limit is said here too: the key trusts node_modules (../commands/bundle/keptBundle).
  [KEEP_BUNDLES_OPTION]: [
    '--keep-bundles [dir]',
    'Keep each bundle made, and reuse it while nothing it was made from has changed (default: ' +
      `kept-bundles in ${CACHE_DIR_ENV_VAR}, else in the computer's cache folder). It trusts ` +
      'that node_modules is what the lockfile says.',
  ],
};
