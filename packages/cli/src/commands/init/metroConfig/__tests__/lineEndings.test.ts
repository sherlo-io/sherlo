import { describe, expect, it } from 'vitest';
import { rewriteMetroConfig } from '../writeMetroConfigUpdate';

/** A METRO CONFIG WRITTEN ON WINDOWS: every line ends with CRLF. */
const WINDOWS_CONFIG = [
  "const { getDefaultConfig } = require('expo/metro-config');",
  "const withStorybook = require('@storybook/react-native/metro/withStorybook');",
  '',
  'const config = getDefaultConfig(__dirname);',
  '',
  'module.exports = withStorybook(config);',
  '',
].join('\r\n');

const WINDOWS_CONFIG_WITHOUT_STORYBOOK = [
  "const { getDefaultConfig } = require('expo/metro-config');",
  '',
  'const config = getDefaultConfig(__dirname);',
  '',
  'module.exports = config;',
  '',
].join('\r\n');

describe('writeMetroConfigUpdate line endings', () => {
  it('keeps CRLF line endings when it rewrites the Metro config', () => {
    for (const config of [WINDOWS_CONFIG, WINDOWS_CONFIG_WITHOUT_STORYBOOK]) {
      const rewritten = rewriteMetroConfig(config);

      expect(rewritten).toContain('@sherlo/react-native-storybook/withStorybook');
      expect(rewritten).not.toMatch(/(?<!\r)\n/);
    }
  });
});
