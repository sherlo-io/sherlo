/**
 * What the bundler's stand-in of each mocked module imports. It loads the SDK's own engine, so a
 * stand-in reads the fakes the SDK switched on.
 */
export { createLazyMockable } from './mocking';
