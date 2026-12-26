export { default } from './detectBundler';
export { default as detectEntryFile } from './detectEntryFile';

// The rest is the one way in for the tests.
export * from './detectBundler';
export * from './detectEntryFile';
export * from './parseAndroidBundleCommand';
export * from './parseIosBundleCommand';
export * from './types';
