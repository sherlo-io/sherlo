/** The files of `.sherlo/scenes` parsed, and what a name in one of them stands for. */
import { parse } from '@babel/parser';
import type * as babel from '@babel/types';
import { bareExpression } from '../../../../scenes/src/differences';
import { walkNodes } from '../../helpers';
import { makeResolver, nameOf } from '../componentGaps';
import type { SourceFile } from '../sourceFile';
import { placeOf } from './places';

type Import = {
  source: string;
  /** The name it has where it comes from; `*` for a namespace. */
  name: string;
  /** The file of `.sherlo/scenes` it comes from. */
  file?: string;
};

type Source = {
  source: string;
  file?: string;
  isNamespace: boolean;
  /** Only types are taken, so nothing of the file runs. */
  isTypeOnly: boolean;
  names: string[];
  line: number;
};

export type Module = SourceFile & {
  program: babel.Program;
  comments: babel.Comment[];
  imports: Map<string, Import>;
  /** Every `import ... from`, `export ... from` and `import()` of the file. */
  sources: Source[];
  /** The top-level constants and functions, by name. */
  declared: Map<string, babel.Node>;
  /** The values the file exports: the name outside, and the name in the file. */
  exported: Map<string, string>;
  defaultExport?: babel.Node;
};

export type Modules = Map<string, Module>;

/** What the parameters and constants of a function hold; undefined when that is not written. */
type Values = Map<string, Found | undefined>;

/** An expression, and where its names are looked up: the function around it, then its file. */
export type Found = { node: babel.Node; module: Module; values?: Values };

type WrittenFunction =
  | babel.ArrowFunctionExpression
  | babel.FunctionExpression
  | babel.FunctionDeclaration
  | babel.ObjectMethod;

/** A name that leads to itself would be followed for ever. */
const LONGEST_WAY = 10;

export const lineOf = (node: babel.Node): number => node.loc?.start.line ?? 1;

export const bare = (node: babel.Node): babel.Node => bareExpression(node) as babel.Node;

/**
 * Whether an import leads where the check cannot follow it: a package, or an alias of a config it
 * does not read. What comes from there is never a reason to refuse a file.
 */
export const isOutOfSight = ({ source, file }: Pick<Import, 'source' | 'file'>): boolean =>
  file === undefined && !source.startsWith('.') && !source.startsWith('@sherlo/');

/**
 * Whether an expression, followed as far as it goes, ends at an import that is out of sight, also
 * one that another file of `.sherlo/scenes` passes on.
 */
export function leadsOutOfSight(start: Found, modules: Modules): boolean {
  let found = follow(start, modules);
  for (let left = LONGEST_WAY; left > 0; left -= 1) {
    const { node } = found;
    if (node.type === 'Identifier') {
      const end = behindName(node.name, found, modules);
      return end !== undefined && 'source' in end && isOutOfSight(end);
    }
    const inner =
      node.type === 'CallExpression'
        ? node.callee
        : node.type === 'MemberExpression'
          ? node.object
          : node.type === 'SpreadElement'
            ? node.argument
            : undefined;
    if (!inner) return false;
    found = follow({ ...found, node: inner }, modules);
  }
  return false;
}

/**
 * The files an import may lead to: its own, or, when that is out of sight, each one that has what
 * it takes. A whole file is told by its name, and a scenes file is nobody's default import.
 */
export function filesBehind(source: Source, modules: Modules): string[] {
  if (source.file !== undefined) return [source.file];
  if (!isOutOfSight(source)) return [];
  const fileName = fileNameOf(source.source);
  return [...modules.values()]
    .filter(({ path, exported, defaultExport }) =>
      source.names.some((name) => {
        if (name === '*') return fileNameOf(path) === fileName;
        if (name === 'default') {
          return defaultExport !== undefined && placeOf(path).kind !== 'scenes';
        }
        return exported.has(name);
      })
    )
    .map(({ path }) => path);
}

/** The last part of a path, with no code extension: `message.mocks`. */
const fileNameOf = (path: string): string =>
  path.slice(path.lastIndexOf('/') + 1).replace(/\.[cm]?[jt]sx?$/, '');

export const isFunction = (node: babel.Node): node is WrittenFunction =>
  node.type === 'ArrowFunctionExpression' ||
  node.type === 'FunctionExpression' ||
  node.type === 'FunctionDeclaration' ||
  node.type === 'ObjectMethod';

