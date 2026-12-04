/**
 * THE KEPT BUNDLES - `sherlo bundle --keep-bundles [dir]`: each bundle the command makes is kept,
 * and a later run of the same tree, settings and CLI takes it instead of bundling. Not to be
 * confused with the project's `.sherlo/bundled`, the bundler's own output, written over each run.
 *
 * THE RULE: a change may make a bundle again that did not need it, and may never be answered with
 * a kept bundle. So the key holds everything a bundle is made from that can be read without the
 * install (./projectDigest), and a kept folder is taken only whole and with every file's bytes as
 * kept.
 *
 * THE KEY: the platform; the project digest and the project's place in the tree; the build
 * settings (buildSettingsDigest); the values of the settings the bundler writes into a bundle
 * (BUNDLER_SETTING_NAMES, every `EXPO_` one, and every one the tree's code reads); the CLI's version
 * and the bytes of its own built entry, so a CLI rebuilt under one version misses.
 *
 * THE PROJECT'S PATH: a bundle can hold the project's absolute path (a module that inlines it). A
 * folder whose files hold it is kept under a key bound to that path, so it is taken only by a run
 * from the same folder; one that holds none is taken from any checkout.
 *
 * THE HONEST LIMIT: the key trusts that node_modules, when it is there, is what the lockfile says.
 * A tree whose node_modules was changed by hand gets the kept bundle. That is why it is opt-in.
 *
 * WHAT IS KEPT: the four files `sherlo bundle` writes for the platform, the sidecar with them, so
 * a taken folder is byte for byte the one first written (its `createdAt` is that run's).
 */
import fs from 'fs';
import path from 'path';
import type { Platform } from '@sherlo/api-types';
import { sha256OfBuffer } from '../../helpers/sha256OfBuffer';
import { buildSettingsDigest, type BuildSettings } from '../test/appBuild/buildSettings';
import {
  assetsDirName,
  bundleFileName,
  moduleManifestFileName,
  readCliVersion,
  sha256OfFile,
  sha256OfString,
  sidecarFileName,
} from '../test/bundleSidecar';
import { projectDigest } from './projectDigest';

export type KeptBundleKey = {
  /** The key of a folder whose files hold no path of this machine. */
  unbound: string;
  /** The key of a folder whose files hold the project's path: the unbound key and that path. */
  rootBound: string;
  /** The paths whose presence in a file binds the folder to them. */
  rootPaths: string[];
};

/**
 * The settings the bundler reads into a bundle beside every `EXPO_` one: the build kind
 * (NODE_ENV, BABEL_ENV) and what Sherlo's and Storybook's Metro setup read (SHERLO_BUILD,
 * STORYBOOK_ENABLED, SHERLO_MODULE_MANIFEST).
 */
const BUNDLER_SETTING_NAMES = [
  'NODE_ENV',
  'BABEL_ENV',
  'SHERLO_BUILD',
  'STORYBOOK_ENABLED',
  'SHERLO_MODULE_MANIFEST',
];

/** Sherlo's SDK sets it to the project's path itself, and keeps it out of the bundle's header. */
const SETTING_SET_BY_THE_SDK = 'EXPO_PUBLIC_PROJECT_ROOT';

/** The list of a kept folder's files with their sha256, written last: a folder without it is half. */
const KEPT_LIST = 'kept.json';

type KeptList = { files: Record<string, string> };

/** The key of this run's bundle, or null when the project has no lockfile and nothing is kept. */
export function keptBundleKey({
  projectRoot,
  platform,
  buildSettings,
  leaveOut,
  cliEntry = __filename,
}: {
  projectRoot: string;
  platform: Platform;
  buildSettings: BuildSettings;
  /** The `--out` folder and the kept bundles, left out of the digest when inside the tree. */
  leaveOut: string[];
  /** The CLI's built entry; this file is bundled into it. */
  cliEntry?: string;
}): KeptBundleKey | null {
  const digest = projectDigest({ projectRoot, leaveOut });
  if (!digest) return null;

  const settingNames = new Set([...BUNDLER_SETTING_NAMES, ...digest.environmentNames]);
  for (const name of Object.keys(process.env)) {
    if (name.startsWith('EXPO_')) settingNames.add(name);
  }
  settingNames.delete(SETTING_SET_BY_THE_SDK);
  const settings = [...settingNames].sort().map((name) => [name, process.env[name] ?? null]);

  const unbound = sha256OfString(
    JSON.stringify({
      platform,
      tree: digest.digest,
      projectInTree: path.relative(digest.treeRoot, path.resolve(projectRoot)),
      buildSettings: buildSettingsDigest(buildSettings, platform),
      settings,
      cli: { version: readCliVersion(), entry: sha256OfFile(cliEntry) },
    })
  );
  const rootPaths = [...new Set([digest.treeRoot, fs.realpathSync(digest.treeRoot)])];

  return { unbound, rootBound: sha256OfString(`${unbound}\n${rootPaths.join('\n')}`), rootPaths };
}

