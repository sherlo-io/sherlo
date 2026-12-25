/**
 * EVERY PART OF THE SOURCE USES ONLY THE PARTS BELOW IT.
 *
 * Top to bottom: `commands`, `seams`, `render`, `helpers`. A file may import from its own layer or
 * a lower one, never from a higher one. The two shared files `constants.ts` and `types.ts` sit
 * beside `helpers`, at the bottom; the other files at the root of `src` start the tool and sit at
 * the top. A type import counts as well. Tests are left out: they may reach anything.
 */
import fs from 'fs';
import path from 'path';
import { parse } from '@babel/parser';
import { traverseFast } from '@babel/types';
import type * as babel from '@babel/types';
import { describe, expect, it } from 'vitest';
import toPosixPath from '../helpers/toPosixPath';

const SOURCE_ROOT = path.resolve(__dirname, '..');

/** Lowest first. */
const LAYERS = ['helpers', 'render', 'seams', 'commands'];

const SHARED_ROOT_FILES = ['constants.ts', 'types.ts'];

/** How high a file sits: its place in {@link LAYERS}. The path is relative to `src`. */
function layerOf(file: string): number {
  if (SHARED_ROOT_FILES.includes(file)) return LAYERS.indexOf('helpers');
  if (!file.includes('/')) return LAYERS.indexOf('commands');

  const layer = LAYERS.indexOf(file.split('/')[0]);
  if (layer === -1) throw new Error(`${file} is in no layer: name its folder in LAYERS`);
  return layer;
}

/** Every source file but the tests, relative to `src`. */
function sourceFiles(folder = SOURCE_ROOT): string[] {
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(folder, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sourceFiles(entryPath);
    return /\.tsx?$/.test(entry.name) ? [toPosixPath(path.relative(SOURCE_ROOT, entryPath))] : [];
  });
}

/** Every relative module a source names: `import`, `export from`, `import()` and `require()`. */
function relativeModulesIn(text: string): string[] {
  const modules: string[] = [];
  const keep = (node: babel.Node | null | undefined) => {
    if (node?.type === 'StringLiteral' && node.value.startsWith('.')) modules.push(node.value);
  };

  const file = parse(text, { sourceType: 'module', plugins: ['typescript'] });
  traverseFast(file.program, (node) => {
    switch (node.type) {
      case 'ImportDeclaration':
      case 'ExportNamedDeclaration':
      case 'ExportAllDeclaration':
      case 'ImportExpression':
        keep(node.source);
        break;
      case 'TSImportType':
        keep(node.argument);
        break;
      case 'CallExpression':
        if (
          node.callee.type === 'Import' ||
          (node.callee.type === 'Identifier' && node.callee.name === 'require')
        ) {
          keep(node.arguments[0]);
        }
        break;
    }
  });

  return modules;
}

/** The source file a relative module names, relative to `src`; undefined when it names no source file. */
function fileNamed(module: string, importer: string): string | undefined {
  const base = path.join(SOURCE_ROOT, path.dirname(importer), module);
  const found = [`${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts'), base].find(
    (candidate) => /\.tsx?$/.test(candidate) && fs.existsSync(candidate)
  );
  const file = found && toPosixPath(path.relative(SOURCE_ROOT, found));

  return file?.startsWith('..') ? undefined : file;
}

/** The source files one source imports, relative to `src`. */
function importedFiles(importer: string, text: string): string[] {
  return relativeModulesIn(text).flatMap((module) => fileNamed(module, importer) ?? []);
}

/** The imports in one source that go up a layer, each as `file -> file`. */
function upwardImports(importer: string, text: string): string[] {
  return importedFiles(importer, text)
    .filter((imported) => layerOf(imported) > layerOf(importer))
    .map((imported) => `${importer} -> ${imported}`);
}

/**
 * The circles in the imports, each as `file -> file -> the first file`: every import that leads
 * back to a file already on the way to it. Each file is walked once, so of several circles through
 * the same files some show only after the first is broken.
 */
function circlesIn(importsOf: Map<string, string[]>): string[] {
  const circles: string[] = [];
  const walked = new Set<string>();

  const walk = (file: string, wayHere: string[]) => {
    if (wayHere.includes(file)) {
      circles.push([...wayHere.slice(wayHere.indexOf(file)), file].join(' -> '));
      return;
    }
    if (walked.has(file)) return;

    walked.add(file);
    for (const imported of importsOf.get(file) ?? []) walk(imported, [...wayHere, file]);
  };
  for (const file of importsOf.keys()) walk(file, []);

  return [...new Set(circles)];
}

describe('the direction of the imports', () => {
  const sources = sourceFiles().map((file) => ({
    file,
    text: fs.readFileSync(path.join(SOURCE_ROOT, file), 'utf8'),
  }));

  it('no source file imports from a layer above its own', () => {
    const upward = sources.flatMap(({ file, text }) => upwardImports(file, text));

    expect(
      upward,
      'move what is imported to the layer of its importer or below, or pass it in as an argument'
    ).toEqual([]);
  });

  it('no file imports its way back to itself', () => {
    const importsOf = new Map(sources.map(({ file, text }) => [file, importedFiles(file, text)]));

    expect(
      circlesIn(importsOf),
      'move what the files share to a lower file, or import the file that declares it, not an index'
    ).toEqual([]);
  });

  it('CONTROL: a circle is seen, and two ways to one file are none', () => {
    const importsOf = new Map([
      ['a.ts', ['b.ts', 'c.ts']],
      ['b.ts', ['d.ts']],
      ['c.ts', ['d.ts']],
    ]);
    expect(circlesIn(importsOf)).toEqual([]);

    importsOf.set('d.ts', ['b.ts']);
    expect(circlesIn(importsOf)).toEqual(['b.ts -> d.ts -> b.ts']);
  });

  it('CONTROL: every way to name a module of a higher layer is seen', () => {
    const waysToImport = [
      "import { serverCalls } from '../seams/serverCalls';",
      "import type { ServerCalls } from '../seams/serverCalls';",
      "export { serverCalls } from '../seams/serverCalls';",
      "export * from '../seams/serverCalls';",
      "const calls = import('../seams/serverCalls');",
      "const calls = require('../seams/serverCalls');",
      "type Calls = typeof import('../seams/serverCalls');",
    ];

    for (const statement of waysToImport) {
      expect(upwardImports('helpers/example.ts', statement), statement).toEqual([
        'helpers/example.ts -> seams/serverCalls.ts',
      ]);
      expect(upwardImports('commands/example.ts', statement), statement).toEqual([]);
    }
  });
});
