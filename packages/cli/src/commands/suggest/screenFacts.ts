/**
 * WHAT TO KNOW BEFORE WRITING THE TESTS OF ONE SCREEN OR COMPONENT - pure, from the same graph the
 * ranking reads (./suggestItems): the real screen behind a thin route file, what it draws, the data
 * modules it reaches, the server queries it runs (through its own hooks too), the link params it
 * reads, and what can change how it looks (./looks, ./givenValues).
 */
import type * as babel from '@babel/types';
import path from 'path';
import { toPosixPath, walkNodes } from '../../helpers';
import { makeNeverGiven } from './givenValues';
import type { Control, Opening, State, Switch } from './looks';
import { openingsInNoScene, placeScenes } from './placedScenes';
import { GENERATED_OPERATION, type ScreenGraph } from './screenGraph';
import type { WrittenScenes } from './writtenScenes';

type StoreValue = { name: string; file: string; line: number };

export type ScreenFacts = {
  name: string;
  file: string;
  /** The thin route file in front of `file`, when the file asked about is not the real screen. */
  routeFile?: string;
  /** The ids of the scenes that show it; absent when scenes are off for the project's team. */
  scenes?: string[];
  /** Whether one of those scenes has a `play`. */
  hasPlay?: boolean;
  /** The ids of the scenes the code ties to no screen: one of them may show this one. */
  scenesOfNoScreen?: string[];
  storyFiles: string[];
  draws: string[];
  data: string[];
  /** The names of the GraphQL operations it runs, each once, in the order found. */
  queries: string[];
  linkParams: string[];
  opens: (Opening & { isInNoScene?: true })[];
  switches: Switch[];
  /** What store hooks read, told by the hooks' names. */
  store: StoreValue[];
  /**
   * The fields compared in a condition that decides what is drawn, and the values. `neverGiven`: the
   * ones the scenes give no field of that name.
   */
  values: { name: string; file: string; line: number; values: string[]; neverGiven?: string[] }[];
  states: State[];
  controls: Control[];
  testIDs: string[];
};

/** Libraries that fetch, keep state or store data: an import of one is data the screen reads. */
const DATA_LIBRARIES = [
  'axios',
  'ky',
  'swr',
  'urql',
  '@urql/',
  '@apollo/client',
  '@tanstack/',
  'react-query',
  'graphql-request',
  '@reduxjs/toolkit',
  'react-redux',
  'redux',
  'zustand',
  'jotai',
  'recoil',
  'mobx',
  'valtio',
  '@react-native-async-storage/async-storage',
  'react-native-mmkv',
  'expo-secure-store',
  'react-native-keychain',
  'expo-sqlite',
  '@nozbe/watermelondb',
  'realm',
  '@supabase/',
  'firebase',
  '@react-native-firebase/',
];
/** `components/atoms` holds the smallest parts of a design, not state. */
const DATA_FILE =
  /(^|\/)(api|apis|store|stores|(?<!components\/)atoms?|slices?|queries|query|client|storage|secure\w*|database|db|services?|repositor(y|ies)|models?)(\/|\.|$)/i;
const LINK_PARAM_HOOKS = new Set(['useLocalSearchParams', 'useGlobalSearchParams', 'useParams']);
const GRAPHQL_TAGS = new Set(['gql', 'graphql']);
const OPERATION = /\b(?:query|mutation|subscription)\s+([A-Za-z_]\w*)/g;
const HOOK_NAME = /^use[A-Z]/;
/** `useSelector`, `useCartStore`, `useAtomValue`. */
const STORE_HOOK = /^use\w*(Store|Selector|Atom|AtomValue)$/;

/** How many lines of one kind, and how many names of one line, are printed without `--all`. */
const LINES_OF_A_KIND = 6;
const NAMES_OF_A_LINE = 12;

const nameOfKey = (key: any): string | undefined =>
  key.type === 'Identifier' ? key.name : key.type === 'StringLiteral' ? key.value : undefined;

