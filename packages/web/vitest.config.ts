import { defineConfig } from 'vitest/config';

// A machine that runs several jobs side by side sets BRAIN_SLOT_CPUS to this run's share of its
// cores, so the run does not take them all. Unset (a plain local run, or CI), vitest's own default.
const slotCpus = Number(process.env.BRAIN_SLOT_CPUS);
const maxWorkers = slotCpus > 0 ? slotCpus : undefined;

export default defineConfig({
  test: {
    include: ['src/**/__tests__/**/*.test.ts'],
    maxWorkers,
    setupFiles: ['@sherlo-io/time-limits/vitest-setup'],
    // A test file over five seconds fails the run, naming itself: the limit every suite shares.
    reporters: ['default', ['@sherlo-io/time-limits/vitest', { limit: 'ordinary' }]],
  },
});
