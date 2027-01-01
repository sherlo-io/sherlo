// What a scene held open is drawn from, as data, and the watch on the files it comes from.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, realpathSync, statSync, watch } from 'node:fs';
import { stat } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { partsOf, SCENE_FILE_ENDINGS } from './builtIn/scenes/index.js';
import { messageOf } from './builtIn/scenes/ready.js';
import { findScene } from './captureScene.js';
import { describeFile, type SceneDescription } from './describeScene.js';
import { PAGES, SITE_ORIGIN } from './drawWebScene.js';
import { givenMarksOf } from './givenMarks.js';
import type { PackedDifference } from './neverUsedIn.js';
import { packPart, type PagePart, splitServers } from './packedParts.js';
import { differencesIn, pagesOf, webConfig } from './packScenes.js';
import { type Kind, kindOf, recordReads } from './recordReads.js';
import type { PlayStep, Ready, Scene } from './scenes.js';

export type Draft = {
  id: string;
  /** "Screen/Scene". */
  name: string;
  /** The scenes file, relative to the project's folder. */
  file: string;
  /** Where the page is: the dev server's own origin, or the one the site and pages are served at. */
  origin: string;
  path: string;
  /** The project's dev server, when `sherlo.config.json` names one. */
  devServer?: string;
  /** Where the dev server's hot reload socket is, when not on its own port (`web.hotReload`). */
  hotReload?: string;
  /** Of a scene that opens a page of its own. */
  html?: string;
  /** What the agent device shows instead, of a scene that shows a command's output. */
  agentHtml?: string;
  /** Of a scene opened on the built site. */
  siteDir?: string;
  /** The built site's folder, when a dev server serves the page and `web.site` names one too. */
  builtSite?: string;
  /** Packed, so that two drafts compare as JSON. */
  given: PagePart[];
  /** As of a packed scene (`WebScene`). */
  differences?: PackedDifference[];
  play: PlayStep[];
  ready: Ready;
  /** What the person reads about the scene, its private values hidden. */
  description?: SceneDescription;
  fileText?: string;
};

export type Refusal = { kind: 'no-such-scene' | 'cannot-open'; message: string };

const CONFIG = 'sherlo.config.json';

/** After a load that failed, what it would have read is not known: any such file may mend it. */
const CODE = /\.([cm]?[jt]sx?|json|css)$/;

export const isScenesFile = (path: string): boolean =>
  SCENE_FILE_ENDINGS.some((ending) => path.endsWith(ending));

/** The path as the file system knows it, of a file that is not there too. */
function realPath(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    const folder = dirname(path);
    return folder === path ? path : join(realPath(folder), basename(path));
  }
}

/** What tells a file's content apart; nothing of a folder. */
function contentOf(path: string): string | undefined {
  try {
    return createHash('sha1').update(readFileSync(path)).digest('hex');
  } catch (thrown) {
    return (thrown as NodeJS.ErrnoException).code === 'EISDIR' ? undefined : 'gone';
  }
}

/**
 * Asks whether the files and folders are still as they were at `since`, a moment just past, and
 * whether what was only looked for is still there, or still not.
 */
function unchangedSince(
  since: number,
  paths: Set<string>,
  lookedFor: Map<string, Kind>
): () => boolean {
  // Of a folder, the names in it.
  const stateOf = (path: string): string => contentOf(path) ?? readdirSync(path).sort().join('/');
  const states = [...paths].flatMap((path) => {
    const stats = statSync(path, { throwIfNoEntry: false });
    // A device or a pipe has no content to compare.
    if (stats && !stats.isFile() && !stats.isDirectory()) return [];
    // One written after that moment counts as changed: what was read of it is not known.
    const state = stats ? stats.ctimeMs < since && stateOf(path) : 'gone';
    return [[path, state] as const];
  });
  return () =>
    states.every(([path, state]) => stateOf(path) === state) &&
    [...lookedFor].every(([path, kind]) => kindOf(path) === kind);
}

/** Why an address of the project's config cannot be used. */
function wrongAddress(
  name: string,
  value: string | undefined,
  scheme: 'http' | 'ws'
): string | undefined {
  if (value === undefined) return undefined;
  if (new RegExp(`^${scheme}s?://`).test(value) && URL.canParse(value)) return undefined;
  const example = `${scheme}://localhost:${scheme === 'ws' ? 24678 : 3000}`;
  return `web.${name} in ${CONFIG} is "${value}": write the whole address, as "${example}"`;
}

/**
 * Loads the scene afresh each time, its page made again. While the files a scene came from, the
 * imported, the read and the looked for ones, are as they were, the scene loaded before is kept:
 * what differs then is the time or a random value, which is no edit.
 */
