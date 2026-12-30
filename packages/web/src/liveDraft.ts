// What a scene held open is drawn from, as data, and the watch on the files it comes from.
import { createHash } from 'node:crypto';
import { readFileSync, watch } from 'node:fs';
import { stat } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { findScene } from './captureScene.js';
import { SITE_ORIGIN, type WebMock } from './drawWebScene.js';
import { messageOf } from './givenParts.js';
import { PAGES, webConfig } from './packScenes.js';
import type { ReadyRule, Step } from './scenes.js';

export type Draft = {
  /** The scenes file, relative to the project's folder. */
  file: string;
  /** Where the page is: the dev server's own origin, or the one the site and pages are served at. */
  origin: string;
  path: string;
  /** The project's dev server, when `sherlo.config.json` names one. */
  devServer?: string;
  /** Of a scene that opens a page of its own. */
  html?: string;
  /** Of a scene opened on the built site. */
  siteDir?: string;
  mocks: WebMock[];
  play: Step[];
  ready: string | ReadyRule;
};

export type Refusal = { kind: 'no-such-scene' | 'cannot-open'; message: string };

const CONFIG = 'sherlo.config.json';

/** Loads the scene afresh, its page made again. */
export async function draftScene(cwd: string, sceneId: string): Promise<Draft | Refusal> {
  const refused = (message: string): Refusal => ({ kind: 'cannot-open', message });
  try {
    const found = await findScene(cwd, sceneId);
    if ('message' in found) return { kind: 'no-such-scene', message: found.message };
    const { file, screen, name, scene } = found;
    const { open, mocks = [], play = [], ready } = scene;
    const title = `${screen}/${name}`;
    if (open === undefined) {
      return refused(
        `Scene ${title} takes given parts: only a scene with "open" can be held open for now`
      );
    }
    const { site, devServer } = await webConfig(cwd);
    const common = { file, devServer, mocks, play, ready };

    if (typeof open !== 'string') {
      try {
        const html = typeof open.html === 'function' ? await open.html() : open.html;
        return { ...common, origin: SITE_ORIGIN, path: `/${PAGES}/0.html`, html };
      } catch (thrown) {
        return refused(`Scene ${title} did not give its page: ${messageOf(thrown)}`);
      }
    }
    if (devServer) return { ...common, origin: new URL(devServer).origin, path: open };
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
  } catch (thrown) {
    return refused(messageOf(thrown));
  }
}

const isInside = (folder: string, path: string): boolean => path.startsWith(folder + sep);

const isSource = (cwd: string, path: string): boolean =>
  relative(cwd, path)
    .split(sep)
    .every((part) => part !== 'node_modules' && part !== 'dist' && !part.startsWith('.'));

/**
 * Tells of edits the drawn scene depends on: `remake` when the scene may have changed, `redraw`
 * when the built site did. Gives what stops the watch.
 */
export function watchDraft(
  cwd: string,
  draft: () => Draft | undefined,
  { remake, redraw }: { remake: () => void; redraw: () => void }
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
    let content: string;
    try {
      content = createHash('sha1').update(readFileSync(path)).digest('hex');
    } catch (thrown) {
      if ((thrown as NodeJS.ErrnoException).code === 'EISDIR') return false;
      content = 'gone';
    }
    if (seen.get(path) === content) return false;
    seen.set(path, content);
    return true;
  };

  const changed = (path: string): void => {
    const current = draft();
    if (current?.siteDir && isInside(current.siteDir, path)) {
      if (isEdit(path)) soon(300, redraw);
      return;
    }
    // Until the first draft is there, anything may be what it is made from.
    const counts =
      !current || current.html !== undefined
        ? isSource(cwd, path)
        : path === join(cwd, current.file);
    if (counts && isEdit(path)) soon(100, remake);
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
