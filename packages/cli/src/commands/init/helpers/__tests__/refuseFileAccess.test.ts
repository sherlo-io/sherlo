import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { whatBlocks } from '../refuseFileAccess';

const madeFolders: string[] = [];

function emptyFolder(): string {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'refuse-file-access-'));
  madeFolders.push(folder);
  return folder;
}

afterEach(() => {
  for (const folder of madeFolders.splice(0)) fs.rmSync(folder, { recursive: true, force: true });
});

describe('what stands where a file setup writes goes', () => {
  it('names the file itself when it is a folder', () => {
    const folder = emptyFolder();
    fs.mkdirSync(path.join(folder, 'metro.config.js'));
    const file = path.join(folder, 'metro.config.js');
    expect(whatBlocks(file)).toBe(`${path.relative(process.cwd(), file)} is a folder: remove it`);
  });

  it('names a parent that is a file, not a folder', () => {
    const folder = emptyFolder();
    fs.writeFileSync(path.join(folder, '.github'), '');
    const parent = path.join(folder, '.github');
    expect(whatBlocks(path.join(parent, 'workflows', 'sherlo.yml'))).toBe(
      `${path.relative(process.cwd(), parent)} is a file, not a folder: rename or remove it`
    );
  });

  it('names a file that sits above a folder which does not exist yet', () => {
    const folder = emptyFolder();
    fs.writeFileSync(path.join(folder, 'docs'), '');
    expect(whatBlocks(path.join(folder, 'docs', 'a', 'b', 'file.txt'))).toContain(
      'is a file, not a folder'
    );
  });

  it('names nothing when the folder above exists, or only missing folders lie above', () => {
    const folder = emptyFolder();
    expect(whatBlocks(path.join(folder, 'file.txt'))).toBeNull();
    expect(whatBlocks(path.join(folder, 'missing', 'deeper', 'file.txt'))).toBeNull();
  });
});