/**
 * Copies the platform's kept folder into `outDir` and says true, or says false when none is kept
 * whole: then nothing in `outDir` is touched.
 */
export function takeKeptBundle({
  storeDir,
  key,
  platform,
  outDir,
}: {
  storeDir: string;
  key: KeptBundleKey;
  platform: Platform;
  outDir: string;
}): boolean {
  const kept =
    wholeKeptFiles(path.join(storeDir, `${platform}-${key.unbound}`), platform) ??
    wholeKeptFiles(path.join(storeDir, `${platform}-${key.rootBound}`), platform);
  if (!kept) return false;

  // As the writer does (../test/emitBundleDir): no asset of an earlier bundle stays.
  fs.rmSync(path.join(outDir, assetsDirName(platform)), { recursive: true, force: true });
  for (const [relativePath, bytes] of kept) {
    const target = path.join(outDir, relativePath);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, bytes);
  }
  return true;
}

/**
 * Keeps what `sherlo bundle` wrote for the platform into `outDir`. It is written beside the kept
 * folder and renamed in, so no job sees a half folder. A whole folder already there is left as it
 * is; a broken one is set aside, never removed, and this one takes its place.
 */
export function keepBundle({
  storeDir,
  key,
  platform,
  outDir,
}: {
  storeDir: string;
  key: KeptBundleKey;
  platform: Platform;
  outDir: string;
}): void {
  const files = platformFiles(outDir, platform);
  const holdsTheProjectPath = files.some((relativePath) => {
    const text = fs.readFileSync(path.join(outDir, relativePath), 'latin1');
    return key.rootPaths.some((rootPath) => text.includes(rootPath));
  });
  const name = `${platform}-${holdsTheProjectPath ? key.rootBound : key.unbound}`;
  const target = path.join(storeDir, name);
  const unique = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`;

  const partial = path.join(storeDir, `.${name}.${unique}.partial`);
  const list: KeptList = { files: {} };
  fs.mkdirSync(partial, { recursive: true });
  for (const relativePath of files) {
    const bytes = fs.readFileSync(path.join(outDir, relativePath));
    fs.mkdirSync(path.dirname(path.join(partial, relativePath)), { recursive: true });
    fs.writeFileSync(path.join(partial, relativePath), bytes);
    list.files[relativePath] = sha256OfBuffer(bytes);
  }
  fs.writeFileSync(path.join(partial, KEPT_LIST), `${JSON.stringify(list, null, 2)}\n`);

  if (fs.existsSync(target)) {
    // Another job kept it first: its folder is the same bundle, and ours is not needed.
    if (wholeKeptFiles(target, platform)) {
      fs.rmSync(partial, { recursive: true, force: true });
      return;
    }
    try {
      fs.renameSync(target, path.join(storeDir, `.${name}.${unique}.set-aside`));
    } catch {
      // Another job set it aside first.
    }
  }
  try {
    fs.renameSync(partial, target);
  } catch (error) {
    // Another job renamed its own in between: that one is whole, and ours is not needed.
    if (!wholeKeptFiles(target, platform)) throw error;
    fs.rmSync(partial, { recursive: true, force: true });
  }
}

/** The files `sherlo bundle` writes for one platform that are in `outDir`, by path inside it. */
function platformFiles(outDir: string, platform: Platform): string[] {
  const entries = [
    bundleFileName(platform),
    assetsDirName(platform),
    moduleManifestFileName(platform),
    sidecarFileName(platform),
  ];
  return entries
    .filter((entry) => fs.existsSync(path.join(outDir, entry)))
    .flatMap((entry) => filesUnder(outDir, entry));
}

function filesUnder(dir: string, inside: string): string[] {
  if (!fs.statSync(path.join(dir, inside)).isDirectory()) return [inside];
  return fs
    .readdirSync(path.join(dir, inside))
    .sort()
    .flatMap((name) => filesUnder(dir, path.join(inside, name)));
}

/**
 * A kept folder's files with their bytes, or null unless it is whole, holds the platform's bundle,
 * and every file is as kept.
 */
function wholeKeptFiles(keptFolder: string, platform: Platform): Array<[string, Buffer]> | null {
  let list: KeptList;
  try {
    list = JSON.parse(fs.readFileSync(path.join(keptFolder, KEPT_LIST), 'utf8'));
  } catch {
    return null;
  }
  if (!list.files?.[bundleFileName(platform)]) return null;

  const files: Array<[string, Buffer]> = [];
  for (const [relativePath, sha256] of Object.entries(list.files)) {
    const filePath = path.join(keptFolder, relativePath);
    if (!fs.existsSync(filePath)) return null;
    const bytes = fs.readFileSync(filePath);
    if (sha256OfBuffer(bytes) !== sha256) return null;
    files.push([relativePath, bytes]);
  }
  return files;
}
