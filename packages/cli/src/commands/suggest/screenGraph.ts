/** The graph of an app's component files: what draws what, what opens what, and the values compared. */
import path from 'path';
import {
  NOT_APP_CODE,
  makeExports,
  makeResolver,
  parseFile,
  type ParsedFile,
  type SourceFile,
  isStoryFile,
} from '../../seams';
import { isOfPackage } from './appFiles';
import { comparisonsOf, drawingConditions } from './conditions';
import { type Looks, looksOf, type Opening } from './looks';
import { isNextFrame, lazyImports, routesOf } from './routes';
import { makeValueSets } from './valueSets';
import { isScenesFile } from './writtenScenes';

/** The values one file compares a field to, in the conditions that decide what is drawn. */
export type ComparedField = {
  name: string;
  file: string;
  line: number;
  /** `text`: as the code writes it; `is`: what it is when it runs, if that is known. */
  values: { text: string; is?: string }[];
};

const LAYOUT_FILE = /(^|\/)_layout\.[jt]sx?$/;
/** A name GraphQL codegen gives an operation's hook or document: `useFeedQuery`, `FeedDocument`. */
export const GENERATED_OPERATION =
  /^(?:use([A-Z]\w*?)(?:LazyQuery|SuspenseQuery|Query|Mutation|Subscription)|([A-Z]\w*?)(?:Document|Query))$/;
const NOT_PLANNED = /(^|\/)(__mocks__|__tests__|__snapshots__)\//;

type Facts = {
  /** Local names used as a JSX tag (`<X>`, `<X.Y>`). */
  tags: Set<string>;
  /** Local names used as a value anywhere else (`component={X}`, `{ screen: X }`). */
  values: Set<string>;
  /** The conditions with a drawn branch. */
  states: number;
  children: number;
};

const SKIPPED_KEYS = new Set([
  'loc',
  'extra',
  'leadingComments',
  'trailingComments',
  'typeAnnotation',
  'typeParameters',
  'returnType',
  'typeArguments',
]);

/** Walks a Babel tree once and reads what a plan needs: tags, values, drawing conditions, children. */
function readFacts(program: ParsedFile['ast']): Facts {
  const facts: Facts = {
    tags: new Set(),
    values: new Set(),
    states: drawingConditions(program).length,
    children: 0,
  };

  function tagRoot(name: any): string | undefined {
    if (name.type === 'JSXIdentifier') return name.name;
    if (name.type === 'JSXMemberExpression') return tagRoot(name.object);
    return undefined;
  }

  function visit(node: any, parent?: any, key?: string): void {
    if (Array.isArray(node)) {
      for (const child of node) visit(child, parent, key);
      return;
    }
    if (typeof node !== 'object' || node === null || typeof node.type !== 'string') return;

    switch (node.type) {
      case 'ImportDeclaration':
        return;
      case 'JSXOpeningElement': {
        const root = tagRoot(node.name);
        if (root) facts.tags.add(root);
        break;
      }
      case 'Identifier': {
        const isMemberName =
          parent?.type === 'MemberExpression' && key === 'property' && !parent.computed;
        const isKey = parent?.type === 'ObjectProperty' && key === 'key' && !parent.computed;
        if (!isMemberName && !isKey) facts.values.add(node.name);
        break;
      }
      case 'JSXExpressionContainer': {
        const expression = node.expression;
        const name =
          expression.type === 'Identifier'
            ? expression.name
            : expression.type === 'MemberExpression' && !expression.computed
              ? expression.property.name
              : undefined;
        if (name === 'children') facts.children += 1;
        break;
      }
    }
    for (const [property, child] of Object.entries(node)) {
      if (!SKIPPED_KEYS.has(property)) visit(child, node, property);
    }
  }

  visit(program);
  return facts;
}

/**
 * The app's files, what they import from the workspace's packages, and the packages' stories. The
 * rest of a package may be thousands of files, built ones among them, that say nothing of the app.
 */
