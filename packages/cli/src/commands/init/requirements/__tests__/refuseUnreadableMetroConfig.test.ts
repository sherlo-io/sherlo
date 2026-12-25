import fs from 'fs';
import path from 'path';
import os from 'os';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

let tmpDir: string;

beforeEach(async () => {
  tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'sherlo-req-test-'));
});

afterEach(async () => {
  await fs.promises.rm(tmpDir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

vi.mock('../../../../seams/getCwd', () => ({ default: vi.fn() }));
vi.mock('../../../../helpers/throwError', () => ({
  default: vi.fn((opts: { message: string; below: string }) => {
    throw new Error(opts.message + opts.below);
  }),
}));

async function check(metroConfig: string | null): Promise<void> {
  if (metroConfig !== null) {
    await fs.promises.writeFile(path.join(tmpDir, 'metro.config.js'), metroConfig, 'utf-8');
  }

  const { default: getCwd } = await import('../../../../seams/getCwd');
  vi.mocked(getCwd).mockReturnValue(tmpDir);

  const { default: refuseUnreadableMetroConfig } = await import('../refuseUnreadableMetroConfig');

  return refuseUnreadableMetroConfig();
}

describe('the project check refuses only a Metro config setup cannot wire', () => {
  it("passes a config with Storybook's withStorybook, which the Metro step points at Sherlo's", async () => {
    await expect(
      check(`const withStorybook = require('@storybook/react-native/metro/withStorybook');
module.exports = withStorybook(config);`)
    ).resolves.toBeUndefined();
  });

  it('passes a project with no Metro config, which the Metro step writes', async () => {
    await expect(check(null)).resolves.toBeUndefined();
  });

  it('passes the factory shape, already wired for Sherlo', async () => {
    await expect(
      check(`const withStorybook = require('@storybook/react-native/metro/withStorybook');
const { createSherloStorybook } = require('@sherlo/react-native-storybook/metro');
const withSherloStorybook = createSherloStorybook(withStorybook);
module.exports = withSherloStorybook(defaultConfig, { enabled: true });`)
    ).resolves.toBeUndefined();
  });

  it('passes a config with no withStorybook, which the Metro step wraps', async () => {
    await expect(check(`module.exports = getDefaultConfig(__dirname);`)).resolves.toBeUndefined();
  });

  it('refuses exactly when the shared state read says unreadable', async () => {
    const configs = [
      null,
      'module.exports = getDefaultConfig(__dirname);',
      'export default config;',
      'module.exports = async () => ({ resolver: {} });',
      'export default () => config;',
      'module.exports = {',
      'const x = 1;',
    ];

    const outcomes = [];
    for (const config of configs) {
      const refused = await check(config).then(
        () => false,
        () => true
      );
      const { default: readMetroConfigState } =
        await import('../../../../seams/metroConfig/readMetroConfigState');
      outcomes.push({ config, refused, unreadable: readMetroConfigState().unreadable });
      await fs.promises.rm(path.join(tmpDir, 'metro.config.js'), { force: true });
    }

    expect(outcomes.map((outcome) => outcome.refused)).toEqual(
      outcomes.map((outcome) => outcome.unreadable)
    );
    expect(outcomes.map((outcome) => outcome.refused)).toEqual([
      false,
      false,
      false,
      true,
      true,
      true,
      true,
    ]);
  });

  it("refuses an ES module config with the lines in that file's own import form", async () => {
    const refusal = await check(
      "import { getDefaultConfig } from 'expo/metro-config';\nexport default () => getDefaultConfig(__dirname);"
    ).then(
      () => '',
      (error: Error) => error.message
    );

    expect(refusal).toContain('import withStorybook from');
    expect(refusal).not.toContain('require(');
  });

  it('refuses a config exported as a function, naming the file setup cannot edit', async () => {
    await expect(check(`module.exports = async () => ({ resolver: {} });`)).rejects.toThrow(
      "Setup can't edit metro.config.js"
    );
  });
});
