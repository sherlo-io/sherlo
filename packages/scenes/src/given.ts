// What a scene starts from: one list, which may hold lists of its own (a shared `given`).
import type { Given } from './types.js';
import { serverInCloud } from './words.js';

/** The parts of a `given`, in the order they are written, lists inside it opened. */
export function partsOf<Part>(given: Given<Part> | undefined): Part[] {
  if (given === undefined) return [];
  return Array.isArray(given)
    ? (given as readonly Given<Part>[]).reduce<Part[]>(
        (parts, each) => [...parts, ...partsOf(each)],
        []
      )
    : [given as Part];
}

/**
 * The parts that count when a later one takes the place of an earlier one: of those with one key,
 * the last, where it is written. A part with no key always stays.
 */
export function laterWins<Part>(
  parts: readonly Part[],
  keyOf: (part: Part) => string | undefined
): Part[] {
  const last = new Map<string, number>();
  parts.forEach((part, at) => {
    const key = keyOf(part);
    if (key !== undefined) last.set(key, at);
  });
  return parts.filter((part, at) => {
    const key = keyOf(part);
    return key === undefined || last.get(key) === at;
  });
}

/** Refuses a scene that starts a server, naming it: only the machine that has its code can run it. */
export function refuseServersInCloud<Part>(
  sceneId: string,
  parts: readonly Part[],
  /** What a part that starts a server is called; undefined for any other part. */
  serverTitleOf: (part: Part) => string | undefined
): void {
  for (const part of parts) {
    const title = serverTitleOf(part);
    if (title !== undefined) throw new Error(serverInCloud(sceneId, title));
  }
}