function keysOfPattern(pattern: any): string[] {
  if (pattern?.type !== 'ObjectPattern') return [];
  return pattern.properties.flatMap((property: any) =>
    property.type === 'ObjectProperty' && nameOfKey(property.key) ? [nameOfKey(property.key)!] : []
  );
}

function withoutExtension(file: string): string {
  return file.replace(/\.[jt]sx?$/, '').replace(/\/index$/, '');
}

export function screenFacts(
  graph: ScreenGraph,
  file: string,
  written: WrittenScenes | undefined
): ScreenFacts | undefined {
  const { parsed, resolve, components, rendersOf, wrappers, entries, routes } = graph;
  const { labelOf, realScreenOf, partsOf, looksIn, opensIn, valuesIn, storiesOf } = graph;
  if (!parsed.has(file)) return undefined;
  const screen = realScreenOf(file);
  const parts = partsOf(file);

  const data = new Map<string, Set<string>>();
  const linkParams = new Set<string>();
  const testIDs = new Set<string>();

  for (const address of [file, ...(routes.get(file)?.addresses ?? [])]) {
    for (const [, inFile, inCode] of address.matchAll(/\[(?:\.\.\.)?(\w+)\]|\/:(\w+)/g)) {
      linkParams.add(inFile ?? inCode);
    }
  }

  for (const part of parts) {
    const unit = parsed.get(part)!;
    for (const item of unit.imports) {
      const target = resolve(part, item.source);
      if (!target) {
        if (dataLibraryOf(item.source)) data.set(item.source, data.get(item.source) ?? new Set());
      } else if (!components.has(target) && target !== part) {
        const readsData =
          DATA_FILE.test(target) ||
          parsed.get(target)?.imports.some((inner) => dataLibraryOf(inner.source));
        if (!readsData) continue;
        const names = data.get(withoutExtension(target)) ?? new Set<string>();
        item.names
          .filter((name) => name !== 'default' && name !== '*')
          .forEach((name) => names.add(name));
        data.set(withoutExtension(target), names);
      }
    }
    linkParamsIn(unit.ast).forEach((name) => linkParams.add(name));
    testIDsIn(unit.ast).forEach((id) => testIDs.add(id));
  }

  const placed = written && placeScenes(graph, written.scenes);
  // The file asked about may be the real screen behind a route file, which the scenes open.
  const shownAs = [file, ...[...entries].filter((entry) => realScreenOf(entry) === file)];
  const scenes = written?.scenes.filter((scene) =>
    shownAs.some((each) => placed?.byFile.get(each)?.includes(scene))
  );
  const opens = opensIn(file);
  const inNoScene = new Set(scenes?.length ? openingsInNoScene(opens, scenes) : []);
  const neverGiven = written && makeNeverGiven(graph, written.modules);
  const isOwn = ({ file: part, isPassedOn }: { file: string; isPassedOn?: true }) =>
    !isPassedOn || part === screen;

  return {
    name: routes.get(file)?.name ?? labelOf(screen),
    file: screen,
    ...(screen !== file && { routeFile: file }),
    ...(scenes && {
      scenes: scenes.map(({ id }) => id),
      hasPlay: scenes.some(({ hasPlay }) => hasPlay),
      scenesOfNoScreen: placed!.unplaced.map(({ id }) => id),
    }),
    storyFiles: [...(storiesOf.get(file) ?? storiesOf.get(screen) ?? [])],
    draws: [...(rendersOf.get(screen) ?? [])].filter((part) => !wrappers.has(part)).map(labelOf),
    data: [...data].map(([module, names]) =>
      names.size > 0 ? `${module} (${[...names].join(', ')})` : module
    ),
    queries: queriesOf(graph, new Set(parts)),
    linkParams: [...linkParams],
    opens: opens.map((opening) =>
      inNoScene.has(opening) ? { ...opening, isInNoScene: true } : opening
    ),
    switches: parts.flatMap((part) => looksIn(part).switches),
    store: parts.flatMap((part) => storeValuesIn(part, parsed.get(part)!.ast)),
    values: valuesIn(parts).map((field) => ({
      ...field,
      values: field.values.map(({ text }) => text),
      ...(neverGiven && { neverGiven: neverGiven(field).map(({ text }) => text) }),
    })),
    states: parts.flatMap((part) => looksIn(part).states),
    controls: parts.flatMap((part) => looksIn(part).controls.filter(isOwn)),
    testIDs: [...testIDs],
  };
}

