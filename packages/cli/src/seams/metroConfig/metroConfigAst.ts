/**
 * THE AST EDITS THAT WIRE A METRO CONFIG FOR SHERLO, used by ./writeMetroConfigUpdate: point
 * Storybook's withStorybook at Sherlo's, or wrap the exported config in it.
 */
import { NEW_IMPORT_PACKAGE, STORYBOOK_WITH_STORYBOOK_PATH_RE } from "./constants";
import { exportedValueSlotOf, isFunctionNode, isModuleSource } from "./readMetroConfigCode";

/** Points Storybook's withStorybook require or import at Sherlo's package. True when it found one. */
export function repointStorybookRequire(body: any[]): boolean {
  for (const stmt of body) {
    if (isModuleSource(stmt, isStorybookWithStorybookPath)) {
      stmt.source = { type: "StringLiteral", value: NEW_IMPORT_PACKAGE };
      return true;
    }

    if (stmt.type !== "VariableDeclaration" || stmt.declarations?.length !== 1) continue;

    const decl = stmt.declarations[0];
    if (!isModuleSource(decl.init, isStorybookWithStorybookPath)) continue;

    decl.init.arguments[0] = { type: "StringLiteral", value: NEW_IMPORT_PACKAGE };
    // Handle destructured: const { withStorybook } = require(...) or
    // const { withStorybook: sb } = require(...)
    if (decl.id && decl.id.type === "ObjectPattern") {
      // Replace with a simple identifier binding, under the name the developer's calls use
      stmt.declarations[0] = {
        type: "VariableDeclarator",
        id: { type: "Identifier", name: getDestructuredLocalName(decl.id) },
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
    const slot = exportedValueSlotOf(stmt);
    if (!slot || !isConfigValue(slot.owner[slot.field])) continue;

    slot.owner[slot.field] = withStorybookCall(slot.owner[slot.field]);
    if (stmt.type === "ExportDefaultDeclaration") {
      insertAfterImports(body, {
        type: "ImportDeclaration",
        specifiers: [
          { type: "ImportDefaultSpecifier", local: { type: "Identifier", name: "withStorybook" } },
        ],
        source: { type: "StringLiteral", value: NEW_IMPORT_PACKAGE },
      });
    } else {
      insertAfterImports(body, {
        type: "VariableDeclaration",
        kind: "const",
        declarations: [
          {
            type: "VariableDeclarator",
            id: { type: "Identifier", name: "withStorybook" },
            init: requireCall(NEW_IMPORT_PACKAGE),
          },
        ],
      });
    }
    return true;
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
      isModuleSource(stmt, () => true) ||
      (stmt.type === "VariableDeclaration" &&
        stmt.declarations?.some((decl: any) => isModuleSource(decl.init, () => true)));
    if (isImport && lastImport === index - 1) lastImport = index;
  });

  body.splice(lastImport + 1, 0, statement);
}

/** A config value setup can wrap: anything but a function, which Metro calls itself. */
function isConfigValue(node: any): boolean {
  return !!node && !isFunctionNode(node) && node.type !== "ClassDeclaration";
}

function withStorybookCall(argument: any): any {
  return {
    type: "CallExpression",
    callee: { type: "Identifier", name: "withStorybook" },
    arguments: [argument],
    optional: false,
  };
}

function requireCall(packageName: string): any {
  return {
    type: "CallExpression",
    callee: { type: "Identifier", name: "require" },
    arguments: [{ type: "StringLiteral", value: packageName }],
    optional: false,
  };
}

function isStorybookWithStorybookPath(value: unknown): boolean {
  return typeof value === "string" && STORYBOOK_WITH_STORYBOOK_PATH_RE.test(value);
}

function getDestructuredLocalName(objectPattern: any): string {
  const withStorybookProperty = objectPattern.properties.find(
    (property: any) => property.key?.type === "Identifier" && property.key.name === "withStorybook",
  );

  return withStorybookProperty?.value?.type === "Identifier"
    ? withStorybookProperty.value.name
    : "withStorybook";
}