export function sceneDrafts(cwd: string, sceneId: string) {
  const refused = (message: string): Refusal => ({ kind: 'cannot-open', message });
  let last: { scene: Scene; unchanged: () => boolean } | undefined;
  /** What the last load read or looked for; none after one that failed. */
  let depended: Set<string> | undefined;

  const make = async (
    sources: Set<string>,
    lookedFor: Map<string, Kind>
  ): Promise<Draft | Refusal> => {
    const since = Date.now();
    const recording = <T>(run: () => Promise<T>) => recordReads({ read: sources, lookedFor }, run);
    const found = await recording(() => findScene(cwd, sceneId, sources));
    if ('message' in found) return { kind: 'no-such-scene', message: found.message };
    const { id, file, screen, name, scene, scenes } = found;
    const title = `${screen}/${name}`;
    if (!last?.unchanged()) {
      last = { scene, unchanged: unchangedSince(since, sources, lookedFor) };
    }
    // A page is made by what was loaded now, as its function may load files of its own: its mocks and
    // steps are then of the same load.
    const drawn = typeof scene.open === 'object' ? scene : last.scene;
    const { play = [], ready, open = '/' } = drawn;
    const { servers, pageParts } = splitServers(partsOf(drawn.given));
    if (servers.length > 0) {
      return refused(
        `Scene ${title} starts "${servers[0].title}" in its given list: a scene with a server cannot be held open for now`
      );
    }
    const { site, devServer, hotReload } = await webConfig(cwd);
    const wrong =
      wrongAddress('devServer', devServer, 'http') ?? wrongAddress('hotReload', hotReload, 'ws');
    if (wrong) return refused(wrong);
    const given = pageParts.map(packPart);
    // A file that cannot be described is still drawn.
    const about = await describeFile(cwd, file, scenes).catch(() => undefined);
    // A page a scene makes itself has no app that asks for anything.
    const differences =
      typeof open === 'string'
        ? differencesIn(drawn, (await givenMarksOf(cwd, file))(name, drawn.given))
        : [];
    const common = {
      id,
      name: title,
      file,
      ...(differences.length > 0 && { differences }),
      devServer,
      hotReload,
      given,
      play,
      ready,
      description: about?.descriptions[id],
      fileText: about?.fileText,
    };

    if (typeof open !== 'string') {
      try {
        const pages = await recording(() => pagesOf(open));
        return { ...common, origin: SITE_ORIGIN, path: `/${PAGES}/0.html`, ...pages };
      } catch (thrown) {
        return refused(`Scene ${title} did not give its page: ${messageOf(thrown)}`);
      }
    }
    if (devServer) {
      const builtSite = site ? resolve(cwd, site) : undefined;
      return { ...common, origin: new URL(devServer).origin, path: open, builtSite };
    }
    if (!site) {
      return refused(
        `A scene opens a path: name the project's dev server as web.devServer, or the built site's folder as web.site, in ${CONFIG}`
      );
    }
    const siteDir = resolve(cwd, site);
    if (!(await stat(siteDir).catch(() => undefined))?.isDirectory()) {
      return refused(
        `The site folder ${site} is not there: build the site, or name the dev server as web.devServer in ${CONFIG}`
      );
    }
    return { ...common, origin: SITE_ORIGIN, path: open, siteDir };
  };
  const draft = async (): Promise<Draft | Refusal> => {
    const sources = new Set<string>();
    const lookedFor = new Map<string, Kind>();
    const made = await make(sources, lookedFor).catch((thrown) => refused(messageOf(thrown)));
    depended =
      'message' in made ? undefined : new Set([...sources, ...lookedFor.keys()].map(realPath));
    return made;
  };
  return Object.assign(draft, {
    /** Whether a change of the file may change the scene. */
    dependsOn: (path: string): boolean => {
      if (isScenesFile(path) || [CONFIG, 'tsconfig.json'].includes(basename(path))) return true;
      if (!depended) return CODE.test(path);
      const real = realPath(path);
      return depended.has(real) || depended.has(dirname(real));
    },
  });
}

const isInside = (folder: string, path: string): boolean => path.startsWith(folder + sep);

const isSource = (cwd: string, path: string): boolean =>
  relative(cwd, path)
    .split(sep)
    .every(
      (part, index, parts) =>
        part !== 'node_modules' &&
        part !== 'dist' &&
        // Of the dot folders only the project's scenes are source.
        (!part.startsWith('.') || (part === '.sherlo' && parts[index + 1] === 'scenes'))
    );

/**
 * Tells of edits the drawn scene depends on: `remake` when the scene may have changed, `redraw`
 * when the built site did. A change of any other file is left alone, so that a log written into
 * the project loads nothing. Gives what stops the watch.
 */
export function watchDraft(
  cwd: string,
  draft: () => Draft | undefined,
  {
    remake,
    redraw,
    dependsOn,
  }: { remake: () => void; redraw: () => void; dependsOn: (path: string) => boolean }
): { follow: () => void; stop: () => void } {
  const seen = new Map<string, string>();
  const timers = new Map<() => void, NodeJS.Timeout>();
  const watched = new Map<string, () => void>();

  // Writes that come together are told once; a build writes many files over a while.
  const soon = (ms: number, tell: () => void): void => {
    clearTimeout(timers.get(tell));
    timers.set(tell, setTimeout(tell, ms));
  };

  /** A file written with the content it had is no edit: making a page may write files. */
  const isEdit = (path: string): boolean => {
    const content = contentOf(path);
    if (content === undefined || seen.get(path) === content) return false;
    seen.set(path, content);
    return true;
  };

  const changed = (path: string): void => {
    const current = draft();
    if (current?.siteDir && isInside(current.siteDir, path)) {
      if (isEdit(path)) soon(300, redraw);
      return;
    }
    // A scene may import any file of the project. One that leaves the draft equal redraws nothing,
    // so the app's own edits stay with the dev server's hot reload.
    if (!isSource(cwd, path) || !dependsOn(path) || !isEdit(path)) return;
    soon(100, remake);
  };

  const watchFolder = (folder: string): void => {
    if (watched.has(folder)) return;
    const watcher = watch(folder, { recursive: true }, (_, name) => {
      if (name) changed(join(folder, String(name)));
    });
    // A folder that goes away ends its watch, not the scene.
    watcher.on('error', () => {});
    watched.set(folder, () => watcher.close());
  };
  watchFolder(cwd);

  return {
    /** A site outside the project is watched from the folder that holds it: a build may remake it. */
    follow: () => {
      const siteDir = draft()?.siteDir;
      if (siteDir && !isInside(cwd, siteDir)) watchFolder(dirname(siteDir));
    },
    stop: () => {
      for (const timer of timers.values()) clearTimeout(timer);
      for (const close of watched.values()) close();
    },
  };
}
