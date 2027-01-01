/** Which screens the written scenes show, and what opens in a screen that no scene names - pure. */
import type { Opening } from './looks';
import { framesOf, opensRoute } from './routes';
import type { ScreenGraph } from './screenGraph';
import type { WrittenScene } from './writtenScenes';

/**
 * The scenes that show each screen and part: the scene opens its address, or the scenes file imports it or
 * something that draws it. `unplaced` holds the scenes the code ties to no screen.
 */
export function placeScenes(graph: ScreenGraph, scenes: WrittenScene[]) {
  const { parsed, entries, routes, rendersOf, passesOf } = graph;
  const byFile = new Map<string, WrittenScene[]>();
  const unplaced: WrittenScene[] = [];

  for (const scene of scenes) {
    const open = scene.open?.replace(/^\*(?=\/)/, '') ?? '*';
    const matches = [...routes].flatMap(([file, { addresses }]) =>
      addresses
        .filter((address) => !open.startsWith('*') && opensRoute(open, address))
        .map((address) => ({ file, changing: address.split(/[[:*]/).length }))
    );
    // `/build/new` is drawn by the route written so, before `/build/[id]`.
    const fewest = Math.min(...matches.map(({ changing }) => changing));
    const opened = matches.filter(({ changing }) => changing === fewest).map(({ file }) => file);
    // The frame of a page is drawn with it, but a page the frame names is not.
    const framed = opened
      .flatMap((file) => framesOf(file, parsed.keys()))
      .flatMap((frame) => [...(rendersOf.get(frame) ?? [])])
      .filter((file) => !entries.has(file));
    const reached = new Set([
      ...opened,
      ...framed,
      ...(rendersOf.get(scene.file) ?? []),
      ...(passesOf.get(scene.file) ?? []),
    ]);
    // A Set also walks what is added to it on the way; the next screen is not drawn by this one.
    for (const file of reached) {
      byFile.set(file, [...(byFile.get(file) ?? []), scene]);
      for (const child of rendersOf.get(file) ?? []) if (!entries.has(child)) reached.add(child);
    }
    if (reached.size === 0) unplaced.push(scene);
  }
  return { byFile, unplaced };
}

/** Words the name of any opening may have, which tell no look apart. */
const COMMON_WORDS =
  /^(is|are|has|show|shown|showing|visible|open|opened|opens|expanded|modal|dialog|sheet|drawer|popover|popup|menu|dropdown|tabs?|view|bar|tooltip|accordion|collapsible|lightbox|details|root|bottom|action|alert|confirm|prompt|state|current|ref|present|window|the|a|an|undefined|null|true|false)$/;

const wordsOf = (text: string): string[] =>
  text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

/**
 * The openings no scene names, told BY NAME: no scene has all the words of the opening's tag, title
 * or condition in its id, `play` or `ready`.
 */
export function openingsInNoScene(openings: Opening[], scenes: WrittenScene[]): Opening[] {
  const scenesWords = scenes.map(({ id, words }) => new Set(wordsOf([id, ...words].join(' '))));
  return openings.filter(({ name, title, when }) => {
    const names = [name, title, when]
      .map((text) => wordsOf(text ?? '').filter((word) => !COMMON_WORDS.test(word)))
      .filter((words) => words.length > 0);
    return !names.some((words) =>
      scenesWords.some((sceneWords) => words.every((word) => sceneWords.has(word)))
    );
  });
}
