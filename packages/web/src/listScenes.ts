// The scenes files of a project, and the id each of their scenes goes by.
import { existsSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, join, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import fastGlob from 'fast-glob';
import { tsImport } from 'tsx/esm/api';
import type { Scene } from './scenes.js';

export type ListedScene = { id: string; file: string; screen: string; name: string };

export type ScenesFile = {
  /** Relative to the project's folder. */
  file: string;
  screen: string;
  /** What the ids of this file's scenes start with. */
  idStart: string;
};

const kebab = (name: string): string =>
  name
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1-$2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export const sceneId = ({ idStart }: ScenesFile, name: string): string =>
  `${idStart}--${kebab(name)}`;

/**
 * The scenes files under `cwd`, none of them loaded. A screen is its file's name; files that
 * share it put as many of their folders in front as tell them apart.
 */
export async function scenesFiles(cwd: string): Promise<ScenesFile[]> {
  // With `dot` off, `.sherlo` is entered only where it is named.
  const files = await fastGlob(['**/*.scenes.ts', '**/.sherlo/scenes/**/*.scenes.ts'], {
    cwd,
    ignore: ['**/node_modules/**', '**/dist/**'],
    dot: false,
  });
  const parts = files.sort().map((file) => ({
    file,
    folders: file.split('/').slice(0, -1),
    base: basename(file, '.scenes.ts'),
  }));
  const screenOf = ({ folders, base }: (typeof parts)[number], depth: number): string =>
    [...folders.slice(Math.max(0, folders.length - depth)), base].join('/');

  return parts.map((each) => {
    let depth = 0;
    while (
      depth < each.folders.length &&
      parts.some(
        (other) => other !== each && kebab(screenOf(other, depth)) === kebab(screenOf(each, depth))
      )
    ) {
      depth += 1;
    }
    const screen = screenOf(each, depth);
    return { file: each.file, screen, idStart: kebab(screen) };
  });
}

const { cache } = createRequire(import.meta.url);
const isInstalled = (path: string): boolean => path.split(sep).includes('node_modules');

/** The project's own modules that Node keeps: in a project that is not ESM, each it has loaded. */
function keptModules(cwd: string): string[] {
  // Node knows a module by its real path.
  const folder = realpathSync(cwd) + sep;
  return Object.keys(cache).filter(
    (path) => path.startsWith(folder) && !isInstalled(path.slice(folder.length))
  );
}

/**
 * The scenes a file default-exports, as the files are now; none when it exports no scenes. The
 * project's files they were loaded from are added to `sources`.
 */
export async function loadScenes(
  cwd: string,
  file: string,
  sources = new Set<string>()
): Promise<Record<string, Scene>> {
  const tsconfig = join(cwd, 'tsconfig.json');
  try {
    for (const path of keptModules(cwd)) delete cache[path];
    const loaded = await tsImport(pathToFileURL(join(cwd, file)).href, {
      parentURL: import.meta.url,
      onImport: (url) => {
        const path = url.startsWith('file:') && fileURLToPath(url);
        if (path && !isInstalled(path)) sources.add(path);
      },
      ...(existsSync(tsconfig) && { tsconfig }),
    });
    // The last imports are told a turn later.
    await new Promise((done) => setImmediate(done));
    // tsx keeps a module under its path and a query.
    for (const path of keptModules(cwd)) sources.add(path.split('?')[0]);
    // A project that is not ESM has its default export one level further down.
    return (loaded.default?.default ?? loaded.default)?.scenes ?? {};
  } catch (thrown) {
    throw new Error(`Could not load ${file}: ${(thrown as Error).message}`);
  }
}

export async function listScenes({ cwd }: { cwd: string }): Promise<ListedScene[]> {
  const listed: ListedScene[] = [];
  for (const scenesFile of await scenesFiles(cwd)) {
    const { file, screen } = scenesFile;
    for (const name of Object.keys(await loadScenes(cwd, file))) {
      listed.push({ id: sceneId(scenesFile, name), file, screen, name });
    }
  }
  return listed;
}
