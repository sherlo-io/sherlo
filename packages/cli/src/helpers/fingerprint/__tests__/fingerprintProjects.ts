/** The app projects whose fingerprints the tests take, and the taking of one. */
import { expect } from 'vitest';
import { openOutsideWorld, type OutsideWorld } from '../../../__tests__/outsideWorld';
import { writeFiles, type ProjectFiles } from '../../../__tests__/outsideWorld/project';
import { computeBaseFingerprint } from '../index';

export const HASH = /^[a-f0-9]{64}$/;
/** An event the fixture's fingerprint config raises whenever the library loads it. */
export const CONFIG_LOAD = 'fixture-config-load';

/** Keeps the library from starting React Native's own autolinking, which no fixture installs. */
export const FINGERPRINT_CONFIG = `module.exports = {
  useRNCoreAutolinkingFromExpo: true,
  get extraSources() {
    process.emit('${CONFIG_LOAD}');
    return [];
  },
};`;

export const BARE: ProjectFiles = {
  'fingerprint.config.js': FINGERPRINT_CONFIG,
  'android/app/build.gradle':
    'android {\n  applicationId "com.example"\n  versionCode 1\n  versionName "1.0.0"\n}\n',
  'ios/App/Info.plist':
    '<dict>\n<key>Name</key>\n<string>app</string>\n<key>CFBundleVersion</key>\n<string>1</string>\n</dict>\n',
  'ios/Podfile.lock': 'PODS:\n  - boost (1.84.0)\n\nCOCOAPODS: 1.15.2\n',
  'Gemfile.lock': 'GEM\n  specs:\n    cocoapods (1.15.2)\n',
  'yarn.lock': 'left-pad@1.0.0:\n  version "1.0.0"\n',
  'babel.config.js': "module.exports = { presets: ['module:@react-native/babel-preset'] };",
};

/** Stands in for Expo, which reads the app config the fingerprint hashes. */
export const EXPO: ProjectFiles = {
  'fingerprint.config.js': FINGERPRINT_CONFIG,
  'node_modules/expo/package.json': { name: 'expo', version: '52.0.0' },
  'node_modules/expo/config.js': `const fs = require('fs');
const path = require('path');
exports.getConfig = (root) => ({
  exp: {
    ...JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8')).expo,
    builtFor: [process.env.NODE_ENV, process.env.SHERLO_BUILD, process.env.npm_lifecycle_event],
  },
});`,
  'node_modules/@expo/env/package.json': { name: '@expo/env', version: '1.0.0' },
  'node_modules/@expo/env/index.js': 'exports.load = () => {};',
};

export const appJson = (expo: object = {}) => ({ expo: { name: 'app', slug: 'app', ...expo } });

/** The outside world with no native module linked. */
export async function openFingerprintWorld(): Promise<OutsideWorld> {
  const world = await openOutsideWorld();
  world.programs.on('npx', { argsInclude: 'resolve', stdout: '{"modules":[]}' });
  world.programs.on('npx', { argsInclude: 'react-native config', stdout: '{"dependencies":{}}' });
  return world;
}

export function install(projectRoot: string, name: string, version: string): void {
  writeFiles(projectRoot, { [`node_modules/${name}/package.json`]: { name, version } });
}

export async function hashes(projectRoot: string) {
  return hashesOf(await computeBaseFingerprint(projectRoot));
}

export function hashesOf({ android, ios }: Awaited<ReturnType<typeof computeBaseFingerprint>>) {
  expect(android.hash, android.debugMessage).toMatch(HASH);
  expect(ios.hash, ios.debugMessage).toMatch(HASH);
  return { android: android.hash, ios: ios.hash };
}
