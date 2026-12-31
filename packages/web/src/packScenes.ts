// The `open` scenes of a project as files: the site folder they are served from, and what each is.
import { execFile } from 'node:child_process';
import {
  cp,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { PAGES, type WebScene } from './drawWebScene.js';
import { messageOf } from './givenParts.js';
import { loadScenes, sceneId, scenesFiles } from './listScenes.js';
import type { Scene } from './scenes.js';
import { within } from './within.js';

const CONFIG = 'sherlo.config.json';
const HTML_MS = 30_000;
const MOST_SCENES = 100;
const MOST_PACKED = 100 * 1024 * 1024;
const MOST_UNPACKED = 300 * 1024 * 1024;

export type FoundScene = { id: string; screen: string; name: string; scene: Scene };

/** Neither links, nor hidden files (.env among them), nor source maps, nor installed packages. */
export async function isPacked(path: string): Promise<boolean> {
  const name = basename(path);
  if (name.startsWith('.') || name.endsWith('.map') || name === 'node_modules') return false;
  return !(await lstat(path)).isSymbolicLink();
}

/** What `sherlo.config.json` says of the web project. */
export async function webConfig(
  cwd: string
): Promise<{ site?: string; devServer?: string; hotReload?: string }> {
  const text = await readFile(join(cwd, CONFIG), 'utf8').catch(() => undefined);
  if (text === undefined) return {};
  try {
    return JSON.parse(text).web ?? {};
  } catch (thrown) {
    throw new Error(`${CONFIG} is not JSON: ${messageOf(thrown)}`);
  }
}

/** The page a scene makes itself. */
export async function htmlOf({ html }: Exclude<Scene['open'], string | undefined>) {
  if (typeof html !== 'function') return html;
  return within(HTML_MS, html(), `its html function did not finish in ${HTML_MS / 1_000} s`);
}

/** Copies the site's files into `folder`; gives what stands in the way. */
async function copySite(
  cwd: string,
  folder: string,
  siteDir?: string
): Promise<string | undefined> {
  const named = siteDir ?? (await webConfig(cwd)).site;
  if (!named) {
    return `A scene opens a path: name the built site's folder as web.site in ${CONFIG}`;
  }
  const site = resolve(cwd, named);
  if (!(await stat(site).catch(() => undefined))?.isDirectory()) {
    return `The site folder ${named} is not there: build the site first`;
  }
  const entries = await readdir(site);
  if (entries.includes(PAGES)) {
    return `The site folder ${named} holds ${PAGES}, a name Sherlo keeps`;
  }
  for (const entry of entries) {
    await cp(join(site, entry), join(folder, entry), { recursive: true, filter: isPacked });
  }
  return undefined;
}

/**
 * Puts what the scenes are served from into `folder`, and tells each scene as data. Every scene
 * that cannot be is a line of `problems`.
 */
export async function stageScenes({
  cwd,
  found,
  folder,
  siteDir,
}: {
  cwd: string;
  found: FoundScene[];
  folder: string;
  siteDir?: string;
}): Promise<{ scenes: WebScene[]; problems: string[] }> {
  const scenes: WebScene[] = [];
  const problems: string[] = [];
  let pages = 0;

  if (found.some(({ scene }) => typeof scene.open === 'string')) {
    const problem = await copySite(cwd, folder, siteDir).catch(messageOf);
    if (problem) problems.push(problem);
  }

  for (const { id, screen, name, scene } of found) {
    const { open, mocks = [], play = [], ready, figmaUrl } = scene;
    const title = `${screen}/${name}`;
    if (open === undefined) {
      problems.push(`Scene ${title} takes given parts: only a scene with "open" can be sent`);
      continue;
    }
    let path: string;
    if (typeof open === 'string') {
      path = open;
    } else {
      try {
        const html = await htmlOf(open);
        path = `/${PAGES}/${pages++}.html`;
        await mkdir(join(folder, PAGES), { recursive: true });
        await writeFile(join(folder, path), html);
      } catch (thrown) {
        problems.push(`Scene ${title} did not give its page: ${messageOf(thrown)}`);
        continue;
      }
    }
    // JSON leaves out what is not set.
    const settings = { figmaUrl, disableScrollCapture: scene.disableScrollCapture };
    scenes.push({ id, name: title, open: path, mocks, play, ready, ...settings });
  }
  return { scenes, problems };
}

/** The bytes of the files under a folder that holds no links. */
async function sizeOf(path: string): Promise<number> {
  const entry = await stat(path);
  if (!entry.isDirectory()) return entry.size;
  let size = 0;
  for (const name of await readdir(path)) size += await sizeOf(join(path, name));
  return size;
}

/** The files a cloud run takes. Throws with every problem at once, one a line. */
export async function packScenes({
  cwd,
  siteDir,
}: {
  cwd: string;
  siteDir?: string;
}): Promise<{ scenesJson: string; siteTarGz: Buffer; sceneNames: string[] }> {
  const found: FoundScene[] = [];
  const problems: string[] = [];
  for (const scenesFile of await scenesFiles(cwd)) {
    try {
      const loaded = await loadScenes(cwd, scenesFile.file);
      for (const [name, scene] of Object.entries(loaded)) {
        found.push({ id: sceneId(scenesFile, name), screen: scenesFile.screen, name, scene });
      }
    } catch (thrown) {
      problems.push(messageOf(thrown));
    }
  }
  if (found.length === 0 && problems.length === 0) problems.push('There is no scene');
  if (found.length > MOST_SCENES) {
    problems.push(`${found.length} scenes: a run takes at most ${MOST_SCENES}`);
  }

  const work = await mkdtemp(join(tmpdir(), 'sherlo-pack-'));
  try {
    const folder = join(work, 'site');
    await mkdir(folder);
    const staged = await stageScenes({ cwd, found, folder, siteDir });
    problems.push(...staged.problems);
    const unpacked = await sizeOf(folder);
    if (unpacked > MOST_UNPACKED) {
      problems.push(`The site is ${unpacked} bytes: a run takes at most ${MOST_UNPACKED}`);
    }
    if (problems.length > 0) throw new Error(problems.join('\n'));

    const archive = join(work, 'site.tar.gz');
    const entries = await readdir(folder);
    await promisify(execFile)('tar', ['-czf', archive, '-C', folder, '--', ...entries], {
      // macOS's tar would add a "._" file beside each file with extended attributes.
      env: { ...process.env, COPYFILE_DISABLE: '1' },
    });
    const siteTarGz = await readFile(archive);
    const scenesJson = JSON.stringify({ version: 1, scenes: staged.scenes });
    const packed = siteTarGz.length + Buffer.byteLength(scenesJson);
    if (packed > MOST_PACKED) {
      throw new Error(`The packed run is ${packed} bytes: at most ${MOST_PACKED} is taken`);
    }
    return { scenesJson, siteTarGz, sceneNames: staged.scenes.map((scene) => scene.name) };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
