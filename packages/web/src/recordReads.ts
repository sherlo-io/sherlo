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

// As `statSync` above.
const { readdirSync } = fs;

/** The folder and each one in it, but for the packages. */
function foldersIn(folder: string): string[] {
  try {
    const inside = readdirSync(folder, { withFileTypes: true }).filter(
      (each) => each.isDirectory() && each.name !== 'node_modules'
    );
    return [folder, ...inside.flatMap(({ name }) => foldersIn(join(folder, name)))];
  } catch {
    return [folder];
  }
}

function note(how: keyof Reads, path: unknown, options: unknown): void {
  const into = reads.getStore();
  // A number is a file already opened.
  if (!into || typeof path === 'number') return;
  const file = resolve(path instanceof URL ? fileURLToPath(path) : String(path));
  // The loader's own cache: it is written anew as sources are loaded.
  if (file.startsWith(join(tmpdir(), 'tsx-'))) return;
  if (file.split(sep).includes('node_modules')) return;
  if (how === 'read') {
    const isDeep = (options as { recursive?: boolean } | undefined)?.recursive;
    for (const each of isDeep ? foldersIn(file) : [file]) into.read.add(each);
  } else if (!into.lookedFor.has(file)) into.lookedFor.set(file, kindOf(file));
}

function tellOf(holder: any, name: string, how: keyof Reads): void {
  const original = holder[name];
  holder[name] = function (this: unknown, path: unknown, ...rest: unknown[]) {
    note(how, path, rest[0]);
    return original.call(this, path, ...rest);
  };
}

/**
 * Whether a file opened with these flags is only read. One a scene also writes is not told of: its
 * own write would count as a change of what it depends on.
 */
function opensToRead(flags: unknown = 'r'): boolean {
  if (typeof flags === 'string') return flags.includes('r') && !flags.includes('+');
  return typeof flags !== 'number' || (flags & (fs.constants.O_WRONLY | fs.constants.O_RDWR)) === 0;
}

function tellOfOpen(holder: any, name: string): void {
  const original = holder[name];
  holder[name] = function (this: unknown, path: unknown, ...rest: unknown[]) {
    if (opensToRead(rest[0])) note('read', path, undefined);
    return original.call(this, path, ...rest);
  };
}

let isTelling = false;

/** Runs `run`, and adds to `into` each file and folder it reads or looks for, there or not. */
export function recordReads<T>(into: Reads, run: () => Promise<T>): Promise<T> {
  if (!isTelling) {
    isTelling = true;
    const [reading, looking] = [
      ['readFile', 'readdir', 'opendir'],
      ['stat', 'lstat', 'access'],
    ];
    for (const holder of [fs, fs.promises]) {
      for (const name of reading) tellOf(holder, name, 'read');
      for (const name of looking) tellOf(holder, name, 'lookedFor');
      // A read stream opens its file with `fs.open`, so this tells of it too.
      tellOfOpen(holder, 'open');
    }
    tellOfOpen(fs, 'openSync');
    for (const name of reading) tellOf(fs, `${name}Sync`, 'read');
    for (const name of [...looking, 'exists']) tellOf(fs, `${name}Sync`, 'lookedFor');
    // For code that imports these by name.
    syncBuiltinESMExports();
  }
  return reads.run(into, run);
}
