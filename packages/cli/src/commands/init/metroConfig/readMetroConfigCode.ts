/**
 * WHAT A METRO CONFIG SAYS, read from its parsed code, never from its text: a comment or a string
 * that names withStorybook is not a call of it. Every look setup takes into the Metro config asks
 * here - whether it is wired for Sherlo, whether it names withStorybook, where it puts Storybook's
 * folder - so no two of them can read the same file two ways.
 */
import parseBabelProgram from '../../../helpers/parseBabelProgram';
import walkNodes from '../../../helpers/walkNodes';
import { NEW_IMPORT_PACKAGE, OLD_IMPORT_PACKAGE } from './constants';

/** A `configPath` given as a string: against the project root, or against the config's own folder. */
export type MetroConfigPath =
  | { against: 'project-root'; path: string }
  | { against: 'config-folder'; path: string };

export type MetroConfigCode = {
  /**
   * Already wired for Sherlo: it imports or requires Sherlo's withStorybook, or calls Sherlo's
   * older factory (createSherloStorybook), which wraps Storybook's withStorybook itself.
   */
  wiredForSherlo: boolean;
  /** withStorybook is named in the code (a call, an import, a variable), from any package. */
  mentionsWithStorybook: boolean;
  /**
   * The folder the config gives withStorybook as `configPath`, when written as a string,
   * `path.resolve(__dirname, '<string>')` or `path.join(__dirname, '<string>')`. Null when none is
   * given, and when it is built any other way. A variable the config sets to a string or to
   * `__dirname` stands for that value.
   */
  configPath: MetroConfigPath | null;
  /**
   * The code of a `configPath` built any other way (`path.resolve(getRoot(), 'storybook')`), as the
   * config writes it, so setup names what it could not follow. Null when none is given or it is read.
   */
  configPathUnread: string | null;
  /**
   * The first withStorybook call, as the config writes it, so a fix can show the person their own
   * call with a configPath in it: the config it wraps, and every option but configPath. Null when
   * there is no call, when its options are not written out as an object, and when a part of it runs
   * over more than one line - a fix line shows one line of code, never a guess at a shorter one.
   */
  withStorybookCall: WithStorybookCall | null;
  /**
   * The name a config exported as a function returns, when the function's own body ends its work
   * with one `return <name>;`, so a fix shows that line wrapped. Null when the export is no
   * function, and when the function returns anything but one name - never a guess at which line.
   */
  exportedFunctionReturns: string | null;
};

export type WithStorybookCall = { config: string; otherOptions: string[] };

/** Null when the code does not parse. */
function readMetroConfigCode(content: string): MetroConfigCode | null {
  const program = parseBabelProgram(content) as AstNode | null;
  if (program === null) return null;

  const code: MetroConfigCode = {
    wiredForSherlo: false,
    mentionsWithStorybook: false,
    configPath: null,
    configPathUnread: null,
    withStorybookCall: null,
    exportedFunctionReturns: exportedFunctionReturnsOf(program),
  };
  const variables = variablesOf(program);
  let sawWithStorybookCall = false;
  walkNodes<AstNode>(program, (node) => {
    if (!sawWithStorybookCall && isCallOf(node, 'withStorybook')) {
      sawWithStorybookCall = true;
      code.withStorybookCall = withStorybookCallOf(node, content);
    }
    if (isModuleSource(node, isSherloPath) || isCallOf(node, 'createSherloStorybook')) {
      code.wiredForSherlo = true;
    }
    if (node.type === 'Identifier' && node.name === 'withStorybook') {
      code.mentionsWithStorybook = true;
    }
    if (
      code.configPath === null &&
      code.configPathUnread === null &&
      node.type === 'ObjectProperty' &&
      keyName(node) === 'configPath'
    ) {
      code.configPath = configPathOf(node.value, variables);
      if (code.configPath === null) {
        code.configPathUnread = content.slice(node.value.start, node.value.end);
      }
    }
  });
  return code;
}

export default readMetroConfigCode;

/* ========================================================================== */

type AstNode = { type: string; [field: string]: any };

/** Sherlo's withStorybook by its short path or by the path setup wrote before. */
function isSherloPath(value: unknown): boolean {
  return value === NEW_IMPORT_PACKAGE || value === OLD_IMPORT_PACKAGE;
}

/**
 * `import ... from '<path>'` or `require('<path>')`, for a path `matchesPath` accepts. A require of
 * anything but a string gives it `undefined`.
 */
export function isModuleSource(node: any, matchesPath: (path: unknown) => boolean): boolean {
  if (!node) return false;
  if (node.type === 'ImportDeclaration') return matchesPath(node.source?.value);
  if (!isCallOf(node, 'require')) return false;
  const argument = node.arguments[0];
  const isString = argument?.type === 'StringLiteral' || argument?.type === 'Literal';
  return matchesPath(isString ? argument.value : undefined);
}

/** A function a Metro config can export or declare; a return inside one is its own. */
export function isFunctionNode(node: any): boolean {
  return ['ArrowFunctionExpression', 'FunctionExpression', 'FunctionDeclaration'].includes(
    node?.type
  );
}

/** A call of `name(...)` or `<anything>.name(...)`. */
function isCallOf(node: AstNode, name: string): boolean {
  if (node.type !== 'CallExpression') return false;
  const { callee } = node;
  if (callee.type === 'Identifier') return callee.name === name;
  return (
    callee.type === 'MemberExpression' &&
    callee.property.type === 'Identifier' &&
    callee.property.name === name
  );
}