/** The link params the code reads, in a phone app's ways and in a web one's. */
function linkParamsIn(program: babel.Program): string[] {
  const names: string[] = [];
  walkNodes(program, (node: any) => {
    if (node.type === 'VariableDeclarator') {
      const init = node.init?.type === 'TSAsExpression' ? node.init.expression : node.init;
      const isRead =
        init?.type === 'CallExpression'
          ? LINK_PARAM_HOOKS.has(init.callee?.name)
          : init?.type === 'MemberExpression' && isParams(init);
      if (isRead) names.push(...keysOfPattern(node.id));
    } else if (node.type === 'CallExpression') {
      const typeArgument = node.typeParameters?.params?.[0];
      if (LINK_PARAM_HOOKS.has(node.callee?.name) && typeArgument?.type === 'TSTypeLiteral') {
        for (const member of typeArgument.members) {
          const key = member.key && nameOfKey(member.key);
          if (key) names.push(key);
        }
      }
      // `searchParams.get('tab')`, `searchParams?.get('tab')`.
    } else if (
      /^(Optional)?MemberExpression$/.test(node.type) &&
      !node.computed &&
      isParams(node.object)
    ) {
      if (node.property.name) names.push(node.property.name);
    }
    if (
      /^(Optional)?CallExpression$/.test(node.type) &&
      /^(get|getAll|has)$/.test(node.callee.property?.name) &&
      /searchParams$/i.test(node.callee.object?.name ?? node.callee.object?.property?.name ?? '') &&
      node.arguments[0]?.type === 'StringLiteral'
    ) {
      names.push(node.arguments[0].value);
    }
  });
  return names;
}

/** What the store hooks of a file read: `useSelector: cart.items`, `useCartStore: items, total`. */
function storeValuesIn(file: string, program: babel.Program): StoreValue[] {
  const values: StoreValue[] = [];
  const keysOf = new Map<babel.Node, string[]>();
  walkNodes(program, (node) => {
    if (node.type === 'VariableDeclarator' && node.init) {
      keysOf.set(node.init, keysOfPattern(node.id));
    }
    if (node.type !== 'CallExpression' || node.callee.type !== 'Identifier') return;
    const hook = node.callee.name;
    if (!STORE_HOOK.test(hook)) return;
    const paths = node.arguments.flatMap((given) => {
      if (given.type === 'Identifier') return [given.name];
      return given.type === 'ArrowFunctionExpression' ? pathsIn(given.body) : [];
    });
    const read = paths.length > 0 ? paths : (keysOf.get(node) ?? []);
    values.push({
      name: read.length > 0 ? `${hook}: ${read.join(', ')}` : hook,
      file,
      line: node.loc?.start.line ?? 1,
    });
  });
  return values;
}

/** The member paths an expression reads, without what they are read from: `cart.items`. */
function pathsIn(expression: babel.Node): string[] {
  const paths: string[] = [];
  walkNodes(expression, (node) => {
    const names: string[] = [];
    let head: babel.Node = node;
    while (/^(Optional)?MemberExpression$/.test(head.type)) {
      const { object, property, computed } = head as babel.MemberExpression;
      if (!computed && property.type === 'Identifier') names.unshift(property.name);
      head = object;
    }
    if (names.length === 0 || head.type !== 'Identifier') return undefined;
    paths.push(names.join('.'));
    return false;
  });
  return [...new Set(paths)];
}

/** `route.params`, and `router.query` of Next. */
const isParams = (node: any): boolean =>
  /^(Optional)?MemberExpression$/.test(node.type) &&
  (node.property?.name === 'params' ||
    (node.property?.name === 'query' && /router$/i.test(node.object?.name ?? '')));