/** The parsed files by path, and the ones that cannot be read as code. */
export function readModules(files: SourceFile[], tsconfig?: string) {
  const resolve = makeResolver(new Set(files.map((file) => file.path)), tsconfig);
  const modules: Modules = new Map();
  const unreadable: string[] = [];
  for (const file of files) {
    const parsed = parsedFile(file);
    if (!parsed) {
      unreadable.push(file.path);
      continue;
    }
    modules.set(
      file.path,
      moduleOf(
        file,
        parsed,
        // An ES module may write the built name, `./app.mocks.js`, of a TypeScript file.
        (source) =>
          resolve(file.path, source) ?? resolve(file.path, source.replace(/\.js(?=x?$)/, '.ts'))
      )
    );
  }
  return { modules, unreadable };
}

/** With JSX on, `<Message>{}` and `<T>(a: T) => a` of a plain TypeScript file do not parse. */
function parsedFile({ path, text }: SourceFile): babel.File | undefined {
  try {
    return parse(text, {
      sourceType: 'unambiguous',
      plugins: /\.(tsx|jsx|js)$/.test(path) ? ['typescript', 'jsx'] : ['typescript'],
    });
  } catch {
    return undefined;
  }
}

function moduleOf(
  file: SourceFile,
  { program, comments }: babel.File,
  resolve: (source: string) => string | undefined
): Module {
  const module: Module = {
    ...file,
    program,
    comments: comments ?? [],
    imports: new Map(),
    sources: [],
    declared: new Map(),
    exported: new Map(),
  };
  const addSource = (
    from: babel.Node,
    source: string,
    names: string[],
    { isNamespace = false, isTypeOnly = false } = {}
  ) =>
    module.sources.push({
      source,
      file: resolve(source),
      isNamespace,
      isTypeOnly,
      names,
      line: lineOf(from),
    });
  const declare = (statement: babel.Node, isExported: boolean) => {
    const declared: Values = new Map();
    if (statement.type === 'VariableDeclaration') {
      for (const { id, init } of statement.declarations) {
        if (init) bind(id, { node: init, module }, declared);
      }
    } else if (statement.type === 'FunctionDeclaration' && statement.id) {
      declared.set(statement.id.name, { node: statement, module });
    }
    for (const [name, found] of declared) {
      if (!found) continue;
      module.declared.set(name, found.node);
      if (isExported) module.exported.set(name, name);
    }
  };

  for (const statement of program.body) {
    if (statement.type === 'ImportDeclaration') {
      const source = statement.source.value;
      const names = statement.specifiers.map((specifier) =>
        specifier.type === 'ImportSpecifier'
          ? nameOf(specifier.imported)
          : specifier.type === 'ImportDefaultSpecifier'
            ? 'default'
            : '*'
      );
      const isTypeOnly =
        statement.importKind === 'type' ||
        (names.length > 0 &&
          statement.specifiers.every(
            (specifier) => specifier.type === 'ImportSpecifier' && specifier.importKind === 'type'
          ));
      statement.specifiers.forEach(({ local }, at) =>
        module.imports.set(local.name, { source, name: names[at], file: resolve(source) })
      );
      addSource(statement, source, names, { isNamespace: names.includes('*'), isTypeOnly });
    } else if (statement.type === 'ExportNamedDeclaration') {
      if (statement.declaration) declare(statement.declaration, true);
      const source = statement.source?.value;
      const names: string[] = [];
      for (const specifier of statement.specifiers) {
        if (specifier.type !== 'ExportSpecifier') continue;
        const { local } = specifier;
        names.push(local.name);
        if (source !== undefined) {
          module.imports.set(local.name, { source, name: local.name, file: resolve(source) });
        }
        const outside = nameOf(specifier.exported);
        if (outside === 'default') module.defaultExport = local;
        else module.exported.set(outside, local.name);
      }
      if (source !== undefined) {
        addSource(statement, source, names, { isTypeOnly: statement.exportKind === 'type' });
      }
    } else if (statement.type === 'ExportAllDeclaration') {
      addSource(statement, statement.source.value, ['*'], {
        isNamespace: true,
        isTypeOnly: statement.exportKind === 'type',
      });
    } else if (statement.type === 'ExportDefaultDeclaration') {
      module.defaultExport = statement.declaration;
    } else {
      declare(statement, false);
    }
  }
  walkNodes(program, (node) => {
    if (node.type !== 'CallExpression' || node.callee.type !== 'Import') return;
    const [source] = node.arguments;
    if (source?.type === 'StringLiteral') addSource(node, source.value, ['*']);
  });
  return module;
}