/** `module.exports`. */
function isModuleExports(node: any): boolean {
  return (
    node.type === 'MemberExpression' &&
    node.object?.type === 'Identifier' &&
    node.object.name === 'module' &&
    node.property?.type === 'Identifier' &&
    node.property.name === 'exports'
  );
}

/**
 * Where a statement holds what `module.exports = <value>` or `export default <value>` exports: the
 * node and the field of it, or null for any other statement.
 */
export function exportedValueSlotOf(
  statement: any
): { owner: AstNode; field: 'right' | 'declaration' } | null {
  if (statement.type === 'ExportDefaultDeclaration') {
    return { owner: statement, field: 'declaration' };
  }
  const assignment = statement.expression;
  if (
    statement.type === 'ExpressionStatement' &&
    assignment.type === 'AssignmentExpression' &&
    assignment.operator === '=' &&
    isModuleExports(assignment.left)
  ) {
    return { owner: assignment, field: 'right' };
  }
  return null;
}

/** What `module.exports = <value>` or `export default <value>` exports, or null with neither. */
function exportedValueOf(program: AstNode): AstNode | null {
  for (const statement of program.body as AstNode[]) {
    const slot = exportedValueSlotOf(statement);
    if (slot) return slot.owner[slot.field];
  }
  return null;
}

function exportedFunctionReturnsOf(program: AstNode): string | null {
  const exported = exportedValueOf(program);
  if (!exported || !isFunctionNode(exported) || exported.body.type !== 'BlockStatement') {
    return null;
  }

  const returns = ownReturnsOf(exported.body);
  if (returns.length !== 1 || returns[0].argument?.type !== 'Identifier') return null;
  return returns[0].argument.name;
}

/**
 * Every return of the function the block belongs to, an `if` or a loop's included, a nested
 * function's not: a config returned on one path of several is not the one config to wrap.
 */
function ownReturnsOf(block: AstNode): AstNode[] {
  const returns: AstNode[] = [];
  walkNodes<AstNode>(block, (node) => {
    if (node.type === 'ReturnStatement') {
      returns.push(node);
      return false;
    }
    if (isFunctionNode(node)) return false;
  });
  return returns;
}

function keyName(property: AstNode): string | undefined {
  const { key } = property;
  if (key.type === 'Identifier') return key.name;
  if (key.type === 'StringLiteral') return key.value;
  return undefined;
}

function withStorybookCallOf(call: AstNode, content: string): WithStorybookCall | null {
  const [config, options] = call.arguments as AstNode[];
  if (!config) return null;
  if (options && options.type !== 'ObjectExpression') return null;

  const sourceOf = (node: AstNode) => content.slice(node.start, node.end);
  const otherOptions = ((options?.properties ?? []) as AstNode[])
    .filter((property) => property.type !== 'ObjectProperty' || keyName(property) !== 'configPath')
    .map(sourceOf);
  const parts = [sourceOf(config), ...otherOptions];
  if (parts.some((part) => part.includes('\n'))) return null;
  return { config: sourceOf(config), otherOptions };
}

/** Each variable the config declares with a value, by name; the first declaration of a name wins. */
function variablesOf(program: unknown): Map<string, AstNode> {
  const variables = new Map<string, AstNode>();
  walkNodes<AstNode>(program, (node) => {
    if (node.type !== 'VariableDeclarator' || node.id.type !== 'Identifier' || !node.init) return;
    if (!variables.has(node.id.name)) variables.set(node.id.name, node.init);
  });
  return variables;
}

/**
 * The folder a `configPath` value names: a string, `__dirname`, `path.resolve(...)` or
 * `path.join(...)` of those, or a variable the config sets to one of them. A variable that refers
 * back to itself, or anything else, is not followed.
 */
function configPathOf(
  value: AstNode,
  variables: Map<string, AstNode>,
  followed: string[] = []
): MetroConfigPath | null {
  const text = stringOf(value);
  if (text !== null) return { against: 'project-root', path: text };

  // process.cwd(): the folder the person runs the build from, the project's root.
  if (
    value.type === 'CallExpression' &&
    value.callee.type === 'MemberExpression' &&
    value.callee.object.type === 'Identifier' &&
    value.callee.object.name === 'process' &&
    value.callee.property.name === 'cwd'
  ) {
    return { against: 'project-root', path: '.' };
  }

  if (value.type === 'Identifier') {
    if (value.name === '__dirname') return { against: 'config-folder', path: '.' };
    const declared = variables.get(value.name);
    if (!declared || followed.includes(value.name)) return null;
    return configPathOf(declared, variables, [...followed, value.name]);
  }

  // path.resolve(<folder>, '...') or path.join(<folder>, '...', ...): from that folder.
  if (!isCallOf(value, 'resolve') && !isCallOf(value, 'join')) return null;
  const [first, ...rest] = value.arguments as AstNode[];
  const folder = first && configPathOf(first, variables, followed);
  if (!folder) return null;
  const segments = rest.map((segment) => {
    const named = configPathOf(segment, variables, followed);
    return named?.against === 'project-root' ? named.path : null;
  });
  if (segments.some((segment) => segment === null)) return null;
  const parts = folder.path === '.' ? segments : [folder.path, ...segments];
  return { against: folder.against, path: parts.join('/') || '.' };
}

/** The text of a string literal or of a template literal with nothing put into it. */
function stringOf(node: AstNode): string | null {
  if (node.type === 'StringLiteral') return node.value;
  if (node.type === 'TemplateLiteral' && node.expressions.length === 0) {
    return node.quasis[0].value.cooked;
  }
  return null;
}