function testIDsIn(program: babel.Program): string[] {
  const ids: string[] = [];
  walkNodes(program, (node) => {
    if (node.type !== 'JSXAttribute' || !/^(testID|data-testid)$/.test(String(node.name.name))) {
      return;
    }
    const value =
      node.value?.type === 'JSXExpressionContainer' ? node.value.expression : node.value;
    if (value?.type === 'StringLiteral') ids.push(value.value);
  });
  return ids;
}

/**
 * The operations the files of a screen run, following their own non-component imports (their hooks)
 * to a depth of 3. A file imported whole is read for every GraphQL template in it; one imported only
 * for named values is read for the templates those names hold; a generated hook or document names its
 * operation where it is imported, and its file, which holds every operation of the app, is never read.
 */
function queriesOf(graph: ScreenGraph, scope: Set<string>): string[] {
  const { parsed, resolve, components } = graph;
  const queries = new Set<string>();
  const readWhole = new Set(scope);
  let reach: { file: string; only?: Set<string> }[] = [...scope].map((file) => ({ file }));
  for (let depth = 0; reach.length > 0; depth += 1) {
    const next: typeof reach = [];
    for (const { file, only } of reach) {
      const unit = parsed.get(file);
      if (!unit) continue;
      operationsIn(unit.ast.body, only).forEach((name) => queries.add(name));
      if (only) continue;
      for (const item of unit.imports) {
        if (dataLibraryOf(item.source)) continue;
        const generated = item.names.flatMap((name) => {
          const match = GENERATED_OPERATION.exec(name);
          return match ? [match[1] ?? match[2]] : [];
        });
        generated.forEach((name) => queries.add(name));
        const target = resolve(file, item.source);
        if (!target || generated.length > 0 || components.has(target) || depth >= 3) continue;
        const whole = item.names.some(
          (name) => name === 'default' || name === '*' || HOOK_NAME.test(name)
        );
        if (!whole) next.push({ file: target, only: new Set(item.names) });
        else if (!readWhole.has(target)) {
          readWhole.add(target);
          next.push({ file: target });
        }
      }
    }
    reach = next;
  }
  return [...queries];
}

/** The operation names in the `gql`/`graphql` templates of a file, or of only the named values in it. */
function operationsIn(body: unknown, only?: Set<string>): string[] {
  const names: string[] = [];
  const readTemplates = (node: unknown) =>
    walkNodes(node, (inner: any) => {
      const argument = inner.type === 'CallExpression' ? inner.arguments[0] : undefined;
      const template =
        inner.type === 'TaggedTemplateExpression' && GRAPHQL_TAGS.has(inner.tag?.name)
          ? inner.quasi
          : GRAPHQL_TAGS.has(inner.callee?.name) && argument?.type === 'TemplateLiteral'
            ? argument
            : undefined;
      const text = template
        ? template.quasis.map((quasi: any) => quasi.value.cooked ?? quasi.value.raw).join(' ')
        : GRAPHQL_TAGS.has(inner.callee?.name) && argument?.type === 'StringLiteral'
          ? argument.value
          : '';
      for (const match of text.matchAll(OPERATION)) names.push(match[1]);
    });
  if (!only) readTemplates(body);
  else {
    walkNodes(body, (node: any) => {
      if (node.type === 'VariableDeclarator' && only.has(node.id?.name)) readTemplates(node.init);
    });
  }
  return names;
}

function dataLibraryOf(source: string): boolean {
  return DATA_LIBRARIES.some((library) =>
    library.endsWith('/')
      ? source.startsWith(library)
      : source === library || source.startsWith(`${library}/`)
  );
}

