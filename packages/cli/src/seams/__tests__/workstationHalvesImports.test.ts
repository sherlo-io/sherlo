/**
 * THE WORKSTATION'S TWO HALVES ARE REACHED THROUGH ITS SEAM: seams/workstation.ts re-exports the
 * live and the posed half, so a file outside src/seams names the seam, never a half. One scan over
 * every source and test file lists each stray importer at once, a type import and a mock included.
 */
import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

const CLI_SRC = path.resolve(__dirname, '../..');
const SEAMS = path.join(CLI_SRC, 'seams');
const HALVES = ['liveWorkstation', 'posedWorkstation'].map((name) => path.join(SEAMS, name));

function listSourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) listSourceFiles(full, out);
    else if (/\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

function namesAHalf(file: string): boolean {
  const text = fs.readFileSync(file, 'utf8');
  return [...text.matchAll(/['"](\.{1,2}\/[^'"]+)['"]/g)].some((match) =>
    HALVES.includes(path.resolve(path.dirname(file), match[1]!).replace(/\.tsx?$/, ''))
  );
}

describe('the workstation halves', () => {
  it('no file outside the seams folder imports the live or the posed workstation by its own path', () => {
    const stray = listSourceFiles(CLI_SRC)
      .filter((file) => !file.startsWith(`${SEAMS}${path.sep}`))
      .filter(namesAHalf)
      .map((file) => path.relative(CLI_SRC, file));

    expect(stray).toEqual([]);
  });
});
