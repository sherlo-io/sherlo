import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let tmpDir: string;

vi.mock('../../../../helpers/getCwd', () => ({ default: vi.fn() }));

beforeEach(async () => {
  tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'sherlo-storybook-folder-'));
  const { default: getCwd } = await import('../../../../helpers/getCwd');
  vi.mocked(getCwd).mockReturnValue(tmpDir);
});

afterEach(async () => {
  await fs.promises.rm(tmpDir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

async function folderOf(metroConfig: string | null): Promise<string | null> {
  if (metroConfig !== null) {
    await fs.promises.writeFile(path.join(tmpDir, 'metro.config.js'), metroConfig, 'utf-8');
  }
  const { default: storybookFolder } = await import('../storybookFolder');
  return storybookFolder();
}

describe("the folder Storybook runs from is the Metro config's configPath", () => {
  it('is the folder the config names as configPath, against the app folder', async () => {
    expect(
      await folderOf("module.exports = withStorybook(config, { configPath: 'custom/storybook' });")
    ).toBe(path.join('custom', 'storybook'));
  });

  it('is the default folder the app has when the config names none', async () => {
    await fs.promises.mkdir(path.join(tmpDir, '.storybook'));
    expect(await folderOf('module.exports = withStorybook(config);')).toBe('.storybook');
  });

  it('is the default folder the app has when there is no Metro config', async () => {
    await fs.promises.mkdir(path.join(tmpDir, '.rnstorybook'));
    expect(await folderOf(null)).toBe('.rnstorybook');
  });
});