function parseReached(files: SourceFile[], tsconfig?: string): Map<string, ParsedFile> {
  const byPath = new Map(files.map((file) => [file.path, file]));
  const resolve = makeResolver(new Set(byPath.keys()), tsconfig);
  const parsed = new Map<string, ParsedFile>();
  const queue = [...byPath.keys()].filter((file) => !isOfPackage(file));
  const seen = new Set(queue);
  for (const file of queue) {
    const result = parseFile(byPath.get(file)!);
    if (!result) continue;
    parsed.set(file, result);
    const sources = [...result.imports, ...result.reExports].map(({ source }) => source);
    for (const source of [...sources, ...lazyImports(result.ast).values()]) {
      const target = resolve(file, source);
      if (!target || seen.has(target)) continue;
      seen.add(target);
      queue.push(target);
    }
  }
  for (const [file, source] of byPath) {
    const story = !seen.has(file) && isStoryFile(file) ? parseFile(source) : undefined;
    if (story) parsed.set(file, story);
  }
  return parsed;
}

export type ScreenGraph = ReturnType<typeof screenGraph>;

/**
 * The graph of the app's component files that the ranking and the facts both read. `web`: the
 * dependencies of a web project, which has other routes than a phone app.
 */
export function screenGraph(params: { files: SourceFile[]; tsconfig?: string; web?: string[] }) {
  const parsed = parseReached(params.files, params.tsconfig);
  const resolve = makeResolver(new Set(parsed.keys()), params.tsconfig);
  const { exported } = makeExports(parsed, resolve);
  const facts = new Map([...parsed].map(([file, value]) => [file, readFacts(value.ast)]));

  const texts = new Map(params.files.map(({ path: file, text }) => [file, text]));
  const { sets, valueOf, textsOfType } = makeValueSets(parsed, resolve);
  const looks = new Map<string, Looks>();
  /** What can change how the file looks, read once. */
  const looksIn = (file: string): Looks => {
    const known = looks.get(file);
    if (known) return known;
    const read = looksOf(parsed.get(file)!, texts.get(file)!, (type) => textsOfType(file, type));
    looks.set(file, read);
    return read;
  };
  const compared = new Map<string, ComparedField[]>();
  /** What the files compare; a value a file switches by itself is among its switches. */
  const valuesIn = (files: string[]): ComparedField[] =>
    files.flatMap((file) => {
      const known = compared.get(file);
      if (known) return known;
      const fields = new Map<string, ComparedField>();
      const { switches } = looksIn(file);
      for (const { field: name, value, line } of comparisonsOf(parsed.get(file)!.ast).drawn) {
        if (switches.some((each) => each.name === name)) continue;
        const field = fields.get(name) ?? { name, file, line, values: [] };
        const text =
          value.type === 'StringLiteral'
            ? value.value
            : texts.get(file)!.slice(value.start!, value.end!);
        if (!field.values.some((each) => each.text === text)) {
          field.values.push({ text, is: valueOf(file, value) });
        }
        fields.set(name, field);
      }
      compared.set(file, [...fields.values()]);
      return [...fields.values()];
    });

  const isApp = (file: string) =>
    !isStoryFile(file) && !isScenesFile(file) && !NOT_APP_CODE.test(file);

  /** The component files: those that export something returning JSX, and are not tests. */
  const components = new Set<string>();
  for (const [file, value] of parsed) {
    if (!isApp(file) || NOT_PLANNED.test(file) || LAYOUT_FILE.test(file)) continue;
    if (params.web?.includes('next') && isNextFrame(file)) continue;
    const base = path.basename(file).replace(/\..*$/, '');
    for (const [name, own] of value.own) {
      const isHook = /^use[A-Z]/.test(own.label) || /^use[A-Z]/.test(base);
      if (own.isComponent && !isHook && (/^[A-Z]/.test(own.label) || name === 'default')) {
        components.add(file);
      }
    }
  }

  /** The component file a local name stands for; `from` is what a dynamic import loads it from. */
  const componentOf = (file: string, name: string, from?: string): string | undefined => {
    const taken = from
      ? ['default', name].map((inner) => ({ source: from, inner }))
      : parsed.get(file)!.imports.flatMap(({ source, names, locals }) => {
          const at = locals.indexOf(name);
          return at < 0 ? [] : [{ source, inner: names[at] }];
        });
    for (const { source, inner } of taken) {
      const target = resolve(file, source);
      const found = target ? exported(target, inner, new Set()) : [];
      const component = found.find((each) => components.has(each.file));
      if (component) return component.file;
    }
    return undefined;
  };
  const routes = routesOf(parsed, componentOf, params.web);

  // Edges between component files, from the imports and how each local name is used.
  const rendersOf = new Map<string, Set<string>>(); // file -> component files it draws as a tag
  const passesOf = new Map<string, Set<string>>(); // file -> component files it uses as a value
  const importers = new Map<string, Set<string>>(); // component file -> every file importing it
  const storiesOf = new Map<string, Set<string>>(); // component file -> the story files importing it
  const lazyRouted = new Set<string>(); // component files a route map requires lazily
  const add = (map: Map<string, Set<string>>, key: string, value: string) =>
    map.set(key, (map.get(key) ?? new Set()).add(value));

  for (const [file, value] of parsed) {
    const own = facts.get(file)!;
    for (const { source, names, locals, lazy } of value.imports) {
      const target = resolve(file, source);
      if (!target) continue;
      names.forEach((name, index) => {
        for (const found of exported(target, name, new Set())) {
          if (!components.has(found.file) || found.file === file) continue;
          add(importers, found.file, file);
          if (isStoryFile(file)) add(storiesOf, found.file, file);
          else if (lazy) {
            add(passesOf, file, found.file);
            lazyRouted.add(found.file);
          } else if (own.tags.has(locals[index])) add(rendersOf, file, found.file);
          else if (own.values.has(locals[index])) add(passesOf, file, found.file);
        }
      });
    }
    for (const [local, source] of lazyImports(value.ast)) {
      const target = own.tags.has(local) ? componentOf(file, local, source) : undefined;
      if (!target || target === file) continue;
      add(importers, target, file);
      add(rendersOf, file, target);
    }
  }

  const rendered = new Set<string>();
  const passed = new Set<string>();
  for (const [from, targets] of rendersOf) if (isApp(from)) targets.forEach((t) => rendered.add(t));
  for (const [from, targets] of passesOf) if (isApp(from)) targets.forEach((t) => passed.add(t));

  const wrappers = new Set(
    [...components].filter((file) => {
      const own = facts.get(file)!;
      return own.children > 0 && own.states === 0;
    })
  );

  const entries = new Set(
    [...components].filter((file) => {
      if (wrappers.has(file) || isOfPackage(file)) return false;
      // A route is a screen also when the code writes it as a tag: `element={<Home />}`.
      if (params.web && routes.has(file)) return true;
      if (rendered.has(file)) return false;
      if (passed.has(file)) return true;
      return !importers.has(file) && parsed.get(file)!.own.has('default');
    })
  );

  // Everything an entry draws through JSX tags, stopping at the next entry.
  const ownersOf = new Map<string, Set<string>>(); // file -> entries reaching it
  const closure = new Map<string, Set<string>>();
  for (const entry of entries) {
    const seen = new Set<string>();
    const queue = [entry];
    while (queue.length > 0) {
      const next = queue.pop()!;
      for (const child of rendersOf.get(next) ?? []) {
        if (seen.has(child) || entries.has(child) || child === entry) continue;
        seen.add(child);
        queue.push(child);
      }
    }
    closure.set(entry, seen);
    for (const file of seen) add(ownersOf, file, entry);
  }

  /** The real screen behind a thin file: it follows files that draw one app component and no condition. */
  const realScreenOf = (file: string): string => {
    const seen = new Set([file]);
    let current = file;
    for (;;) {
      const next = [...(rendersOf.get(current) ?? [])].filter((target) => !wrappers.has(target));
      const isThin = facts.get(current)!.states === 0 && looksIn(current).opens.length === 0;
      if (next.length !== 1 || !isThin || seen.has(next[0])) return current;
      current = next[0];
      seen.add(current);
    }
  };

  const parts = new Map<string, string[]>();
  /** The files a screen or a part is made of, nearest first: what it draws, then their hooks. */
  const partsOf = (file: string): string[] => {
    const known = parts.get(file);
    if (known) return known;
    // A Set also walks what is added to it on the way; the next screen is not a part of this one.
    const found = new Set([file]);
    for (const part of found) {
      for (const child of rendersOf.get(part) ?? []) if (!entries.has(child)) found.add(child);
    }
    for (const part of found) {
      for (const { source, names } of parsed.get(part)!.imports) {
        const target = resolve(part, source);
        if (!target) continue;
        for (const name of names) {
          const called = name === 'default' ? path.basename(target) : name;
          // The file of a generated hook holds the types and operations of the whole app.
          if (!/^use[A-Z]/.test(called) || GENERATED_OPERATION.test(called)) continue;
          for (const hook of exported(target, name, new Set())) {
            if (!components.has(hook.file)) found.add(hook.file);
          }
        }
      }
    }
    parts.set(file, [...found]);
    return [...found];
  };

  /** The components of the app a tag of the file draws, each by its file and its name there. */
  const componentsNamed = (file: string, tag: string): string[] => {
    const local = tag.replace(/\..*$/, '');
    const unit = parsed.get(file)!;
    const from = unit.imports.find(({ locals }) => locals.includes(local));
    const source = from?.source ?? lazyImports(unit.ast).get(local);
    if (!source) return [`${file} ${local}`];
    const target = resolve(file, source);
    const names = from ? [from.names[from.locals.indexOf(local)]] : ['default', local];
    return names
      .flatMap((name) => (target ? exported(target, name, new Set()) : []))
      .flatMap((found) => [
        `${found.file} ${found.name}`,
        `${found.file} ${parsed.get(found.file)!.own.get(found.name)?.label}`,
      ]);
  };

  /** What opens in a screen or a part; what a part passes on is told by the one giving it. */
  const opensIn = (file: string): Opening[] => {
    const screen = realScreenOf(file);
    const opens = partsOf(file).flatMap((part) => looksIn(part).opens);
    // A modal and the base modal it draws itself in open as one.
    const drawn = new Set(opens.flatMap(({ file: from, name }) => componentsNamed(from, name)));
    return opens.filter((opening) => {
      const component = looksIn(opening.file).bases.get(opening);
      if (component && drawn.has(`${opening.file} ${component}`)) return false;
      return !opening.isPassedOn || opening.file === screen;
    });
  };

  const labelOf = (file: string): string => {
    const own = [...parsed.get(file)!.own].filter(([, value]) => value.isComponent);
    const base = path.basename(file).replace(/\..*$/, '');
    const nameFile = base === 'index' ? path.basename(path.dirname(file)) : base;
    const pick =
      own.find(([, value]) => value.label === nameFile) ??
      own.find(([name, value]) => name === 'default' && /^[A-Z]/.test(value.label)) ??
      own.find(([, value]) => /^[A-Z]/.test(value.label));
    return pick ? pick[1].label : nameFile;
  };

  return {
    parsed,
    resolve,
    exported,
    sets,
    valueOf,
    facts,
    components,
    wrappers,
    entries,
    passed,
    lazyRouted,
    ownersOf,
    closure,
    looksIn,
    opensIn,
    partsOf,
    valuesIn,
    rendersOf,
    passesOf,
    storiesOf,
    routes,
    componentOf,
    labelOf,
    realScreenOf,
  };
}
