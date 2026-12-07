/**
 * THE AST EDITS THAT WIRE A METRO CONFIG FOR SHERLO, used by ./writeMetroConfigUpdate: point
 * Storybook's withStorybook at Sherlo's, or wrap the exported config in it.
 */
import { NEW_IMPORT_PACKAGE } from './constants';
import { isModuleExports } from './readMetroConfigCode';

/** Points Storybook's withStorybook require or import at Sherlo's package. True when it found one. */
export function repointStorybookRequire(body: any[]): boolean {
  for (const stmt of body) {
    if (stmt.type === 'ImportDeclaration' && isStorybookWithStorybookPath(stmt.source?.value)) {
      stmt.source = { type: 'StringLiteral', value: NEW_IMPORT_PACKAGE };
      return true;
    }

    if (stmt.type !== 'VariableDeclaration' || stmt.declarations?.length !== 1) continue;

    const decl = stmt.declarations[0];
    if (!isStorybookRequireCall(decl.init)) continue;

    decl.init.arguments[0] = { type: 'StringLiteral', value: NEW_IMPORT_PACKAGE };
    // Handle destructured: const { withStorybook } = require(...) or
    // const { withStorybook: sb } = require(...)
    if (decl.id && decl.id.type === 'ObjectPattern') {
      // Replace with a simple identifier binding, under the name the developer's calls use
      stmt.declarations[0] = {
        type: 'VariableDeclarator',
        id: { type: 'Identifier', name: getDestructuredLocalName(decl.id) },
        init: requireCall(NEW_IMPORT_PACKAGE),
      };
    }
    return true;
  }

  return false;
}

/**
 * Wraps `module.exports = <config>` or `export default <config>` in Sherlo's withStorybook and adds
 * its require or import at the top. True when it wrapped one.
 */
export function wrapExportedConfig(body: any[]): boolean {
  for (const stmt of body) {
    const isCommonJsExport =
      stmt.type === 'ExpressionStatement' &&
      stmt.expression.type === 'AssignmentExpression' &&
      stmt.expression.operator === '=' &&
      isModuleExports(stmt.expression.left);

    if (isCommonJsExport && isConfigValue(stmt.expression.right)) {
      stmt.expression.right = withStorybookCall(stmt.expression.right);
      insertAfterImports(body, {
        type: 'VariableDeclaration',
        kind: 'const',
        declarations: [
          {
            type: 'VariableDeclarator',
            id: { type: 'Identifier', name: 'withStorybook' },
            init: requireCall(NEW_IMPORT_PACKAGE),
          },
        ],
      });
      return true;
    }

    if (stmt.type === 'ExportDefaultDeclaration' && isConfigValue(stmt.declaration)) {
      stmt.declaration = withStorybookCall(stmt.declaration);
      insertAfterImports(body, {
        type: 'ImportDeclaration',
        specifiers: [
          { type: 'ImportDefaultSpecifier', local: { type: 'Identifier', name: 'withStorybook' } },
        ],
        source: { type: 'StringLiteral', value: NEW_IMPORT_PACKAGE },
      });
      return true;
    }
  }

  return false;
}

/**
 * Adds the require or import under the file's own, so it reads as one of them and a comment heading
 * the file stays at its top.
 */
function insertAfterImports(body: any[], statement: any): void {
  let lastImport = -1;
  body.forEach((stmt, index) => {
    const isImport =
      stmt.type === 'ImportDeclaration' ||
      (stmt.type === 'VariableDeclaration' &&
        stmt.declarations?.some(
          (decl: any) =>
            decl.init?.type === 'CallExpression' && decl.init.callee?.name === 'require'
        ));
    if (isImport && lastImport === index - 1) lastImport = index;
  });

  body.splice(lastImport + 1, 0, statement);
}

/** A config value setup can wrap: anything but a function, which Metro calls itself. */
function isConfigValue(node: any): boolean {
  return (
    !!node &&
    ![
      'ArrowFunctionExpression',
      'FunctionExpression',
      'FunctionDeclaration',
      'ClassDeclaration',
    ].includes(node.type)
  );
}

function withStorybookCall(argument: any): any {
  return {
    type: 'CallExpression',
    callee: { type: 'Identifier', name: 'withStorybook' },
    arguments: [argument],
    optional: false,
  };
}

function requireCall(packageName: string): any {
  return {
    type: 'CallExpression',
    callee: { type: 'Identifier', name: 'require' },
    arguments: [{ type: 'StringLiteral', value: packageName }],
    optional: false,
  };
}

function isStorybookWithStorybookPath(value: unknown): boolean {
  return (
    typeof value === 'string' && /^@storybook\/react-native\/(?:metro\/)?withStorybook$/.test(value)
  );
}

function isStorybookRequireCall(node: any): boolean {
  if (!node || node.type !== 'CallExpression') return false;
  if (node.callee?.type !== 'Identifier' || node.callee.name !== 'require') return false;
  const arg = node.arguments?.[0];
  return (
    arg &&
    (arg.type === 'StringLiteral' || arg.type === 'Literal') &&
    isStorybookWithStorybookPath(arg.value)
  );
}

function getDestructuredLocalName(objectPattern: any): string {
  const withStorybookProperty = objectPattern.properties.find(
    (property: any) => property.key?.type === 'Identifier' && property.key.name === 'withStorybook'
  );

  return withStorybookProperty?.value?.type === 'Identifier'
    ? withStorybookProperty.value.name
    : 'withStorybook';
}
