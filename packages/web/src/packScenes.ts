// The scenes of a project as files: the site folder they are served from, and what each is.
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
import {
  byDifference,
  type GivenMark,
  markedParts,
  partsOf,
  refuseSameIds,
  refuseServersInCloud,
  sceneIdOf,
  scenePathOf,
} from './builtIn/scenes/index.js';
import { messageOf } from './builtIn/scenes/ready.js';
import { describeFile, type SceneDescription } from './describeScene.js';
import { PAGES, type WebScene } from './drawWebScene.js';
import { givenMarksOf } from './givenMarks.js';
import { loadScenes, scenesFiles } from './listScenes.js';
import { moduleManifestOf } from './moduleManifest.js';
import type { PackedDifference } from './neverUsedIn.js';
import { letsRequestsOut, packPart, splitServers } from './packedParts.js';
import { type HtmlPage, isServer, type Scene, type TerminalPage } from './scenes.js';
import { type Reader, terminalPage } from './terminalPage.js';
import { within } from './within.js';

const CONFIG = 'sherlo.config.json';
const HTML_MS = 30_000;
const MOST_SCENES = 100;
const MOST_PACKED = 100 * 1024 * 1024;
const MOST_UNPACKED = 300 * 1024 * 1024;

export type FoundScene = { id: string; file: string; screen: string; name: string; scene: Scene };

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

const finished = <Made>(name: string, making: Made | Promise<Made>): Promise<Made> =>
  within(
    HTML_MS,
    Promise.resolve(making),
    `its ${name} function did not finish in ${HTML_MS / 1_000} s`
  );

// A render may swap the process's output and exit for its own and put them back after: two at once
// could leave them swapped for good.
let lastRender: Promise<unknown> = Promise.resolve();

/** Starts `render` once the one before it has ended, well or not, or was given up on. */
function inTurn(render: () => string | Promise<string>): Promise<string> {
  const made = lastRender.then(() => finished('terminal', render()));
  lastRender = made.catch(() => {});
  return made;
}

/** The page a scene makes itself, and the one the agent device shows in its place, if any. */
export async function pagesOf(
  open: HtmlPage | TerminalPage
): Promise<{ html: string; agentHtml?: string }> {
  if ('html' in open) {
    const { html } = open;
    return { html: typeof html === 'function' ? await finished('html', html()) : html };
  }
  // One after the other: both may read and set the same things of this process.
  const pageFor = async (reader: Reader): Promise<string> =>
    terminalPage(await inTurn(() => open.terminal(reader)), reader);
  return { html: await pageFor('person'), agentHtml: await pageFor('agent') };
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

/** The scene's Differences, each with the places of its parts in the packed `given`. */
export function differencesIn({ given }: Scene, mark: GivenMark): PackedDifference[] {
  const pageParts = markedParts(given, mark).filter(({ part }) => !isServer(part));
  return byDifference(pageParts.map(({ difference }, at) => ({ difference, held: [at] }))).map(
    ({ name, held }) => ({ name, parts: held })
  );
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
  const savePage = async (html: string): Promise<string> => {
    const path = `/${PAGES}/${pages++}.html`;
    await mkdir(join(folder, PAGES), { recursive: true });
    await writeFile(join(folder, path), html);
    return path;
  };

  const opensSite = ({ open = '/', given }: Scene): boolean =>
    typeof open === 'string' && !partsOf(given).some(isServer);
  if (found.some(({ scene }) => opensSite(scene))) {
    const problem = await copySite(cwd, folder, siteDir).catch(messageOf);
    if (problem) problems.push(problem);
  }

  const marks = new Map<string, ReturnType<typeof givenMarksOf>>();
  const marksOf = (file: string): ReturnType<typeof givenMarksOf> => {
    const known = marks.get(file) ?? givenMarksOf(cwd, file);
    marks.set(file, known);
    return known;
  };

  for (const { id, file, screen, name, scene } of found) {
    const { open = '/', play = [], ready, figmaUrl } = scene;
    const title = `${screen}/${name}`;
    let path: string;
    let openAsAgent: string | undefined;
    if (typeof open === 'string') {
      path = open;
    } else {
      try {
        const { html, agentHtml } = await pagesOf(open);
        path = await savePage(html);
        openAsAgent = agentHtml === undefined ? undefined : await savePage(agentHtml);
      } catch (thrown) {
        problems.push(`Scene ${title} did not give its page: ${messageOf(thrown)}`);
        continue;
      }
    }
    const given = splitServers(partsOf(scene.given)).pageParts.map(packPart);
    // A page a scene makes itself has no app that asks for anything.
    const differences =
      typeof open === 'string'
        ? differencesIn(scene, (await marksOf(file))(name, scene.given))
        : [];
    // JSON leaves out what is not set.
    const { disableScrollCapture } = scene;
    const settings = {
      openAsAgent,
      figmaUrl,
      disableScrollCapture,
      ...(differences.length > 0 && { differences }),
    };
    scenes.push({ id, name: title, file, open: path, given, play, ready, ...settings });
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

/** Why a cloud run cannot take the scene, which this machine may still draw. */
function cloudProblems({ id, screen, name, scene }: FoundScene): string[] {
  const parts = partsOf(scene.given);
  const problems: string[] = [];
  try {
    refuseServersInCloud(id, parts, (part) => (isServer(part) ? part.title : undefined));
  } catch (thrown) {
    problems.push(messageOf(thrown));
  }
  if (splitServers(parts).pageParts.some(letsRequestsOut)) {
    problems.push(
      `Scene ${screen}/${name} lets requests out with mockRequest.passthrough(): a cloud run has no network, so mock each request`
    );
  }
  return problems;
}

/** The files a cloud run takes. Throws with every problem at once, one a line. */
export async function packScenes({ cwd, siteDir }: { cwd: string; siteDir?: string }): Promise<{
  scenesJson: string;
  siteTarGz: Buffer;
  sceneNames: string[];
  /** What each scenes file is drawn from, as JSON; none when it could not be told. */
  moduleManifest?: string;
}> {
  const found: FoundScene[] = [];
  const problems: string[] = [];
  const descriptions: Record<string, SceneDescription> = {};
  const files: Record<string, string> = {};
  for (const file of await scenesFiles(cwd)) {
    try {
      const loaded = await loadScenes(cwd, file);
      const described = await describeFile(cwd, file, loaded);
      Object.assign(descriptions, described.descriptions);
      if (described.fileText !== undefined) files[file] = described.fileText;
      const screen = scenePathOf(file).join('/');
      for (const [name, scene] of Object.entries(loaded)) {
        found.push({ id: sceneIdOf(file, name), file, screen, name, scene });
      }
    } catch (thrown) {
      problems.push(messageOf(thrown));
    }
  }
  try {
    refuseSameIds(found);
  } catch (thrown) {
    problems.push(messageOf(thrown));
  }
  problems.push(...found.flatMap(cloudProblems));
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
    const scenesJson = JSON.stringify({
      version: 2,
      scenes: staged.scenes,
      descriptions,
      files,
    });
    const packed = siteTarGz.length + Buffer.byteLength(scenesJson);
    if (packed > MOST_PACKED) {
      throw new Error(`The packed run is ${packed} bytes: at most ${MOST_PACKED} is taken`);
    }
    const moduleManifest = await moduleManifestOf(staged.scenes, folder).catch(() => undefined);
    return {
      scenesJson,
      siteTarGz,
      sceneNames: staged.scenes.map((scene) => scene.name),
      ...(moduleManifest !== undefined && { moduleManifest }),
    };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
