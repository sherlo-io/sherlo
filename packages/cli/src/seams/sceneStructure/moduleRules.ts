/** The rules every file of `.sherlo/scenes` but a test keeps. */
import type * as babel from '@babel/types';
import { walkNodes } from '../../helpers';
import {
  bare,
  type Found,
  isFunction,
  lineOf,
  mocksIn,
  type Module,
  type Modules,
  sherloName,
  step,
  walkFound,
} from './modules';
import { IMPORT_ORDER, type Place, placeOf } from './places';
import type { Report } from './types';

const BRANCHES_AND_LOOPS: Partial<Record<babel.Node['type'], string>> = {
  IfStatement: 'an if',
  SwitchStatement: 'a switch',
  ForStatement: 'a loop',
  ForInStatement: 'a loop',
  ForOfStatement: 'a loop',
  WhileStatement: 'a loop',
  DoWhileStatement: 'a loop',
};

const ONE_FOR_EACH_CASE =
  'Make one function for each case, as withMessages() and messagesFailed(), and use map for a list.';

export function checkImports(module: Module, { kind, folder }: Place, report: Report): void {
  for (const { source, file, isNamespace, isTypeOnly, line } of module.sources) {
    // A type is gone before the file runs.
    if (isTypeOnly) continue;
    const target = file === undefined || kind === 'other' ? undefined : placeOf(file);
    if (target?.kind === 'test') {
      report(line, `${source} is a test.`, 'Move what you need to data/<thing>.mocks.ts.');
    } else if (target?.kind === 'scenes') {
      report(
        line,
        `${source} is a scenes file, and nothing imports one.`,
        'Move what you need to data/<thing>.mocks.ts, or to app.steps.ts when it is taps.'
      );
    } else if (isNamespace && (file !== undefined || source.startsWith('.'))) {
      report(line, `Everything of ${source} is taken at once.`, 'Name what you import from it.');
    } else if (!target || target.kind === 'other' || kind === 'other' || kind === 'test') {
      continue;
    } else if (IMPORT_ORDER[target.kind] > IMPORT_ORDER[kind]) {
      report(
        line,
        `${source} is imported against the order.`,
        'The order is data/api.ts, data, app.mocks.ts, app.steps.ts, the mocks of a screen, scenes. ' +
          'A file imports only from the ones before it: move what both need to data.'
      );
    } else if (target.kind === 'screen' && !`${folder}/`.startsWith(`${target.folder}/`)) {
      // A part of a screen may take the mocks of the screen, which sit in a folder above its own.
      report(
        line,
        `${source} belongs to another screen.`,
        'Move what both screens need to data/<thing>.mocks.ts.'
      );
    }
  }
}

export function checkCode(module: Module, modules: Modules, report: Report): void {
  walkFound({ node: module.program, module }, (found) => {
    const { node } = found;
    const changing = changesFromRunToRun(found, modules);
    if (changing) {
      report(
        lineOf(node),
        `${changing} changes from run to run, so the picture would too.`,
        'Write the value down: a fixed date, a fixed number.'
      );
    }
    if (
      node.type === 'CallExpression' &&
      sherloName(node.callee, module) === 'mockRequest.passthrough'
    ) {
      report(
        lineOf(node),
        'mockRequest.passthrough() lets the screen reach the real network.',
        'Mock each request the screen makes, in data/<thing>.mocks.ts.'
      );
    }
  });
}

/* ========================================================================== */
/* Values that change from run to run                                         */
/* ========================================================================== */

const CHANGING_CALLS = ['Date', 'Date.now', 'Math.random', 'performance.now', 'crypto.randomUUID'];

/** The modules of Node that hold the same functions as a global of the browser. */
const NODE_MODULES: Record<string, string> = { crypto: 'crypto', perf_hooks: '' };

const GLOBAL_OBJECTS = ['globalThis', 'window', 'self', 'global'];

function changesFromRunToRun(found: Found, modules: Modules): string | undefined {
  const { node } = found;
  if (node.type === 'NewExpression') {
    const isNow =
      node.arguments.length === 0 &&
      globalName({ ...found, node: node.callee }, modules) === 'Date';
    return isNow ? 'new Date()' : undefined;
  }
  if (node.type !== 'CallExpression' && node.type !== 'OptionalCallExpression') return undefined;
  const name = globalName({ ...found, node: node.callee }, modules);
  return name !== undefined && CHANGING_CALLS.includes(name) ? `${name}()` : undefined;
}

