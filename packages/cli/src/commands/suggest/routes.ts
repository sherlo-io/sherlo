/**
 * WHICH ADDRESS DRAWS WHICH FILE - pure. A phone app's routes are Expo Router's `app/` files. A web
 * project's are Next's `pages/` and `app/` files and the routes React Router is given in code.
 */
import type * as babel from '@babel/types';
import { walkNodes } from '../../helpers';
import { NOT_APP_CODE, type ParsedFile } from '../../seams';
import { isOfPackage } from './appFiles';

export type Route = {
  /** As the list shows it: `series/[id]` in a phone app, `/series/[id]` in a web one. */
  name: string;
  /** The addresses, their changing parts as they are written: `/series/[id]`, `/series/:id`. */
  addresses: string[];
};

const NEXT_PAGES = /^(?:src\/)?pages\/(.+)\.[jt]sx?$/;
const NEXT_APP = /^(?:src\/)?app\/(?:(.+)\/)?([^/]+)\.[jt]sx?$/;
const NEXT_DRAWN = ['page', 'error', 'loading', 'not-found'];

/** The routes of the app by the file each one draws. `web`: the dependencies of a web project. */
export function routesOf(
  files: Map<string, ParsedFile>,
  componentOf: (file: string, name: string, from?: string) => string | undefined,
  web?: string[]
): Map<string, Route> {
  const routes = new Map<string, Route>();
  const isNext = web?.includes('next');
  const isExpo = !web || (!isNext && web.includes('expo-router'));
  for (const [file, parsed] of files) {
    if (isOfPackage(file) || NOT_APP_CODE.test(file)) continue;
    const route = isNext ? nextRoute(file) : isExpo ? expoRoute(file) : undefined;
    if (route) routes.set(file, route);
    if (!web || !parsed.imports.some(({ source }) => /^react-router(-dom)?$/.test(source))) {
      continue;
    }
    for (const { target, address } of reactRoutes(parsed, componentOf)) {
      const known = routes.get(target);
      if (known) known.addresses.push(address);
      else routes.set(target, { name: address, addresses: [address] });
    }
  }
  return routes;
}

/** A file of Next's folders that frames or serves pages and is not one. */
export function isNextFrame(file: string): boolean {
  const page = NEXT_PAGES.exec(file)?.[1];
  if (page) return /^(api\/|_(app|document|middleware)$)/.test(page);
  return /^(layout|template|default|global-error|route)$/.test(NEXT_APP.exec(file)?.[2] ?? '');
}

/** The files that are drawn around a route, such as Next's `_app` and Expo Router's `_layout`. */
export function framesOf(route: string, files: Iterable<string>): string[] {
  const pages = NEXT_PAGES.test(route) ? route.replace(/pages\/.*$/, 'pages/') : undefined;
  return [...files].filter((file) => {
    const [, folder, name] = /^(.*\/)([^/.]+)\.[jt]sx?$/.exec(file) ?? [];
    if (name === '_app') return folder === pages;
    return (
      /^(layout|template|_layout)$/.test(name ?? '') &&
      /(^|\/)app\//.test(folder) &&
      route.startsWith(folder)
    );
  });
}

function nextRoute(file: string): Route | undefined {
  if (isNextFrame(file)) return undefined;
  const page = NEXT_PAGES.exec(file)?.[1];
  if (page) {
    const address = `/${page.replace(/(^|\/)index$/, '')}`;
    return { name: address, addresses: [address] };
  }
  const [, folder = '', kind] = NEXT_APP.exec(file) ?? [];
  if (!kind || !NEXT_DRAWN.includes(kind)) return undefined;
  const parts = folder.split('/').filter((part) => part && !/^(\(\w[^)]*\)|@.*)$/.test(part));
  const address = `/${parts.map((part) => part.replace(/^(\(\.+\))+/, '')).join('/')}`;
  // What Next draws in place of the page has the page's address and is not opened by it.
  return kind === 'page'
    ? { name: address, addresses: [address] }
    : { name: `${address} (${kind})`, addresses: [] };
}

/** The route of an expo-router route file, or nothing when the file is not one. */
function expoRoute(file: string): Route | undefined {
  const parts = file.split('/');
  const at = parts.indexOf('app');
  if (at < 0 || at === parts.length - 1) return undefined;
  const rest = parts.slice(at + 1);
  rest[rest.length - 1] = rest[rest.length - 1].replace(/\.[jt]sx?$/, '');
  if (rest[rest.length - 1] === '_layout') return undefined;
  const plain = rest.filter((part) => !/^\(.*\)$/.test(part));
  if (plain[plain.length - 1] === 'index') plain.pop();
  const group = [...rest].reverse().find((part) => /^\(.*\)$/.test(part));
  const address = plain.join('/');
  return { name: address || group?.slice(1, -1) || 'index', addresses: [`/${address}`] };
}

