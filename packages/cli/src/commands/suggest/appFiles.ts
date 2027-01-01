/**
 * THE FILES `sherlo suggest` READS - the app's own, and the source of the packages of the same
 * workspace it depends on, so that a screen drawn from a shared package is read as a whole.
 *
 * A package's file is keyed by its path from the app's folder (`../../packages/ui/src/Button.tsx`),
 * and the packages' names join the app's `paths`, so the one resolver finds both.
 */
import fg from 'fast-glob';
import fs from 'fs';
// js-yaml ships no types of its own, as in init/requirements/validateProjectContext.ts.
// @ts-expect-error
import { load } from 'js-yaml';
import path from 'path';
import { declaredDependencies, readProjectJson, toPosixPath } from '../../helpers';
import { readAppFiles, type SourceFile } from '../../seams';
import { readTsconfig } from '../../seams/componentGaps';
import { SCENES_FOLDER } from '../../seams/sceneStructure/places';
import { isScenesFile } from './writtenScenes';

const CODE = '*.{ts,tsx,js,jsx}';

/** What Storybook builds is the app's code a second time. */
const BUILT_STORYBOOK = /(^|\/)storybook-static\//;

/** A file of a workspace package, not of the app's own folder. */
export const isOfPackage = (file: string): boolean => file.startsWith('../');

export async function readSuggestFiles(root: string) {
  const { files, tsconfig } = await readAppFiles(root);
  const byPath = new Map(files.map((file) => [file.path, file]));

  // A page may be called `build`, a name `readAppFiles` takes for build output.
  const outputNamed = await fg(
    ['src', 'app', 'pages'].map((folder) => `${folder}/**/{build,dist}/**/${CODE}`),
    { cwd: root, ignore: ['**/node_modules/**'] }
  );
  for (const file of outputNamed) {
    byPath.set(file, { path: file, text: fs.readFileSync(path.join(root, file), 'utf8') });
  }

  const packages = workspacePackages(root);
  const packageFolders: string[] = [];
  for (const folder of packages.values()) {
    const prefix = toPosixPath(path.relative(root, folder));
    packageFolders.push(prefix);
    for (const file of (await readAppFiles(folder)).files) {
      // A package's own scenes show the package, not this app.
      if (file.path.includes(SCENES_FOLDER) || isScenesFile(file.path)) continue;
      const key = path.posix.join(prefix, file.path);
      if (!byPath.has(key)) byPath.set(key, { path: key, text: file.text });
    }
  }

  return {
    files: [...byPath.values()]
      .filter((file) => !BUILT_STORYBOOK.test(file.path))
      .sort((a, b) => (a.path < b.path ? -1 : 1)) as SourceFile[],
    tsconfig: withPackageNames(root, tsconfig, packages),
    /** The packages' folders, by their paths from the app's. */
    packageFolders,
    dependencies: Object.keys(declaredDependencies(readProjectJson(root, 'package.json'))),
  };
}

/** The workspace's packages the app depends on, directly or through another: name to folder. */
function workspacePackages(root: string): Map<string, string> {
  const found = new Map<string, string>();
  const workspace = workspaceAbove(root);
  if (!workspace) return found;

  const all = new Map<string, { folder: string; manifest: unknown }>();
  const manifests = fg.sync(
    workspace.globs.map((glob) => `${glob.replace(/\/+$/, '')}/package.json`),
    { cwd: workspace.folder, ignore: ['**/node_modules/**'] }
  );
  for (const file of manifests) {
    const folder = path.dirname(path.join(workspace.folder, file));
    const manifest = readProjectJson(folder, 'package.json');
    if (typeof manifest?.name === 'string') all.set(manifest.name, { folder, manifest });
  }

  const queue = Object.keys(declaredDependencies(readProjectJson(root, 'package.json')));
  for (const name of queue) {
    const used = all.get(name);
    if (!used || found.has(name) || used.folder === root) continue;
    found.set(name, used.folder);
    queue.push(...Object.keys(declaredDependencies(used.manifest)));
  }
  return found;
}

/** The nearest folder, from the app's own up, that lists workspace packages. */
function workspaceAbove(root: string): { folder: string; globs: string[] } | undefined {
  for (let folder = root; ; folder = path.dirname(folder)) {
    const { workspaces } = readProjectJson(folder, 'package.json') ?? {};
    const listed = Array.isArray(workspaces) ? workspaces : workspaces?.packages;
    const globs = listed ?? pnpmPackages(path.join(folder, 'pnpm-workspace.yaml'));
    if (Array.isArray(globs)) return { folder, globs };
    if (folder === path.dirname(folder)) return undefined;
  }
}

function pnpmPackages(file: string): unknown {
  try {
    return (load(fs.readFileSync(file, 'utf8')) as { packages?: unknown }).packages;
  } catch {
    return undefined;
  }
}

/** The app's tsconfig with each package's name added to `paths`, after the app's own. */
function withPackageNames(
  root: string,
  tsconfig: string | undefined,
  packages: Map<string, string>
): string | undefined {
  if (packages.size === 0) return tsconfig;
  const options = ((tsconfig && readTsconfig(tsconfig)?.compilerOptions) || {}) as {
    baseUrl?: string;
    paths?: Record<string, string[]>;
  };
  const paths = { ...options.paths };
  for (const [name, folder] of packages) {
    const from = toPosixPath(path.relative(path.join(root, options.baseUrl ?? '.'), folder)) || '.';
    const { source, main } = readProjectJson(folder, 'package.json') ?? {};
    const entries = [source, main, 'src', '.'].filter((entry) => typeof entry === 'string');
    paths[name] ??= entries.map((entry) => path.posix.join(from, entry));
    paths[`${name}/*`] ??= [`${from}/*`, `${from}/src/*`];
  }
  return JSON.stringify({ compilerOptions: { baseUrl: options.baseUrl, paths } });
}
