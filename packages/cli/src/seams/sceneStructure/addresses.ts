/** How much a request mock answers: an address must name the host and a path somebody looked at. */
import type * as babel from '@babel/types';
import {
  bare,
  calledFunction,
  type Found,
  follow,
  isFunction,
  lineOf,
  type Module,
  type Modules,
  propertyOf,
  returnedBy,
  sherloName,
  step,
  valuesIn,
  walkFound,
} from './modules';
import type { PlaceKind } from './places';
import type { Report } from './types';

/** `everything` answers any request there is, `host` any request to one host or to several. */
type Width = 'everything' | 'host';

/** How an address may start before it names anything. */
const ANY_START = ['https://', 'http://', 'wss://', 'ws://', '/'];
/** Addresses no mock can mean: an expression that answers one answers everything. */
const NEVER_ASKED = ANY_START.map((start) =>
  start === '/' ? '/z9k?v=3' : `${start}q7x.invalid/z9k?v=3`
);

/** Stands in an address for a part that is known only when the code runs. */
const UNKNOWN = '\0';

/** How many functions deep a mock is looked for behind a call. */
const DEEPEST_CALL = 4;

export function checkAddresses(
  module: Module,
  kind: PlaceKind,
  modules: Modules,
  report: Report
): void {
  const mayAnswerAll = kind === 'app' ? firstMocks(module, modules) : new Set<babel.Node>();
  walkFound({ node: module.program, module }, (call) => {
    if (call.node.type !== 'CallExpression') return;
    const width = widthOf(call, modules);
    if (width === undefined || mayAnswerAll.has(call.node)) return;
    if (kind === 'app' && width === 'host') return;
    report(
      lineOf(call.node),
      'A "*" address, or a mock with no address, answers requests nobody has looked at.',
      kind === 'app'
        ? 'Put it in appMocks, before its other request mocks: a later one wins.'
        : 'Write the whole address. Only app.mocks.ts may have a "*", before its other mocks.'
    );
  });
}

/** What a call answers by what is written in it: itself a mock, or arguments that reach one. */
function widthOf(call: Found, modules: Modules): Width | undefined {
  if (requestKindOf(call)) return widthOfMock(call, modules);
  const called = calledFunction(call, modules);
  if (!called) return undefined;
  // A helper that answers too much whatever it is given is refused where it is written.
  const alone = new Set(
    mocksBehind({ ...called, values: valuesIn({ ...called, values: undefined }) }, modules).map(
      ({ node }) => node
    )
  );
  const wide = mocksBehind(called, modules).filter(({ node }) => !alone.has(node));
  return wide.find(({ width }) => width === 'everything')?.width ?? wide[0]?.width;
}

/** The mocks a function makes that answer too much. */
function mocksBehind(
  { node, module, values }: Found,
  modules: Modules,
  depth = DEEPEST_CALL
): { node: babel.Node; width: Width }[] {
  if (!isFunction(node) || depth === 0) return [];
  const mocks: { node: babel.Node; width: Width }[] = [];
  walkFound({ node: node.body, module, values }, (call) => {
    if (call.node.type !== 'CallExpression') return;
    if (requestKindOf(call)) {
      const width = widthOfMock(call, modules);
      if (width) mocks.push({ node: call.node, width });
      return;
    }
    const called = calledFunction(call, modules);
    if (called) mocks.push(...mocksBehind(called, modules, depth - 1));
  });
  return mocks;
}

function requestKindOf({ node, module }: Found): 'request' | 'socket' | undefined {
  if (node.type !== 'CallExpression') return undefined;
  const name = sherloName(node.callee, module);
  return name === 'mockRequest' ? 'request' : name === 'mockRequest.socket' ? 'socket' : undefined;
}

function widthOfMock(call: Found, modules: Modules): Width | undefined {
  const [first] = call.node.type === 'CallExpression' ? call.node.arguments : [];
  if (!first) return undefined;
  const matcher = follow({ ...call, node: first }, modules);
  if (matcher.node.type !== 'ObjectExpression') return widthOfAddress(textOf(matcher, modules));
  const url = urlOf(matcher, modules);
  if (url === 'missing') return 'everything';
  return url && widthOfAddress(textOf(url, modules));
}