/* ========================================================================== */
/* What a name stands for                                                     */
/* ========================================================================== */

/** What a name stands for, in the function around it, in this file or where it is imported from. */
function named(name: string, where: Omit<Found, 'node'>, modules: Modules): Found | undefined {
  const end = behindName(name, where, modules);
  return end && 'node' in end ? end : undefined;
}

/** What a name stands for, or the import it ends at when that leads to no file here. */
function behindName(
  name: string,
  { module, values }: Omit<Found, 'node'>,
  modules: Modules,
  left = LONGEST_WAY
): Found | Import | undefined {
  if (values?.has(name)) return values.get(name);
  const declared = module.declared.get(name);
  if (declared) return { node: declared, module };
  const imported = module.imports.get(name);
  if (!imported || imported.file === undefined) return imported;
  const from = modules.get(imported.file);
  if (!from || left === 0) return undefined;
  if (imported.name === 'default') {
    return from.defaultExport && { node: from.defaultExport, module: from };
  }
  const local = from.exported.get(imported.name);
  return local === undefined ? undefined : behindName(local, { module: from }, modules, left - 1);
}

/** Where an expression leads in one step: a name, a member or a call of something written here. */
export function step(found: Found, modules: Modules, left = LONGEST_WAY): Found | undefined {
  const { node } = found;
  if (node.type === 'Identifier') return named(node.name, found, modules);
  if (node.type === 'MemberExpression') {
    if (node.computed || node.property.type !== 'Identifier') return undefined;
    const object = follow({ ...found, node: node.object }, modules, left - 1);
    const member = propertyOf(object.node, node.property.name);
    return member && { ...object, node: member };
  }
  if (node.type !== 'CallExpression') return undefined;
  const called = calledFunction(found, modules, left);
  const answer = called && returnedBy(called.node);
  return called && answer && { ...called, node: answer };
}

/**
 * The expression behind constants, imports and calls of functions written in `.sherlo/scenes`. It
 * stops at the first thing it cannot follow.
 */
export function follow(start: Found, modules: Modules, left = LONGEST_WAY): Found {
  let found = { ...start, node: bare(start.node) };
  for (let rest = left; rest > 0; rest -= 1) {
    const next = step(found, modules, rest);
    if (!next) break;
    found = { ...next, node: bare(next.node) };
  }
  return found;
}

/** The function a call runs, when it is written in `.sherlo/scenes`, holding what the call gives. */
export function calledFunction(
  found: Found,
  modules: Modules,
  left = LONGEST_WAY
): (Found & { node: WrittenFunction }) | undefined {
  if (found.node.type !== 'CallExpression') return undefined;
  const { node, ...where } = follow({ ...found, node: found.node.callee }, modules, left - 1);
  if (!isFunction(node)) return undefined;
  const given = found.node.arguments.map((argument) => ({ ...found, node: argument }));
  return { ...where, node, values: valuesIn({ ...where, node }, given) };
}

/** What the parameters and the constants of a function hold when it is called with `given`. */
export function valuesIn(
  { node, module, values: around }: Found & { node: WrittenFunction },
  given: Found[] = []
): Values {
  const values: Values = new Map(around);
  node.params.forEach((param, at) => bind(param, given[at], values, { module, values }));
  if (node.body.type !== 'BlockStatement') return values;
  for (const statement of node.body.body) {
    if (statement.type !== 'VariableDeclaration') continue;
    for (const { id, init } of statement.declarations) {
      bind(id, init ? { node: init, module, values } : undefined, values);
    }
  }
  return values;
}

