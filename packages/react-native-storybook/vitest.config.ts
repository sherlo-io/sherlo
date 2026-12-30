import { defineConfig } from 'vitest/config';
import path from 'path';

// A machine that runs several jobs side by side sets BRAIN_SLOT_CPUS to this run's share of its
// cores, so the run does not take them all. Unset (a plain local run, or CI), vitest's own default.
const slotCpus = Number(process.env.BRAIN_SLOT_CPUS);
const maxWorkers = slotCpus > 0 ? slotCpus : undefined;

const mockingEngine = path.resolve(__dirname, 'mocking-engine/index.js');

export default defineConfig({
  plugins: [
    {
      // The mocking engine is built CommonJS, and a require() in it goes to Node, past the alias
      // below, to the real react-native. As an import it gets the stub the rest of the SDK gets.
      name: 'mocking-engine-gets-the-react-native-stub',
      transform(code, id) {
        if (id.split('?')[0] !== mockingEngine) return null;
        const engine = code.replaceAll('require("react-native")', 'reactNativeStub');
        return { code: `import * as reactNativeStub from 'react-native';\n${engine}`, map: null };
      },
    },
  ],
  resolve: {
    alias: {
      // react-native/index.js uses Flow syntax (`import typeof`) that Vite/Rollup
      // cannot parse. Alias to a minimal stub for the test environment.
      'react-native': path.resolve(__dirname, 'src/__tests__/__mocks__/react-native.ts'),
      // The package's source is not plain JavaScript either.
      'react-native-safe-area-context': path.resolve(
        __dirname,
        'src/__tests__/__mocks__/react-native-safe-area-context.ts'
      ),
      // expo-dev-menu is an optional native peer dependency not installed in dev.
      'expo-dev-menu': path.resolve(__dirname, 'src/__tests__/__mocks__/expo-dev-menu.ts'),
    },
  },
  test: {
    // Today's tests sit in src/__tests__, and the others beside what they test, in a __tests__ folder
    // under src/ or metro/.
    include: ['src/__tests__/**/*.test.ts', 'src/**/__tests__/**/*.test.{ts,tsx}', 'metro/__tests__/**/*.test.js'],
    globals: true,
    // Vitest 5 clears every mock between tests by default; these tests read calls a beforeAll made.
    clearMocks: false,
    maxWorkers,
    setupFiles: ['@sherlo-io/time-limits/vitest-setup', './src/__tests__/freshRegistry.ts'],
    // A test file over five seconds fails the run, naming itself: the limit every suite shares.
    reporters: ['default', ['@sherlo-io/time-limits/vitest', { limit: 'ordinary' }]],
  },
});