/** The address a matcher names, also through a spread; undefined when a part of it is unknown. */
function urlOf(matcher: Found, modules: Modules): Found | 'missing' | undefined {
  const own = propertyOf(matcher.node, 'url');
  if (own) return { ...matcher, node: own };
  if (matcher.node.type !== 'ObjectExpression') return undefined;
  for (const property of matcher.node.properties) {
    if (property.type !== 'SpreadElement') continue;
    const spread = urlOf(follow({ ...matcher, node: property.argument }, modules), modules);
    if (spread !== 'missing') return spread;
  }
  return 'missing';
}

/** The address an expression writes, as far as it can be read. */
function textOf(start: Found, modules: Modules): string | RegExp {
  const { node, ...where } = follow(start, modules);
  const read = (part: babel.Node): string => {
    const text = textOf({ ...where, node: part }, modules);
    return typeof text === 'string' ? text : text.source;
  };
  if (node.type === 'StringLiteral') return node.value;
  if (node.type === 'TemplateLiteral') {
    return node.quasis
      .map(({ value }, at) => {
        const part = node.expressions[at];
        return (value.cooked ?? value.raw) + (part ? read(part) : '');
      })
      .join('');
  }
  if (node.type === 'BinaryExpression' && node.operator === '+') {
    return read(node.left) + read(node.right);
  }
  if (node.type === 'RegExpLiteral') return regExpOf(node.pattern, node.flags);
  const isRegExp =
    (node.type === 'NewExpression' || node.type === 'CallExpression') &&
    node.callee.type === 'Identifier' &&
    node.callee.name === 'RegExp';
  return isRegExp && node.arguments[0] ? regExpOf(read(node.arguments[0])) : UNKNOWN;
}

function regExpOf(pattern: string, flags?: string): RegExp | string {
  try {
    return pattern.includes(UNKNOWN) ? UNKNOWN : new RegExp(pattern, flags?.replace(/[gy]/g, ''));
  } catch {
    return UNKNOWN;
  }
}

/** A star at the end of a path on a named host, as `https://a.b/users/*`, is narrow enough. */
function widthOfAddress(address: string | RegExp): Width | undefined {
  if (typeof address !== 'string') {
    return NEVER_ASKED.some((each) => address.test(each)) ? 'everything' : undefined;
  }
  // What a helper is given comes before this star, so the calls of the helper tell.
  if (!address.includes('*') || address.startsWith(`${UNKNOWN}*`)) return undefined;
  const beforeStar = address.slice(0, address.indexOf('*'));
  if (ANY_START.some((start) => start.startsWith(beforeStar))) return 'everything';
  const [, host, path] = /^(?:[a-z]*:?\/\/)?([^/?#]*)([^?#]*)/i.exec(address) ?? ['', '', ''];
  return host.includes('*') || /^[/*]*\*[/*]*$/.test(path) ? 'host' : undefined;
}

/* ========================================================================== */
/* appMocks                                                                   */
/* ========================================================================== */

type RequestMock = { kind: 'request' | 'socket'; width?: Width; via: babel.Node[] };

/** The calls that make the mocks of appMocks that nothing of the same kind goes before. */
function firstMocks(module: Module, modules: Modules): Set<babel.Node> {
  const appMocks = module.declared.get('appMocks');
  const mocks = appMocks ? requestMocksOf({ node: appMocks, module }, modules) : [];
  return new Set(
    (['request', 'socket'] as const).flatMap((kind) => {
      const ofKind = mocks.filter((mock) => mock.kind === kind);
      const narrow = ofKind.findIndex(({ width }) => width !== 'everything');
      return ofKind.slice(0, narrow === -1 ? undefined : narrow).flatMap(({ via }) => via);
    })
  );
}

/** The request mocks of a list, in order, each with every expression that led to it. */
function requestMocksOf(
  start: Found,
  modules: Modules,
  before: babel.Node[] = [],
  depth = 0
): RequestMock[] {
  if (depth > 20) return [];
  const node = bare(start.node);
  const found = { ...start, node };
  const via = [...before, node];
  const goOn = (next: Found) => requestMocksOf(next, modules, via, depth + 1);
  if (node.type === 'ArrayExpression') {
    return node.elements.flatMap((each) =>
      each ? goOn({ ...found, node: each.type === 'SpreadElement' ? each.argument : each }) : []
    );
  }
  const kind = requestKindOf(found);
  if (kind) return [{ kind, width: widthOfMock(found, modules), via }];
  const answer = returnedBy(node);
  const next = answer ? { ...found, node: answer } : step(found, modules);
  return next ? goOn(next) : [];
}
