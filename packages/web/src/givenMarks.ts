// Which entries of a scene's `given` are Differences, read from the text of its scenes file: once the
// file has run, nothing tells which file an entry came from.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { bareExpression, differenceNameOf, type GivenMark } from './builtIn/scenes/index.js';
import { keyOf, type Node, treeOf } from './describeScene.js';

/** The module each imported name comes from, and the value of each constant, of the whole file. */
function namesOf(tree: Node): { imports: Map<string, string>; constants: Map<string, Node> } {
  const imports = new Map<string, string>();
  const constants = new Map<string, Node>();
  for (const statement of tree.program.body as Node[]) {
    if (statement.type === 'ImportDeclaration') {
      for (const { local } of statement.specifiers) imports.set(local.name, statement.source.value);
    }
    const declaration = statement.declaration ?? statement;
    if (declaration.type === 'VariableDeclaration') {
      for (const { id, init } of declaration.declarations) {
        if (id.type === 'Identifier' && init) constants.set(id.name, init);
      }
    }
  }
  return { imports, constants };
}

/** What the file exports as its default, written `export default x` or `export { x as default }`. */
function defaultExportOf(tree: Node): Node | undefined {
  for (const statement of tree.program.body as Node[]) {
    if (statement.type === 'ExportDefaultDeclaration') return statement.declaration;
    if (statement.type !== 'ExportNamedDeclaration') continue;
    const named = (statement.specifiers as Node[]).find(
      ({ exported }) => exported.name === 'default'
    );
    if (named) return named.local;
  }
  return undefined;
}

/** The marks of a scene's `given`, by the name of the scene. A file that cannot be read has none. */
export async function givenMarksOf(
  cwd: string,
  file: string
): Promise<(name: string, given: unknown) => GivenMark> {
  const text = await readFile(join(cwd, file), 'utf8').catch(() => '');
  const tree = treeOf(file, text);
  if (!tree) return () => false;
  const { imports, constants } = namesOf(tree);

  const valueOf = (node: Node): Node => {
    const bare = bareExpression(node) as Node;
    const constant = bare.type === 'Identifier' ? constants.get(bare.name) : undefined;
    return constant ? valueOf(constant) : bare;
  };
  const propertyOf = (object: Node | undefined, name: string): Node | undefined => {
    const properties: Node[] = object?.type === 'ObjectExpression' ? object.properties : [];
    const found = properties.find((property) => keyOf(property) === name);
    return found && valueOf(found.value);
  };
  const markOf = (node: Node, given: unknown): GivenMark => {
    const value = valueOf(node);
    if (value.type !== 'ArrayExpression') {
      return differenceNameOf(value, file, (name) => imports.get(name)) ?? false;
    }
    if (!Array.isArray(given)) return false;
    // How many entries a spread stands for is not written, so those after one count from the end.
    const elements = value.elements as Node[];
    const isSpread = elements.map(({ type }) => type === 'SpreadElement');
    const before = isSpread.includes(true) ? isSpread.indexOf(true) : elements.length;
    const after = elements.length - 1 - isSpread.lastIndexOf(true);
    return given.map((each, at) => {
      if (at < before) return markOf(elements[at], each);
      const fromEnd = given.length - at;
      return fromEnd <= after ? markOf(elements[elements.length - fromEnd], each) : false;
    });
  };

  const exported = defaultExportOf(tree);
  const definition = exported && valueOf(exported).arguments?.[0];
  const scenes = propertyOf(definition && valueOf(definition), 'scenes');
  return (name, given) => {
    const written = propertyOf(propertyOf(scenes, name), 'given');
    return written ? markOf(written, given) : false;
  };
}
