// What a scene says about itself, for a person to read beside its picture: how it is set up, in
// which lines of its file, and that file. Every private value is hidden here, on the machine that
// has the files.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parse } from '@babel/parser';
import { partsOf, sceneIdOf, scenePathOf } from './builtIn/scenes/index.js';
import { matchedBy } from './builtIn/scenes/names.js';
import { hidesTyped } from './builtIn/scenes/typedText.js';
import { targetOf, ruleOf } from './builtIn/scenes/types.js';
import { type UnmockedRequest, withoutQueryValues } from './drawWebScene.js';
import { splitServers, splitStorage } from './packedParts.js';
import type { PlayStep, Ready, Scene, Target } from './scenes.js';

/** A body longer than this is cut. */
const MOST_BODY = 2_000;
/** The keys of a JSON answer whose values are private. */
const SECRET = /token|password|secret|session|authorization|cookie|credential|api[-_]?key/i;
/** Words of the code itself: hidden as values they would take the code apart. */
const NEVER_HIDDEN = new Set(['true', 'false', 'null', 'undefined']);
const HIDDEN = 'hidden';

/** Stands where a private value was: the value itself never travels. */
export type Hidden = { hidden: true };

export type SceneRequestMock = {
  address: string;
  delayMs: number;
  /** The names of the headers whose values were hidden. */
  hiddenHeaders: string[];
  match: 'exact' | 'prefix' | 'regex';
  status: number;
  body?: string;
  contentType?: string;
  /** The body was too long and only its start is here. */
  isCut?: true;
  method?: string;
  /** Of a GraphQL request. */
  operationName?: string;
};

export type SceneDescription = {
  /** The raw id, as the command takes it: `map--one-package`. */
  id: string;
  /** "Screen/Scene" */
  name: string;
  opens: { path: string } | { ownPage: true };
  /** Plain words, one for each step. */
  play: string[];
  /** Plain words, one for each thing that must hold. */
  ready: string[];
  requests: SceneRequestMock[];
  storage: { kind: 'cookie' | 'local' | 'session'; name: string; value: Hidden }[];
  clock?: string;
  /** The scene's own lines in its file: a relative path, counted from 1, both ends included. */
  source?: { from: number; path: string; to: number };
};

/** One scene as one picture ran it: the scene file kept beside a picture. */
export type SceneRun = {
  version: 1;
  scene: SceneDescription;
  /** The whole file of the scene, its private values hidden. */
  fileText?: string;
  unmocked: UnmockedRequest[];
  pageErrors: string[];
  warnings: string[];
};

type Hide = (text: string) => string;

const partsIn = (scene: Scene) => splitStorage(splitServers(partsOf(scene.given)).pageParts);

function requestRules(scene: Scene): { matcher: any; answer: any }[] {
  return partsIn(scene).declarations.flatMap((part) =>
    part.kind === 'request' && 'matcher' in (part.rule as object) ? [part.rule as any] : []
  );
}

const jsonOf = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

const textsIn = (value: unknown): string[] => {
  if (typeof value === 'string' || typeof value === 'number') return [String(value)];
  return value && typeof value === 'object' ? Object.values(value).flatMap(textsIn) : [];
};

const secretsIn = (value: unknown): string[] =>
  value && typeof value === 'object'
    ? Object.entries(value).flatMap(([key, held]) =>
        SECRET.test(key) ? textsIn(held) : secretsIn(held)
      )
    : [];

const headersOf = (answer: { headers?: Record<string, string> }) => {
  const all = Object.entries(answer?.headers ?? {});
  const isType = ([name]: [string, string]) => name.toLowerCase() === 'content-type';
  return { contentType: all.find(isType)?.[1], hidden: all.filter((one) => !isType(one)) };
};

