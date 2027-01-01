// The scenes files of a project, and the scenes in them.
import { existsSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import fastGlob from 'fast-glob';
import { tsImport } from 'tsx/esm/api';
import {
  refusedScene,
  refuseOldKeys,
  refuseSameIds,
  refuseWrongScene,
  SCENE_FILE_ENDINGS,
  sceneIdOf,
  scenePathOf,
} from './builtIn/scenes/index.js';
import { messageOf } from './builtIn/scenes/ready.js';
import { isTerminal, type Scene, wrongOnWeb } from './scenes.js';

export type ListedScene = {
  id: string;
  file: string;
  /** Where the file sits, as `Build/Comments`. */
  screen: string;
  name: string;
  /** It shows what a command printed, for a person and for an agent. */
  terminal?: true;
};

/**
 * The scenes files under `cwd`, relative to it and none of them loaded.
 */
export async function scenesFiles(cwd: string): Promise<string[]> {
  // With `dot` off, `.sherlo` is entered only where it is named.
  const files = await fastGlob(
    SCENE_FILE_ENDINGS.flatMap((ending) => [`**/*${ending}`, `**/.sherlo/scenes/**/*${ending}`]),
    { cwd, ignore: ['**/node_modules/**', '**/dist/**'], dot: false }
  );
  return files.sort();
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

/** What a scenes file default-exports, as the files are now. */
async function exportOf(cwd: string, file: string, sources: Set<string>): Promise<unknown> {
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
    return loaded.default?.default ?? loaded.default;
  } catch (thrown) {
    throw new Error(`Could not load ${file}: ${(thrown as Error).message}`);
  }
}

/**
 * The scenes of a file, none when it exports no scenes; one that could not run is refused. The
 * project's files they were loaded from are added to `sources`.
 */
export async function loadScenes(
  cwd: string,
  file: string,
  sources = new Set<string>()
): Promise<Record<string, Scene>> {
  const exported = (await exportOf(cwd, file, sources)) as { scenes?: Record<string, Scene> };
  refuseOldKeys(file, 'the file', exported);
  const scenes = exported?.scenes ?? {};
  for (const [name, scene] of Object.entries(scenes)) {
    refuseOldKeys(file, `scene ${name}`, scene);
    const moreInputs = ['open', 'figmaUrl', 'disableScrollCapture'];
    refuseWrongScene({ file, name, scene }, { moreInputs, needsReady: true });
    const wrong = wrongOnWeb(name, scene);
    if (wrong !== undefined) throw new Error(refusedScene(file, name, wrong));
  }
  return scenes;
}

/** A scenes file that gives no scenes, and why. */
export type BrokenFile = { file: string; screen: string; error: string };

/** The scenes of every good file, and each file that is broken. */
export async function listScenesAndBroken({
  cwd,
}: {
  cwd: string;
}): Promise<{ scenes: ListedScene[]; broken: BrokenFile[] }> {
  const listed: ListedScene[] = [];
  const broken: BrokenFile[] = [];
  for (const file of await scenesFiles(cwd)) {
    const screen = scenePathOf(file).join('/');
    try {
      const found = Object.entries(await loadScenes(cwd, file)).map(([name, { open }]) => ({
        id: sceneIdOf(file, name),
        file,
        screen,
        name,
        ...(isTerminal(open) && { terminal: true as const }),
      }));
      refuseSameIds([...listed, ...found]);
      listed.push(...found);
    } catch (thrown) {
      broken.push({ file, screen, error: messageOf(thrown) });
    }
  }
  return { scenes: listed, broken };
}

export async function listScenes({ cwd }: { cwd: string }): Promise<ListedScene[]> {
  const { scenes, broken } = await listScenesAndBroken({ cwd });
  if (broken.length > 0) throw new Error(broken[0].error);
  return scenes;
}
