import { defineConfig } from 'vitest/config';
import { LIVE_WEB_APP } from './src/helpers/getAppDomain';

// A machine that runs several jobs side by side sets BRAIN_SLOT_CPUS to this run's share of its
// cores, so the run does not take them all. Unset (a plain local run, or CI), vitest's own default.
const slotCpus = Number(process.env.BRAIN_SLOT_CPUS);
const maxWorkers = slotCpus > 0 ? slotCpus : undefined;

export default defineConfig({
  test: {
    include: [
      'src/**/__tests__/**/*.test.ts',
      // The GitHub Action's library (../../actions/lib) is the OTHER SIDE of this
      // CLI's stdout contract: the CLI prints `key=value` lines, the action parses
      // them and resolves which installed CLI to run. Both halves run in ONE suite
      // so a change to the printed keys cannot pass while the parser still expects
      // the old ones. The action ships as plain .mjs with no build and no deps, so
      // it needs no package of its own.
      '../../actions/lib/__tests__/**/*.test.mjs',
    ],
    globals: true,
    // Vitest 5 clears every mock between tests by default; these tests rely on mocks keeping
    // their calls and results from one test to the next.
    clearMocks: false,
    maxWorkers,
    // No unit test starts a real `npx`: its start time depends on the machine, and a slow one
    // takes a test file past its limit.
    setupFiles: [
      '@sherlo-io/time-limits/vitest-setup',
      './src/commands/pose/__tests__/support/withoutNpx.ts',
    ],
    // A test file over five seconds fails the run, naming itself: the limit every suite shares.
    reporters: ['default', ['@sherlo-io/time-limits/vitest', { limit: 'ordinary' }]],
    // No test may touch this machine's keychain: a test that reaches the live saved logins keeps
    // them in the file, under the temporary folder it points XDG_CONFIG_HOME at. The keychain's
    // own cases hand the store a fake keychain instead.
    //
    // SHERLO_APP_URL fixes the web app every rendered link names to the live one, so a test
    // reads the same on every machine, whichever stage the API client was built for.
    env: { SHERLO_SAVED_LOGIN_STORE: 'file', SHERLO_APP_URL: LIVE_WEB_APP },
  },
});
