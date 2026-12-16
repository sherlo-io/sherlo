import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import getCwd from '../../../../helpers/getCwd';
import getMetroConfigPath from '../getMetroConfigPath';

vi.mock('../../../../helpers/getCwd', () => ({ default: vi.fn() }));

const madeFolders: string[] = [];

function appWith(files: Record<string, string>): string {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'metro-config-path-'));
  madeFolders.push(folder);
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
    fs.writeFileSync(path.join(folder, name), content);
  }
  vi.mocked(getCwd).mockReturnValue(path.join(folder, 'app'));
  return folder;
}

afterEach(() => {
  for (const folder of madeFolders.splice(0)) fs.rmSync(folder, { recursive: true, force: true });
});

describe('the Metro config setup reads is the one Metro loads', () => {
  it('a package.json holding a metro key is the config when no file is', () => {
    const folder = appWith({ 'app/package.json': JSON.stringify({ metro: {} }) });
    expect(getMetroConfigPath()).toBe(path.join(folder, 'app/package.json'));
  });

  it('a package.json without a metro key, or one that is not JSON, is skipped for the config above', () => {
    for (const packageJson of [JSON.stringify({ name: 'app' }), '{ "metro": ', 'null']) {
      const folder = appWith({
        'app/package.json': packageJson,
        'metro.config.js': 'module.exports = {};',
      });
      expect(getMetroConfigPath()).toBe(path.join(folder, 'metro.config.js'));
    }
  });
});
