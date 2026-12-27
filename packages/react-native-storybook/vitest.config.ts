import { defineConfig } from "vitest/config";
import path from "path";

// A machine that runs several jobs side by side sets BRAIN_SLOT_CPUS to this run's share of its
// cores, so the run does not take them all. Unset (a plain local run, or CI), vitest's own default.
const slotCpus = Number(process.env.BRAIN_SLOT_CPUS);
const maxWorkers = slotCpus > 0 ? slotCpus : undefined;

export default defineConfig({
  resolve: {
    alias: {
      // react-native/index.js uses Flow syntax (`import typeof`) that Vite/Rollup
      // cannot parse. Alias to a minimal stub for the test environment.
      "react-native": path.resolve(__dirname, "src/__tests__/__mocks__/react-native.ts"),
      // The package's source is not plain JavaScript either.
      "react-native-safe-area-context": path.resolve(
        __dirname,
        "src/__tests__/__mocks__/react-native-safe-area-context.ts",
      ),
      // expo-dev-menu is an optional native peer dependency not installed in dev.
      "expo-dev-menu": path.resolve(__dirname, "src/__tests__/__mocks__/expo-dev-menu.ts"),
    },
  },
  test: {
    // Today's tests sit in src/__tests__, and the others beside what they test, in a __tests__ folder
    // under src/ or metro/.
    include: [
      "src/__tests__/**/*.test.ts",
      "src/**/__tests__/**/*.test.{ts,tsx}",
      "metro/__tests__/**/*.test.js",
    ],
    globals: true,
    // Vitest 5 clears every mock between tests by default; these tests read calls a beforeAll made.
    clearMocks: false,
    maxWorkers,
    setupFiles: ["@sherlo-io/time-limits/vitest-setup", "./src/__tests__/freshRegistry.ts"],
    // A test file over five seconds fails the run, naming itself: the limit every suite shares.
    reporters: ["default", ["@sherlo-io/time-limits/vitest", { limit: "ordinary" }]],
  },
});
