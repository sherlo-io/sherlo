/**
 * THE PROJECT DIGEST - what `sherlo bundle --keep-bundles` knows of a project's files
 * (./keptBundle): one sha256 over every file's path and bytes as they stand on disk.
 *
 * WHERE IT STARTS: the folder of the nearest lockfile at or above the project root, so a monorepo's
 * sibling workspaces are in. The lockfile is one of the files, and stands in for node_modules.
 *
 * WHAT IT LEAVES OUT, and only that: every `node_modules` and `.git`, the project's own `.sherlo/`,
 * the folders the caller names (the `--out` folder and the kept bundles, when they are inside),
 * and under `android/` or `ios/` the folders a native build writes, the very list the fingerprint
 * skips (../../helpers/fingerprint/digestDirectory). A file git ignores is in: an ignored `.env`
 * changes a bundle. `.expo` is in too: whether it can change a bundle is not known, so it is
 * hashed. Linked folders are followed; a link back into a folder being walked ends there.
 *
 * WHAT IT ADDS: the bytes of every local package a manifest of the tree names by path (`file:`,
 * `link:`, `portal:`, `./`, `../`, `/`, `~/`) when it lies outside the tree, and the names of the
 * settings the tree's code reads from `process.env`, so the key can hold their values.
 */
import { createHash, type Hash } from 'crypto';
import fs from 'fs';
import path from 'path';
import { sha256OfBuffer } from '../../helpers/sha256OfBuffer';
import { SHERLO_TEMP_DIRECTORY } from '../../constants';
import {
  NATIVE_BUILD_FOLDER_NAMES,
  UNTRACKED_FOLDER_NAMES,
} from '../../helpers/fingerprint/digestDirectory';
import { findLockfile } from '../test/lockfilePackages';

export type ProjectDigest = {
  /** The folder the walk starts in: the lockfile's. */
  treeRoot: string;
  digest: string;
  /** The settings the tree's code reads as `process.env.NAME`, sorted. */
  environmentNames: string[];
};

