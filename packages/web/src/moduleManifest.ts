// What each scenes file is drawn from, in the format of the phone app's module manifest, so that the
// server finds the scenes a push changed the same way.
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PAGES, type WebScene } from './drawWebScene.js';

/** The one key all of the site's files stand under: any page may load any of them. */
export const SITE_KEY = 'built-site';

/** The server compares manifests with the same header only, so it never changes. */
const HEADER = { metroVersion: 'web', babelConfigDigest: 'web', envDigest: 'web', envKeys: [] };

const byKey = ([a]: [string, unknown], [b]: [string, unknown]): number =>
  a < b ? -1 : a > b ? 1 : 0;

/** The keys of every object in order. Not for a scene: a page can show the order of a mocked body. */
const stableJson = (value: unknown): string =>
  JSON.stringify(value, (_, each) =>
    each && typeof each === 'object' && !Array.isArray(each)
      ? Object.fromEntries(Object.entries(each).sort(byKey))
      : each
  );

const hashOf = (content: string | Buffer): string =>
  createHash('sha256').update(content).digest('hex');

/** The path and content hash of each file below `path` that is the site's own. */
async function siteFiles(folder: string, path = ''): Promise<[string, string][]> {
  const files: [string, string][] = [];
  for (const entry of await readdir(join(folder, path), { withFileTypes: true })) {
    const below = path ? `${path}/${entry.name}` : entry.name;
    if (below === PAGES) continue;
    if (entry.isDirectory()) files.push(...(await siteFiles(folder, below)));
    else files.push([below, hashOf(await readFile(join(folder, below)))]);
  }
  return files;
}

/** Of the scenes as they are packed, and the folder they are served from. */
export async function moduleManifestOf(scenes: WebScene[], folder: string): Promise<string> {
  const drawn: Record<string, unknown[]> = {};
  // The number in the path of a scene's own page moves with the scenes before it.
  const contentOf = async (open: string) =>
    open.startsWith(`/${PAGES}/`) ? { html: await readFile(join(folder, open), 'utf8') } : open;
  for (const { file, open, openAsAgent, ...scene } of scenes) {
    (drawn[file!] ??= []).push({
      ...scene,
      open: await contentOf(open),
      ...(openAsAgent && { openAsAgent: await contentOf(openAsAgent) }),
    });
  }
  const files = Object.keys(drawn);
  const eachFile = <Value>(valueOf: (file: string) => Value): Record<string, Value> =>
    Object.fromEntries(files.map((file) => [file, valueOf(file)]));

  const site = await siteFiles(folder);
  const hasSite = site.length > 0;
  return stableJson({
    version: 1,
    header: HEADER,
    moduleHashes: {
      ...eachFile((file) => hashOf(JSON.stringify(drawn[file]))),
      ...(hasSite && { [SITE_KEY]: hashOf(JSON.stringify(site.sort(byKey))) }),
    },
    storyClosures: eachFile(() => (hasSite ? [SITE_KEY] : [])),
    imports: eachFile(() => (hasSite ? [SITE_KEY] : [])),
    storyCounts: eachFile((file) => drawn[file].length),
    sceneIds: scenes.map((scene) => scene.id).sort(),
  });
}
