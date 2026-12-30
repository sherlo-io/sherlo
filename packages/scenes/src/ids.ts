// The id of a scene, one rule for every platform: `<file>--<name>`, as `sign-in--menu-open`.
// The web and phone players do not run this package yet: each still makes ids with its own code.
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
