// The Difference of a scene: an entry of its `given` list that comes from `.sherlo/scenes/data/`.
// It is what sets the scene apart, so one the screen never used fails the scene.
import type { Given } from './types.js';

const SCENES_FOLDER = '/.sherlo/scenes/';
const DATA_FOLDER = `${SCENES_FOLDER}data/`;
/** `@scenes/data/message.mocks`, `~/data/message.mocks`, `#data/message.mocks`. */
const ALIAS_OF_DATA = /(^|[/@~#])data\/[^/]+\.mocks(\.[cm]?[jt]sx?)?$/;

/**
 * What a reader of the scene file knows of one entry of `given`: whether another file built it, its
 * name when it is a Difference, or a mark for each entry of a list.
 */
export type GivenMark = boolean | string | GivenMark[];

/** One entry of `given`, as the scene file writes it: `messagesFailed()`. */
export type Difference = { name: string };

export type MarkedPart<Part> = { part: Part; isShared: boolean; difference?: Difference };

/** A node of the scene file's source, as Babel gives it. */
type SourceNode = { type: string; [key: string]: any };

/** The path a relative `from` leads to, with no `.` or `..` in it. */
function importedPath(file: string, from: string): string {
  const folders = `/${file}`.replace(/\\/g, '/').split('/').slice(0, -1);
  for (const word of from.split('/')) {
    if (word === '..') folders.pop();
    else if (word !== '.') folders.push(word);
  }
  return folders.join('/');
}

function isDataImport(file: string, from: string): boolean {
  const scenesFile = `/${file}`.replace(/\\/g, '/');
  const at = scenesFile.lastIndexOf(SCENES_FOLDER);
  if (at === -1) return false;
  // Where an alias leads is not known here, so its own words have to name a file of data.
  if (!from.startsWith('.')) {
    return `/${from}`.includes(DATA_FOLDER) || ALIAS_OF_DATA.test(from);
  }
  const data = scenesFile.slice(0, at) + DATA_FOLDER;
  return `${importedPath(file, from)}/`.startsWith(data);
}

/** The expression under `as`, `satisfies`, `!` and parentheses. */
export function bareExpression(node: SourceNode): SourceNode {
  return typeof node.expression === 'object' ? bareExpression(node.expression) : node;
}

/**
 * The name of a `given` entry that is a Difference: `messagesFailed()` or `data.messagesFailed()`.
 * Undefined for every other entry, and in a scenes file outside `.sherlo/scenes`.
 */
export function differenceNameOf(
  entry: SourceNode,
  file: string,
  /** The module a name of the file is imported from, as the import writes it. */
  importedFrom: (name: string) => string | undefined
): string | undefined {
  const node = bareExpression(entry);
  const isCall = node.type === 'CallExpression';
  let head = isCall ? bareExpression(node.callee) : node;
  const members: string[] = [];
  while (head.type === 'MemberExpression') {
    if (!head.computed) members.unshift(head.property.name);
    head = bareExpression(head.object);
  }
  const from = head.type === 'Identifier' ? importedFrom(head.name) : undefined;
  if (from === undefined || !isDataImport(file, from)) return undefined;
  return [head.name, ...members].join('.') + (isCall ? '()' : '');
}

/** The parts of a `given`, in the order they are written, each beside what its mark says. */
export function markedParts<Part>(
  given: Given<Part> | undefined,
  mark: GivenMark = false,
  within?: Difference
): MarkedPart<Part>[] {
  if (given === undefined) return [];
  const difference = typeof mark === 'string' ? { name: mark } : within;
  if (!Array.isArray(given)) {
    const isShared = mark === true || difference !== undefined;
    return [{ part: given as Part, isShared, ...(difference && { difference }) }];
  }
  return (given as readonly Given<Part>[]).reduce<MarkedPart<Part>[]>(
    (parts, each, at) => [
      ...parts,
      ...markedParts(each, Array.isArray(mark) ? mark[at] : mark === true, difference),
    ],
    []
  );
}

/** Each Difference with everything its parts hold: a list a function returns counts as one. */
export function byDifference<Held>(
  parts: readonly { difference?: Difference; held: readonly Held[] }[]
): { name: string; held: Held[] }[] {
  const heldBy = new Map<Difference, Held[]>();
  for (const { difference, held } of parts) {
    if (difference) heldBy.set(difference, [...(heldBy.get(difference) ?? []), ...held]);
  }
  return [...heldBy].map(([{ name }, held]) => ({ name, held }));
}

type Mock = { kind: string; rule?: unknown };
type Rule = { matcher?: { method?: string; url?: unknown; operationName?: string } };

/**
 * A request or socket mock as the mocking engine names it in its "unmatched-rule" finding.
 * Undefined for one that lets requests out, which the engine does not count.
 */
function ruleTextOf({ kind, rule }: Mock): string | undefined {
  if ((kind !== 'request' && kind !== 'socket') || 'passthrough' in (rule as object)) {
    return undefined;
  }
  const { method = 'ANY', url, operationName } = (rule as Rule).matcher ?? {};
  const address = url === undefined ? '*' : String(url);
  if (kind === 'socket') return `WS ${address}`;
  return [method, address, operationName].filter((word) => word !== undefined).join(' ');
}

/**
 * The names of the Differences nothing of which was used. One with no request, socket or module
 * mock in it (storage, a clock, a phone setting) is never judged.
 */
export function neverUsedDifferences<Each extends Mock>(
  differences: readonly { name: string; held: readonly Each[] }[],
  {
    declared,
    unmatchedRules,
    isUnreadModule = () => false,
  }: {
    /** Every mock of the scene, in order. */
    declared: readonly Each[];
    /** The rules of the engine's "unmatched-rule" findings. */
    unmatchedRules: readonly string[];
    isUnreadModule?: (mock: Each) => boolean;
  }
): string[] {
  const isUnused = (mock: Each): boolean => {
    if (mock.kind === 'module') return isUnreadModule(mock);
    const text = ruleTextOf(mock);
    // Of the rules with one text only the last can answer, and the findings tell them apart only
    // by how many of them answered nothing.
    const alike = declared.filter((each) => ruleTextOf(each) === text);
    return (
      alike[alike.length - 1] !== mock ||
      unmatchedRules.filter((rule) => rule === text).length === alike.length
    );
  };
  return differences
    .filter(({ held }) => {
      const judged = held.filter((mock) => mock.kind === 'module' || ruleTextOf(mock));
      return judged.length > 0 && judged.every(isUnused);
    })
    .map(({ name }) => name);
}
