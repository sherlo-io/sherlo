/**
 * The help words of the flags that name where Sherlo keeps what it made (../storeOptionsHelp):
 * each names its flag, and says where its folder is when the flag names none.
 */
import { describe, expect, it } from 'vitest';
import { STORE_OPTION_DEFINITION } from '../storeOptionsHelp';

describe('the help words of the store flags', () => {
  it('the build cache and the kept bundles each name their flag and their folder in the cache folder', () => {
    const [buildCacheFlag, buildCacheWords] = STORE_OPTION_DEFINITION.buildCache;
    const [keepBundlesFlag, keepBundlesWords] = STORE_OPTION_DEFINITION.keepBundles;

    expect(buildCacheFlag).toBe('--build-cache <dir>');
    expect(buildCacheWords).toContain('build-cache in SHERLO_CACHE_DIR');
    expect(keepBundlesFlag).toBe('--keep-bundles [dir]');
    expect(keepBundlesWords).toContain('kept-bundles in SHERLO_CACHE_DIR');
  });

  it('the kept bundles say what they trust', () => {
    expect(STORE_OPTION_DEFINITION.keepBundles[1]).toContain(
      'It trusts that node_modules is what the lockfile says.'
    );
  });
});