/** The `<Route>` tags and route objects of one file, nested ones with the whole address. */
function reactRoutes(
  file: ParsedFile,
  componentOf: (file: string, name: string, from?: string) => string | undefined
): { target: string; address: string }[] {
  const found: { target: string; address: string }[] = [];
  const lazy = lazyImports(file.ast);

  const targetOf = (value: babel.Node | null | undefined): string | undefined => {
    const names: string[] = [];
    walkNodes(value, (node) => {
      if (node.type === 'JSXOpeningElement' && node.name.type === 'JSXIdentifier') {
        names.push(node.name.name);
      } else if (node.type === 'Identifier') names.push(node.name);
    });
    // The innermost tag is the screen: what is around it guards it or frames it.
    for (const name of names.reverse()) {
      const target = componentOf(file.path, name, lazy.get(name));
      if (target) return target;
    }
    const source = dynamicImport(value);
    return source ? componentOf(file.path, 'default', source) : undefined;
  };

  const visit = (root: unknown, above: string): void =>
    walkNodes(root, (node) => {
      const given = givenToRoute(node);
      if (!given) return;
      const own = given.get('path');
      const segment = own?.type === 'StringLiteral' ? own.value : '';
      const address = segment.startsWith('/') ? segment : `${above.replace(/\/$/, '')}/${segment}`;
      const shown = ['element', 'Component', 'component', 'lazy'].find((name) => given.has(name));
      const target = shown && targetOf(given.get(shown));
      const children = given.get('children');
      if (target && (own || given.has('index') || !children)) found.push({ target, address });
      visit(children, own ? address : above);
      return false;
    });
  visit(file.ast, '/');
  return found;
}

/** What a `<Route>` tag or a route object is given, by name; undefined for anything else. */
function givenToRoute(node: babel.Node): Map<string, babel.Node> | undefined {
  const given = new Map<string, babel.Node>();
  if (node.type === 'JSXElement') {
    const { name, attributes } = node.openingElement;
    if (name.type !== 'JSXIdentifier' || name.name !== 'Route') return undefined;
    for (const attribute of attributes) {
      if (attribute.type !== 'JSXAttribute') continue;
      const { value } = attribute;
      given.set(
        String(attribute.name.name),
        value?.type === 'JSXExpressionContainer' ? value.expression : (value ?? attribute)
      );
    }
    if (node.children.length > 0) given.set('children', node.children as unknown as babel.Node);
    return given;
  }
  if (node.type !== 'ObjectExpression') return undefined;
  for (const property of node.properties) {
    if (property.type === 'SpreadElement' || property.key.type !== 'Identifier') continue;
    given.set(property.key.name, property.type === 'ObjectProperty' ? property.value : property);
  }
  const isRoute =
    (given.has('path') || given.has('index') || given.has('children')) &&
    ['element', 'Component', 'component', 'lazy', 'children'].some((name) => given.has(name));
  return isRoute ? given : undefined;
}

/** What `const X = lazy(() => import('./X'))` loads, by the name it is given. */
export function lazyImports(program: babel.Program): Map<string, string> {
  const lazy = new Map<string, string>();
  walkNodes(program, (node) => {
    if (node.type !== 'VariableDeclarator' || node.id.type !== 'Identifier') return;
    const source = node.init?.type === 'CallExpression' ? dynamicImport(node.init) : undefined;
    if (source) lazy.set(node.id.name, source);
  });
  return lazy;
}

function dynamicImport(node: unknown): string | undefined {
  let source: string | undefined;
  walkNodes(node, (inner) => {
    if (inner.type !== 'CallExpression' || inner.callee.type !== 'Import') return;
    const [from] = inner.arguments;
    if (from?.type === 'StringLiteral') source = from.value;
  });
  return source;
}

/** Whether an address a scene opens is the route's; `*` stands for a part that is not known. */
export function opensRoute(address: string, route: string): boolean {
  const clean = address
    .replace(/^https?:\/\/[^/]*/i, '')
    .replace(/^[a-z][\w+.-]*:\/\//i, '/')
    .replace(/[?#].*$/, '');
  const given = clean.split('/').filter(Boolean);
  const wanted = route.split('/').filter(Boolean);
  for (let at = 0; at < wanted.length; at += 1) {
    if (/^(\[\[?\.\.\.|\*)/.test(wanted[at])) return true;
    const isChanging = /^(\[|:)/.test(wanted[at]);
    if (given[at] === undefined) return wanted[at].endsWith('?');
    if (!isChanging && !given[at].includes('*') && given[at] !== wanted[at]) return false;
  }
  return given.length === wanted.length;
}