/** A query value this short is a page number more often than a secret, and stands in many places. */
const queryValuesOf = (address: unknown): string[] =>
  typeof address === 'string'
    ? [...address.matchAll(/[?&#][^=&#]*=([^&#]{6,})/g)].map((found) => found[1])
    : [];

/** Every value of a scene that no one else is to read. */
function privateValues(scene: Scene): string[] {
  const { storage } = partsIn(scene);
  const stored = [
    ...Object.values(storage.local),
    ...Object.values(storage.session),
    ...storage.cookies.map((cookie) => cookie.value),
  ];
  const typed = (scene.play ?? []).flatMap((step) => ('type' in step ? [step.type.text] : []));
  const answered = requestRules(scene).flatMap(({ matcher, answer }) => {
    const body = typeof answer?.body === 'string' ? jsonOf(answer.body) : answer?.body;
    const headers = headersOf(answer).hidden.map(([, value]) => String(value));
    return [
      ...headers,
      // "Bearer <token>": the token may be written by itself elsewhere.
      ...headers.flatMap((value) => value.split(/[\s;=]+/).filter((part) => part.length >= 8)),
      ...secretsIn(body),
      ...queryValuesOf(matcher.url),
    ];
  });
  return [
    ...typed,
    ...stored.flatMap((value) => [value, ...textsIn(jsonOf(value))]),
    ...answered,
    ...queryValuesOf(scene.open),
  ];
}

/** Replaces each of `values` in a text, and never takes a line from it. */
function hides(values: string[]): Hide {
  const lines = values
    .flatMap((value) => String(value).split(/\r?\n/))
    .filter((line) => !NEVER_HIDDEN.has(line));
  // The rule for typed text is the rule for every private value: the same forms, the same care
  // with a short one.
  const typed = hidesTyped(lines.map((text) => ({ type: { testID: '', text } })));
  return (text) => typed(text).replaceAll('<typed>', HIDDEN);
}

export type Node = { type: string; start: number; end: number; [key: string]: any };

/** Visits a node and what it holds; where `visit` answers false, what it holds is left out. */
export function walk(node: Node, visit: (node: Node) => boolean | void): void {
  if (visit(node) === false) return;
  for (const value of Object.values(node)) {
    for (const child of Array.isArray(value) ? value : [value]) {
      if (typeof child?.type === 'string') walk(child, visit);
    }
  }
}

export const keyOf = (node: Node): string | undefined =>
  node.type === 'ObjectProperty' ? String(node.key.name ?? node.key.value) : undefined;

const LITERALS = new Set(['StringLiteral', 'NumericLiteral', 'TemplateLiteral']);

/** The file's text with its private values hidden, on the lines it had. */
function maskedText(text: string, tree: Node, hide: Hide): string {
  const edits = new Map<number, { end: number; to: string }>();
  const replace = ({ start, end }: Node, to: string): void => {
    const newLines = text.slice(start, end).split('\n').length - 1;
    edits.set(start, { end, to: to + '\n'.repeat(newLines) });
  };
  /** Every value written in `node`, but not under a key of `kept`. */
  const hideAll = (node: Node, kept: string[] = []): void =>
    walk(node, (one) => {
      const key = keyOf(one);
      if (key !== undefined) {
        if (!kept.includes(key.toLowerCase())) hideAll(one.value, kept);
        return false;
      }
      if (!LITERALS.has(one.type)) return true;
      replace(one, `'${HIDDEN}'`);
      return false;
    });

  walk(tree, (node) => {
    if (node.type === 'CallExpression' && node.callee.name === 'browserStorage') {
      for (const argument of node.arguments as Node[]) {
        if (argument.type !== 'ObjectExpression') hideAll(argument);
        else {
          for (const property of argument.properties as Node[]) {
            // A cookie's name and path say which it is, not what it holds.
            const kept = keyOf(property) === 'cookies' ? ['name', 'path'] : [];
            hideAll(property.value ?? property, kept);
          }
        }
      }
      return false;
    }
    const key = keyOf(node);
    if (key === 'headers') hideAll(node.value, ['content-type']);
    if (key === 'type' && node.value.type === 'ObjectExpression') {
      for (const property of node.value.properties as Node[]) {
        if (keyOf(property) === 'text') hideAll(property.value);
      }
    }
    if (key === 'body') {
      walk(node.value, (held) => {
        if (SECRET.test(keyOf(held) ?? '')) hideAll(held.value);
      });
    }
    return true;
  });

  walk(tree, (node) => {
    if (!LITERALS.has(node.type)) return true;
    if (edits.has(node.start)) return false;
    const written = text.slice(node.start, node.end);
    // The value as well as the writing: one written with escapes does not read as its value. An
    // address whose only private values are in its query stays readable.
    const bare = node.type === 'StringLiteral' ? withoutQueryValues(node.value) : '';
    if (hide(bare) !== bare) {
      replace(node, `'${HIDDEN}'`);
    } else if (withoutQueryValues(written) !== written) {
      edits.set(node.start, { end: node.end, to: withoutQueryValues(written) });
    }
    return false;
  });

  let masked = '';
  let from = 0;
  for (const [start, { end, to }] of [...edits].sort(([one], [other]) => one - other)) {
    if (start < from) continue;
    masked += text.slice(from, start) + to;
    from = end;
  }
  return hide(masked + text.slice(from));
}

/** The lines of each scene, by its name, as the `scenes` object of the file writes them. */
function linesOf(tree: Node, names: string[]): Map<string, { from: number; to: number }> {
  const lines = new Map<string, { from: number; to: number }>();
  walk(tree, (node) => {
    if (keyOf(node) !== 'scenes' || node.value.type !== 'ObjectExpression') return;
    for (const property of node.value.properties as Node[]) {
      const name = String(property.key?.name ?? property.key?.value);
      if (names.includes(name)) {
        lines.set(name, { from: property.loc.start.line, to: property.loc.end.line });
      }
    }
  });
  return lines;
}

const targetWords = (target: Target): string => {
  const { index } = targetOf(target);
  const named = matchedBy(targetOf(target));
  if (!named) return 'an item with no name';
  const kinds = { testID: 'the item with testID', label: 'the item labeled', text: 'the text' };
  return `${kinds[named.by]} "${named.name}"${index ? ` (number ${index + 1})` : ''}`;
};

const sentence = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);

function readyWords(ready: Ready): string[] {
  const { testID, text, label, gone } = ruleOf(ready);
  const each = (names: string | string[] | undefined, words: (name: string) => string) =>
    [names ?? []].flat().map((name) => sentence(words(name)));
  return [
    ...each(testID, (name) => `${targetWords({ testID: name })} shows`),
    ...each(text, (name) => `${targetWords({ text: name })} shows`),
    ...each(label, (name) => `${targetWords({ label: name })} shows`),
    ...each(gone, (name) => `${targetWords({ testID: name })} is gone`),
  ];
}

function stepWords(step: PlayStep): string {
  if ('tap' in step) return `Tap ${targetWords(step.tap)}`;
  if ('longPress' in step) return `Press and hold ${targetWords(step.longPress)}`;
  if ('type' in step) return `Type into ${targetWords({ testID: step.type.testID })}`;
  if ('swipe' in step) {
    const { testID, index, direction } = step.swipe;
    return `Swipe ${direction} on ${targetWords({ testID, index })}`;
  }
  if ('open' in step) return `Open ${withoutQueryValues(step.open)}`;
  const rules = readyWords(step.ready).map(
    (words) => words.charAt(0).toLowerCase() + words.slice(1)
  );
  return `Wait until ${rules.join(' and ')}`;
}

function requestOf({ matcher, answer }: { matcher: any; answer: any }, hide: Hide) {
  const { url, method, operationName } = matcher;
  const { contentType, hidden } = headersOf(answer);
  const held = typeof answer?.body === 'string' ? jsonOf(answer.body) : answer?.body;
  const body =
    held !== null && typeof held === 'object'
      ? // A replacer sees each value as the page receives it: a Date as its text.
        JSON.stringify(held, (key, value) => (SECRET.test(key) ? HIDDEN : value), 2)
      : answer?.body === undefined
        ? undefined
        : String(answer.body);
  // Hidden first: a cut could leave the start of a secret.
  const shown = body === undefined ? undefined : hide(withoutQueryValues(body));
  const isJson = typeof answer?.body === 'object';
  const type = contentType ?? (isJson ? 'application/json' : undefined);
  const request: SceneRequestMock = {
    address: url === undefined ? '*' : hide(withoutQueryValues(String(url))),
    match:
      url === undefined || (typeof url === 'string' && url.endsWith('*'))
        ? 'prefix'
        : typeof url === 'string'
          ? 'exact'
          : 'regex',
    status: answer?.status ?? 200,
    delayMs: answer?.delayMs ?? 0,
    hiddenHeaders: hidden.map(([name]) => name),
    ...(method && { method }),
    ...(operationName && { operationName: hide(operationName) }),
    ...(type && { contentType: type }),
    ...(shown !== undefined && { body: shown.slice(0, MOST_BODY) }),
    ...(shown !== undefined && shown.length > MOST_BODY && { isCut: true as const }),
  };
  return request;
}

function descriptionOf(file: string, name: string, scene: Scene, hide: Hide): SceneDescription {
  const { open = '/', play = [], ready } = scene;
  const { declarations, storage } = partsIn(scene);
  const clock = declarations.filter((part) => part.kind === 'clock').at(-1);
  const moment = clock && 'time' in clock ? clock.time : undefined;
  const held = (kind: 'cookie' | 'local' | 'session', names: string[]) =>
    [...new Set(names)].map((key) => ({ kind, name: key, value: { hidden: true as const } }));
  return {
    id: sceneIdOf(file, name),
    name: [...scenePathOf(file), name].join('/'),
    opens: typeof open === 'string' ? { path: hide(withoutQueryValues(open)) } : { ownPage: true },
    play: play.map((step) => hide(stepWords(step))),
    ready: readyWords(ready).map(hide),
    requests: requestRules(scene).map((rule) => requestOf(rule, hide)),
    storage: [
      ...held(
        'cookie',
        storage.cookies.map((cookie) => cookie.name)
      ),
      ...held('local', Object.keys(storage.local)),
      ...held('session', Object.keys(storage.session)),
    ],
    ...(moment !== undefined && {
      clock: typeof moment === 'string' ? moment : new Date(moment).toISOString(),
    }),
  };
}

export function treeOf(file: string, text: string): Node | undefined {
  try {
    const typed = /\.tsx?$/.test(file) ? (['typescript'] as const) : [];
    const jsx = file.endsWith('.ts') ? [] : (['jsx'] as const);
    return parse(text, { sourceType: 'module', plugins: [...typed, ...jsx] }) as unknown as Node;
  } catch {
    return undefined;
  }
}

/**
 * What the scenes of one file say about themselves, by their ids, and the file's text. `scenes` is
 * every scene of the file: the values of each are hidden everywhere in it. A file that does not
 * parse gives no text and no lines.
 */
export async function describeFile(
  cwd: string,
  file: string,
  scenes: Record<string, Scene>
): Promise<{ descriptions: Record<string, SceneDescription>; fileText?: string }> {
  const text = await readFile(join(cwd, file), 'utf8');
  const tree = treeOf(file, text);
  const hide = hides(Object.values(scenes).flatMap(privateValues));
  const lines = tree && linesOf(tree, Object.keys(scenes));
  const descriptions: Record<string, SceneDescription> = {};
  for (const [name, scene] of Object.entries(scenes)) {
    const described = descriptionOf(file, name, scene, hide);
    const own = lines?.get(name);
    descriptions[described.id] = { ...described, ...(own && { source: { path: file, ...own } }) };
  }
  return { descriptions, ...(tree && { fileText: maskedText(text, tree, hide) }) };
}
