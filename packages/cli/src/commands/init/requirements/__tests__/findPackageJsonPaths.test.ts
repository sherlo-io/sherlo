import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../../seams/getCwd', () => ({ default: vi.fn() }));
vi.mock('../../../../helpers/throwError', () => ({
  default: vi.fn((options: { message?: string; error?: Error }) => {
    throw options.error ?? new Error(options.message);
  }),
}));

let tmpDir: string;

beforeEach(async () => {
  tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'sherlo-req-test-'));
  const { default: getCwd } = await import('../../../../seams/getCwd');
  vi.mocked(getCwd).mockReturnValue(tmpDir);
});

afterEach(async () => {
  await fs.promises.rm(tmpDir, { recursive: true, force: true });
});

describe('package files are found in the project', () => {
  it("a renamed package's package.json is found by folder, not by its name field", async () => {
    const folder = path.join(tmpDir, 'node_modules', 'storybook-alias');
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(
      path.join(folder, 'package.json'),
      JSON.stringify({ name: '@storybook/react-native', version: '9.0.0' })
    );
    const { findInstalledPackageJsonPath } = await import('../../../../seams/getPackageVersion');

    expect(findInstalledPackageJsonPath('storybook-alias')).toBe(path.join(folder, 'package.json'));
    expect(findInstalledPackageJsonPath('@storybook/react-native')).toBeNull();
  });

  it('a package installed in a folder above the app is found, as a workspace hoists it', async () => {
    const folder = path.join(tmpDir, 'node_modules', 'hoisted');
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, 'package.json'), '{}');
    const app = path.join(tmpDir, 'apps', 'mobile');
    fs.mkdirSync(app, { recursive: true });
    const { findInstalledPackageJsonPath } = await import('../../../../seams/getPackageVersion');

    expect(findInstalledPackageJsonPath('hoisted', app)).toBe(path.join(folder, 'package.json'));
  });

  it('a package installed at the top of the disk is found there', async () => {
    const topFile = path.join(path.parse(tmpDir).root, 'node_modules', 'hoisted', 'package.json');
    const exists = vi.spyOn(fs, 'existsSync').mockImplementation((file) => file === topFile);
    const { findInstalledPackageJsonPath } = await import('../../../../seams/getPackageVersion');

    try {
      expect(findInstalledPackageJsonPath('hoisted', tmpDir)).toBe(topFile);
    } finally {
      exists.mockRestore();
    }
  });
});
