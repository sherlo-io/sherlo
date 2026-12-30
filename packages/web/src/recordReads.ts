// Which files code reads by itself: no loader tells of those, as it does of imports.
import { AsyncLocalStorage } from 'node:async_hooks';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export type Kind = 'file' | 'folder' | 'other' | 'gone';

type Reads = {
  /** What was read: a file's content, a folder's names. */
  read: Set<string>;
  /** What was only looked for, as it was found the first time. */
  lookedFor: Map<string, Kind>;
};

const reads = new AsyncLocalStorage<Reads>();

// The one of before the wrapping: what is asked here is not the scene's.
const { statSync } = fs;

/** Whether something is at the path, and what. */
export function kindOf(path: string): Kind {
  try {
    const stats = statSync(path, { throwIfNoEntry: false });
    if (!stats) return 'gone';
    return stats.isFile() ? 'file' : stats.isDirectory() ? 'folder' : 'other';
  } catch {
    return 'gone';
  }
}

function note(how: keyof Reads, path: unknown): void {
  const into = reads.getStore();
  // A number is a file already opened.
  if (!into || typeof path === 'number') return;
  const file = resolve(path instanceof URL ? fileURLToPath(path) : String(path));
  // The loader's own cache: it is written anew as sources are loaded.
  if (file.startsWith(join(tmpdir(), 'tsx-'))) return;
  if (file.split(sep).includes('node_modules')) return;
  if (how === 'read') into.read.add(file);
  else if (!into.lookedFor.has(file)) into.lookedFor.set(file, kindOf(file));
}

function tellOf(holder: any, name: string, how: keyof Reads): void {
  const original = holder[name];
  holder[name] = function (this: unknown, path: unknown, ...rest: unknown[]) {
    note(how, path);
    return original.call(this, path, ...rest);
  };
}

let isTelling = false;

/** Runs `run`, and adds to `into` each file and folder it reads or looks for, there or not. */
export function recordReads<T>(into: Reads, run: () => Promise<T>): Promise<T> {
  if (!isTelling) {
    isTelling = true;
    for (const name of ['readFileSync', 'readFile', 'readdirSync', 'readdir']) {
      tellOf(fs, name, 'read');
    }
    for (const name of ['readFile', 'readdir']) tellOf(fs.promises, name, 'read');
    for (const name of ['existsSync', 'statSync']) tellOf(fs, name, 'lookedFor');
    // For code that imports these by name.
    syncBuiltinESMExports();
  }
  return reads.run(into, run);
}
