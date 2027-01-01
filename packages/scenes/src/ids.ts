// The id of a scene, one rule for every platform: `<file>--<name>`. MenuOpen of SignIn.scenes.ts is
// `signin--menu-open`.
import { sameId } from './words.js';

/** Every file name a scene file may have ends with one of these. The id is the same with each. */
export const SCENE_FILE_ENDINGS = [
  '.scenes.ts',
  '.scenes.tsx',
  '.scenes.js',
  '.scenes.jsx',
] as const;

export interface NamedScene {
  id: string;
  /** The scene's key in its file. */
  name: string;
  file: string;
}

/**
 * A name in words, the way Storybook makes a story's name from its export: `MenuOpen` is "Menu
 * Open", `Item2Full` is "Item 2 Full".
 */
export function wordsOfName(name: string): string {
  return name
    .replace(/[_\-.]/g, ' ')
    .replace(/([^\n])([A-Z])([a-z])/g, '$1 $2$3')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([a-z])([0-9])/gi, '$1 $2')
    .replace(/([0-9])([a-z])/gi, '$1 $2')
    .replace(/(\s|^)(\w)/g, (_match, space: string, letter: string) => space + letter.toUpperCase())
    .replace(/ +/g, ' ')
    .trim();
}

/** A scene's name as the second part of its id, the way Storybook makes a story's. */
const namePart = (name: string): string =>
  wordsOfName(name)
    .toLowerCase()
    .replace(/[ ’–—―′¿'`~!@#$%^&*()_|+\-=?;:'",.<>{}[\]\\/]/gi, '-')
    .replace(/-+/g, '-')
    .replace(/^-+/, '')
    .replace(/-+$/, '');

/** A scene file's name, without its folder and ending, as the first part of an id. */
const filePart = (screen: string): string =>
  screen
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** What a scene file is named for: `app/SignIn.scenes.tsx` is `SignIn`. */
export function screenOfFile(file: string): string {
  const base = file.slice(Math.max(file.lastIndexOf('/'), file.lastIndexOf('\\')) + 1);
  const ending = SCENE_FILE_ENDINGS.find((each) => base.endsWith(each));
  return ending ? base.slice(0, -ending.length) : base;
}

/** A name however it is spelled: `sign-in` and `SignIn` are one. */
const anySpelling = (name: string): string => name.replace(/[\s_.-]+/g, '').toLowerCase();

/**
 * Whether a scene file called `name` is named for the folders it sits in: for the last one, or for
 * the last few joined, as `BuildComments` in `Build/Comments` is.
 */
export const isNamedForFolders = (name: string, folders: readonly string[]): boolean =>
  folders.some((_, at) => anySpelling(folders.slice(at).join('')) === anySpelling(name));

/** The end of a name that only says what kind of thing it is: `ProjectsScreen` is shown whole. */
const KIND_OF_VIEW = /^(screen|page|view|modal)$/i;

/** `level` without the name of the folder above it: `BuildComments` in `Build` is `Comments`. */
function withoutParent(level: string, parent: string): string {
  if (!level.toLowerCase().startsWith(parent.toLowerCase())) return level;
  const rest = level.slice(parent.length);
  // The name of the folder above may also be only the start of a longer word.
  if (!/^[^a-z]/.test(rest)) return level;
  const shown = rest.replace(/^[^A-Za-z0-9]+/, '');
  return shown === '' || KIND_OF_VIEW.test(shown) ? level : shown;
}

const SCENES_FOLDER = '/.sherlo/scenes/';

/**
 * Where a person finds the scenes of `file`, from the widest group down: the folders it sits in
 * under `.sherlo/scenes`. `Project/Build/Comments/BuildComments.scenes.ts` is `Project`, `Build`,
 * `Comments`. Shown only: the id leaves folders out, so a moved file keeps its approved pictures.
 */
export function scenePathOf(file: string): string[] {
  const path = `/${file.replace(/\\/g, '/')}`;
  const name = screenOfFile(path);
  const at = path.lastIndexOf(SCENES_FOLDER);
  if (at === -1) return [name];

  const folders = path
    .slice(at + SCENES_FOLDER.length)
    .split('/')
    .slice(0, -1);
  let levels = [...folders, name];
  if (isNamedForFolders(name, folders.slice(-1))) {
    // Of two spellings of one name, the file's: `home/Home.scenes.ts` is `Home`.
    levels = [...folders.slice(0, -1), name];
  } else if (isNamedForFolders(name, folders)) {
    levels = folders;
  }
  return levels.map((level, depth) =>
    depth === 0 ? level : withoutParent(level, levels[depth - 1])
  );
}

/** The id of the scene `name` in `file`. Folders are no part of it. */
export const sceneIdOf = (file: string, name: string): string =>
  `${filePart(screenOfFile(file))}--${namePart(name)}`;

/** Refuses two scenes with one id, naming both and their files. */
export function refuseSameIds(scenes: readonly NamedScene[]): void {
  const byId = new Map<string, NamedScene>();
  for (const scene of scenes) {
    const other = byId.get(scene.id);
    if (other) throw new Error(sameId(scene.id, other, scene));
    byId.set(scene.id, scene);
  }
}