/** Writes down what each name of a parameter or a constant holds. */
function bind(
  target: babel.Node,
  value: Found | undefined,
  values: Values,
  defaults?: Omit<Found, 'node'>
): void {
  if (target.type === 'Identifier') values.set(target.name, value);
  else if (target.type === 'AssignmentPattern') {
    bind(target.left, value ?? (defaults && { ...defaults, node: target.right }), values, defaults);
  } else if (target.type === 'RestElement') bind(target.argument, undefined, values);
  else if (target.type === 'ObjectPattern') {
    for (const property of target.properties) {
      if (property.type === 'RestElement') {
        bind(property, undefined, values);
        continue;
      }
      const key = property.key;
      const object = value && bare(value.node);
      const written =
        property.computed || key.type !== 'Identifier' || !object
          ? undefined
          : object.type === 'ObjectExpression'
            ? propertyOf(object, key.name)
            : ({ type: 'MemberExpression', object, property: key, computed: false } as babel.Node);
      bind(property.value, written && value && { ...value, node: written }, values, defaults);
    }
  }
}

export function returnedBy(node: babel.Node): babel.Node | undefined {
  if (!isFunction(node)) return undefined;
  if (node.body.type !== 'BlockStatement') return node.body;
  const last = node.body.body[node.body.body.length - 1];
  return last?.type === 'ReturnStatement' ? (last.argument ?? undefined) : undefined;
}

/** Walks the code below `start`, each part with the values of the functions around it. */
export function walkFound(start: Found, visit: (found: Found) => void | false): void {
  walkNodes(start.node, (node) => {
    const found = { ...start, node };
    if (visit(found) === false) return false;
    if (!isFunction(node)) return undefined;
    const values = valuesIn({ ...start, node });
    for (const part of [...node.params, node.body]) {
      walkFound({ ...start, node: part, values }, visit);
    }
    return false;
  });
}

/* ========================================================================== */
/* Objects and Sherlo's own functions                                         */
/* ========================================================================== */

/** The name of an object's property, or undefined when it is computed or a spread. */
export function keyOf(property: babel.ObjectExpression['properties'][number]): string | undefined {
  if (property.type === 'SpreadElement' || property.computed) return undefined;
  const { key } = property;
  return key.type === 'Identifier'
    ? key.name
    : key.type === 'StringLiteral'
      ? key.value
      : undefined;
}

export function propertyOf(object: babel.Node, name: string): babel.Node | undefined {
  if (object.type !== 'ObjectExpression') return undefined;
  const property = object.properties.find((each) => keyOf(each) === name);
  return property?.type === 'ObjectProperty' ? property.value : property;
}

/**
 * The name of Sherlo's own function that `node` is, with what is read from it: `mockRequest` and
 * `mockRequest.socket`. Undefined for everything else.
 */
export function sherloName(node: babel.Node, module: Module): string | undefined {
  const members: string[] = [];
  let head = bare(node);
  while (head.type === 'MemberExpression' && head.property.type === 'Identifier') {
    members.unshift(head.property.name);
    head = bare(head.object);
  }
  const imported = head.type === 'Identifier' ? module.imports.get(head.name) : undefined;
  if (!imported?.source.startsWith('@sherlo/')) return undefined;
  return [...(imported.name === '*' ? [] : [imported.name]), ...members].join('.');
}

const MOCKS = [
  'mock',
  'mockRequest',
  'browserStorage',
  'startState',
  'startServer',
  'signedOut',
  'freshInstall',
  'mockClock',
  'mockRandom',
];

/** Sherlo's functions that make the mocks an expression holds, through every name it uses. */
export function mocksIn(start: Found, modules: Modules, seen = new Set<babel.Node>()): Set<string> {
  const mocks = new Set<string>();
  const addFrom = (found: Found) => {
    if (seen.has(found.node)) return;
    seen.add(found.node);
    for (const mock of mocksIn(found, modules, seen)) mocks.add(mock);
  };
  walkFound(start, (found) => {
    const { node, module } = found;
    // A key, a member's name and a type are written like a name, and stand for nothing.
    if (node.type === 'ObjectProperty' && !node.computed) {
      addFrom({ ...found, node: node.value });
      return false;
    }
    if (bare(node) !== node) {
      addFrom({ ...found, node: bare(node) });
      return false;
    }
    if (node.type.startsWith('TS')) return false;
    if (node.type !== 'Identifier' && node.type !== 'MemberExpression') return undefined;
    const mock = sherloName(node, module)?.split('.')[0];
    if (mock !== undefined && MOCKS.includes(mock)) mocks.add(mock);
    const next = step(found, modules);
    if (next) addFrom(next);
    else if (node.type === 'MemberExpression') addFrom({ ...found, node: node.object });
    return false;
  });
  return mocks;
}
