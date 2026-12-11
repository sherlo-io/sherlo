import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import hasDependency, { readAllDependencies } from '../hasDependency';

let tmpDir: string;

beforeEach(async () => {
  tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'sherlo-has-dependency-'));
});

afterEach(async () => {
  await fs.promises.rm(tmpDir, { recursive: true, force: true });
});

describe("a package.json's dependencies are read", () => {
  it('a package declared in either list is found, and one in neither is not', async () => {
    const packageJsonPath = path.join(tmpDir, 'package.json');
    fs.writeFileSync(
      packageJsonPath,
      JSON.stringify({ dependencies: { expo: '~55.0.0' }, devDependencies: { jest: '29' } })
    );

    expect(await readAllDependencies(packageJsonPath)).toEqual({ expo: '~55.0.0', jest: '29' });
    expect(await hasDependency(packageJsonPath, 'jest')).toBe(true);
    expect(await hasDependency(packageJsonPath, 'storybook')).toBe(false);
  });
});