/** The facts as the lines a person or an agent reads. `isAll`: nothing is left out. */
export function factsLines(facts: ScreenFacts, isAll: boolean): string[] {
  const hidden = (count: number) =>
    `and ${count} more: npx sherlo suggest --facts ${facts.routeFile ?? facts.file} --all`;
  const row = (label: string, text: string) => `${label.padEnd(12)}${text}`;
  const names = (label: string, items: string[], none: string) => {
    const shown = isAll ? items : items.slice(0, NAMES_OF_A_LINE);
    const rest = items.length - shown.length;
    return row(label, (shown.join(', ') || none) + (rest > 0 ? `, ${hidden(rest)}` : ''));
  };
  const list = <Item extends { file: string; line: number }>(
    label: string,
    note: string,
    items: Item[],
    textOf: (item: Item) => string
  ) => {
    if (items.length === 0) return [row(label, 'none found')];
    const shown = isAll ? items : items.slice(0, LINES_OF_A_KIND);
    const rest = items.length - shown.length;
    return [
      row(label, `${items.length}${note}`),
      ...shown.map((item) => `  ${short(textOf(item), isAll)}  ${item.file}:${item.line}`),
      ...(rest > 0 ? [`  ${hidden(rest)}`] : []),
    ];
  };

  const { scenes, scenesOfNoScreen = [], opens, controls } = facts;
  const inNoScene = opens.filter(({ isInNoScene }) => isInNoScene).length;
  const noHandler = controls.filter(({ hasNoHandler }) => hasNoHandler).length;
  return [
    `${facts.name}  ${facts.routeFile ?? facts.file}${
      facts.routeFile ? ` renders only ${facts.file} (the real screen)` : ''
    }`,
    ...(scenes ? [names('scenes', scenes, 'none found')] : []),
    ...(scenesOfNoScreen.length > 0
      ? [`  ${scenesOfNoScreen.length} of the project's scenes could not be tied to any screen`]
      : []),
    ...(facts.storyFiles.length > 0 ? [names('stories', facts.storyFiles, '')] : []),
    names('draws', facts.draws, 'no other component of the app'),
    names('data', facts.data, 'none found'),
    ...(facts.queries.length > 0 ? [names('queries', facts.queries, '')] : []),
    names('link param', facts.linkParams, 'none'),
    ...list(
      'opens',
      ` that may open${inNoScene > 0 ? `, ${inNoScene} in no scene by name, check them` : ''}`,
      opens,
      ({ name, title, when, byName, isInNoScene }) =>
        `${name}${title ? ` "${title}"` : ''}${when ? ` when ${when}` : ''}` +
        `${byName ? ' (by name)' : ''}${isInNoScene ? ', in no scene' : ''}`
    ),
    ...(opens.length > 0 && scenes && scenes.length > 0 && !facts.hasPlay
      ? ['  none of its scenes has `play`, so none of them presses anything open']
      : []),
    ...list('switches', '', facts.switches, ({ name, default: start, others, hasUnwritten }) => {
      const unwritten = hasUnwritten ? ['set to a value not written here'] : [];
      return `${name}: ${[start, ...others, ...unwritten].join(' | ')}`;
    }),
    ...list('store', ', by name, check them', facts.store, ({ name }) => name),
    ...list('values', ' compared to choose what is drawn', facts.values, (field) => {
      const { name, values, neverGiven = [] } = field;
      const missing =
        neverGiven.length > 0 ? `; never given by field name: ${neverGiven.join(', ')}` : '';
      return `${name}: ${values.join(' | ')}${missing}`;
    }),
    ...list('states', '', facts.states, ({ when }) => when),
    ...list(
      'controls',
      noHandler > 0 ? `, ${noHandler} with no handler found` : '',
      controls,
      ({ name, label, handlers, hasNoHandler }) =>
        `${name}${label ? ` "${label}"` : ''}: ${hasNoHandler ? 'no handler found' : handlers.join(', ')}`
    ),
    names('test ids', facts.testIDs, 'none (the ready view must be found by text)'),
  ];
}

const short = (text: string, isAll: boolean): string =>
  isAll || text.length <= 110 ? text : `${text.slice(0, 107)}...`;

export const factsFileOf = (root: string, given: string): string =>
  toPosixPath(path.relative(root, path.resolve(root, given)));