/** The global an expression stands for, `Math.random`, also behind constants and imports. */
function globalName(start: Found, modules: Modules, left = 10): string | undefined {
  if (left === 0) return undefined;
  const found = { ...start, node: bare(start.node) };
  const { node, module, values } = found;
  if (node.type === 'Identifier') {
    const next = step(found, modules);
    if (next) return globalName(next, modules, left - 1);
    const imported = module.imports.get(node.name);
    if (values?.has(node.name) || module.declared.has(node.name)) return undefined;
    if (!imported) return GLOBAL_OBJECTS.includes(node.name) ? '' : node.name;
    const source = imported.source.replace(/^node:/, '');
    if (!Object.prototype.hasOwnProperty.call(NODE_MODULES, source)) return undefined;
    const isWhole = imported.name === '*' || imported.name === 'default';
    return joined(NODE_MODULES[source], isWhole ? '' : imported.name);
  }
  if (node.type !== 'MemberExpression' && node.type !== 'OptionalMemberExpression') {
    return undefined;
  }
  const { property } = node;
  const key =
    property.type === 'StringLiteral'
      ? property.value
      : property.type === 'Identifier' && !node.computed
        ? property.name
        : undefined;
  const object = globalName({ ...found, node: node.object }, modules, left - 1);
  return key === undefined || object === undefined ? undefined : joined(object, key);
}

const joined = (...words: string[]): string => words.filter((word) => word !== '').join('.');

/* ========================================================================== */
/* Functions that make mocks                                                  */
/* ========================================================================== */

/** A function of a mocks file takes data and returns mocks: a value, never a switch. */
export function checkMockFunctions(module: Module, modules: Modules, report: Report): void {
  const exportedAs = new Map<babel.Node, string>();
  for (const [name, local] of module.exported) {
    const declared = module.declared.get(local);
    if (declared) exportedAs.set(bare(declared), name);
  }
  const nameOfFunction = new Map(exportedAs);
  for (const [local, declared] of module.declared) {
    const written = bare(declared);
    if (!nameOfFunction.has(written)) nameOfFunction.set(written, local);
  }
  const holdsMocks = (found: Found) => mocksIn(found, modules).size > 0;

  walkFound({ node: module.program, module }, (found) => {
    const { node } = found;
    const choices =
      node.type === 'ConditionalExpression'
        ? [node.consequent, node.alternate]
        : node.type === 'LogicalExpression'
          ? [node.left, node.right]
          : [];
    if (choices.some((choice) => holdsMocks({ ...found, node: choice }))) {
      report(lineOf(node), 'A condition chooses between mocks.', ONE_FOR_EACH_CASE);
      return false;
    }
    if (!isFunction(node)) return undefined;

    const name = nameOfFunction.get(node);
    const title = name === undefined ? 'A function' : `${name}()`;
    const makesMocks = holdsMocks({ ...found, node: node.body });
    // What a mocked function does when the app calls it is the app's own affair.
    if (!makesMocks && !exportedAs.has(node)) return undefined;
    if (makesMocks && node.params.some(isSwitch)) {
      report(lineOf(node), `${title} takes a true or false.`, ONE_FOR_EACH_CASE);
    }
    walkNodes(node.body, (inside) => {
      if (isFunction(inside)) return false;
      const branch = BRANCHES_AND_LOOPS[inside.type];
      if (branch) report(lineOf(inside), `${title} holds ${branch}.`, ONE_FOR_EACH_CASE);
      return undefined;
    });
    return undefined;
  });
}

/** A parameter that is true or false. A field of an object is data, so it may be either. */
function isSwitch(param: babel.Node): boolean {
  if (param.type === 'AssignmentPattern') {
    return param.right.type === 'BooleanLiteral' || isSwitch(param.left);
  }
  const annotation = param.type === 'Identifier' ? param.typeAnnotation : undefined;
  return annotation?.type === 'TSTypeAnnotation' && isBooleanType(annotation.typeAnnotation);
}

function isBooleanType(type: babel.TSType): boolean {
  if (type.type === 'TSUnionType') return type.types.some(isBooleanType);
  return (
    type.type === 'TSBooleanKeyword' ||
    (type.type === 'TSLiteralType' && type.literal.type === 'BooleanLiteral')
  );
}