const LEFT_OUT_EVERYWHERE = new Set(UNTRACKED_FOLDER_NAMES);
const LEFT_OUT_UNDER_A_NATIVE_FOLDER = new Set(NATIVE_BUILD_FOLDER_NAMES);
const NATIVE_FOLDERS = ['android', 'ios'];
const CODE_FILE = /\.(js|jsx|ts|tsx|mjs|cjs)$/;
const ENVIRONMENT_READ = /process\.env(?:\.([A-Za-z_]\w*)|\[\s*['"]([A-Za-z_]\w*)['"]\s*\])/g;
const DEPENDENCY_FIELDS = [
  'dependencies',
  'devDependencies',
  'optionalDependencies',
  'peerDependencies',
  'resolutions',
  'overrides',
];
const PATH_PROTOCOL = /(?:^|@)(?:file|link|portal):(.+)$/;
const PATH_START = /^(\.\.?\/|\/|~\/)/;

/** The project's digest, or null when no lockfile is at or above the project root. */
export function projectDigest({
  projectRoot,
  leaveOut,
}: {
  projectRoot: string;
  /** Folders left out when they are inside the tree. */
  leaveOut: string[];
}): ProjectDigest | null {
  const lockfile = findLockfile(projectRoot);
  if (!lockfile) return null;

  const treeRoot = path.dirname(lockfile.filePath);
  const walk: Walk = {
    hash: createHash('sha256'),
    leftOut: new Set(
      [path.join(projectRoot, SHERLO_TEMP_DIRECTORY), ...leaveOut].flatMap(bothSpellings)
    ),
    manifests: [],
    environmentNames: new Set(),
  };
  hashFolder(walk, treeRoot, '', []);
  hashLocalPackagesOutside(walk, fs.realpathSync(treeRoot));

  return {
    treeRoot,
    digest: walk.hash.digest('hex'),
    environmentNames: [...walk.environmentNames].sort(),
  };
}

type Walk = {
  hash: Hash;
  /** The left-out folders, as given and as their real paths. */
  leftOut: Set<string>;
  /** Every package.json met, by its full path. */
  manifests: string[];
  environmentNames: Set<string>;
};

/** A path and its real path, when it is there. */
function bothSpellings(folder: string): string[] {
  const resolved = path.resolve(folder);
  try {
    return [resolved, fs.realpathSync(resolved)];
  } catch {
    return [resolved];
  }
}

/** Every entry of `folder`, in byte order, as `<relative path>` lines with their bytes' digest. */
function hashFolder(walk: Walk, folder: string, relativeFolder: string, realAncestors: string[]) {
  const realFolder = fs.realpathSync(folder);
  if (realAncestors.includes(realFolder)) {
    walk.hash.update(`loop ${relativeFolder}\n`);
    return;
  }

  const names = fs.readdirSync(folder).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  for (const name of names) {
    const fullPath = path.join(folder, name);
    const relativePath = relativeFolder ? `${relativeFolder}/${name}` : name;
    let stat: fs.Stats;
    try {
      stat = fs.statSync(fullPath);
    } catch {
      // A link to nothing: still a change when it comes or goes.
      walk.hash.update(`unreadable ${relativePath}\n`);
      continue;
    }

    if (stat.isDirectory()) {
      if (isLeftOut(walk, fullPath, name, relativePath)) continue;
      walk.hash.update(`folder ${relativePath}\n`);
      hashFolder(walk, fullPath, relativePath, [...realAncestors, realFolder]);
    } else if (stat.isFile()) {
      const bytes = fs.readFileSync(fullPath);
      walk.hash.update(`file ${relativePath} ${sha256OfBuffer(bytes)}\n`);
      if (name === 'package.json') walk.manifests.push(fullPath);
      if (CODE_FILE.test(name)) collectEnvironmentNames(walk, bytes.toString('utf8'));
    }
  }
}

function isLeftOut(walk: Walk, fullPath: string, name: string, relativePath: string): boolean {
  if (LEFT_OUT_EVERYWHERE.has(name) || walk.leftOut.has(fullPath)) return true;

  // A native build's folder sits anywhere under an `android/` or `ios/` folder.
  const parentFolders = relativePath.split('/').slice(0, -1);
  return (
    LEFT_OUT_UNDER_A_NATIVE_FOLDER.has(name) &&
    parentFolders.some((folder) => NATIVE_FOLDERS.includes(folder))
  );
}

function collectEnvironmentNames(walk: Walk, code: string) {
  for (const match of code.matchAll(ENVIRONMENT_READ)) {
    walk.environmentNames.add(match[1] ?? match[2]);
  }
}

/**
 * The bytes of every local package a manifest of the tree names by path and that lies outside
 * the tree. One inside the tree is hashed already.
 */
function hashLocalPackagesOutside(walk: Walk, realTreeRoot: string) {
  const hashedAlready = new Set<string>();
  // A package hashed here adds its own manifests to the list, so its local packages are in too.
  for (const manifestPath of walk.manifests) {
    let manifest: Record<string, unknown>;
    try {
      manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    } catch {
      continue; // Its bytes are in the digest already.
    }
    const pnpm = manifest.pnpm as { overrides?: unknown } | undefined;
    const specs = [...DEPENDENCY_FIELDS.map((field) => manifest[field]), pnpm?.overrides].flatMap(
      stringsIn
    );

    for (const spec of specs) {
      const target = localPathOf(spec, path.dirname(manifestPath));
      if (!target) continue;
      const realTarget = bothSpellings(target).at(-1) as string;
      const insideTheTree =
        realTarget === realTreeRoot || realTarget.startsWith(`${realTreeRoot}${path.sep}`);
      if (insideTheTree || hashedAlready.has(realTarget)) continue;
      hashedAlready.add(realTarget);

      walk.hash.update(`local-package ${target}\n`);
      if (!fs.existsSync(target)) walk.hash.update('missing\n');
      else if (fs.statSync(target).isDirectory()) hashFolder(walk, target, '', []);
      else walk.hash.update(`${sha256OfBuffer(fs.readFileSync(target))}\n`);
    }
  }
}

/** Every string a dependency field holds, however deep (npm's `overrides` nest). */
function stringsIn(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (value && typeof value === 'object') return Object.values(value).flatMap(stringsIn);
  return [];
}

/** The full path a dependency spec names, or null when it names no path. */
function localPathOf(spec: string, manifestFolder: string): string | null {
  const named = spec.match(PATH_PROTOCOL)?.[1] ?? (PATH_START.test(spec) ? spec : null);
  if (named === null) return null;
  // The home folder is read from the environment, as ../test/appBuild/cacheFolder reads it.
  if (named.startsWith('~/')) return path.join(process.env.HOME ?? '/', named.slice(2));
  return path.resolve(manifestFolder, named);
}
