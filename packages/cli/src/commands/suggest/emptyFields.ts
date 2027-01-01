/**
 * THE FIELDS OF SHARED FAKE DATA NO SCENE EVER FILLS - pure. A field that is `null`, `false`, 0, ""
 * or [] everywhere under `.sherlo/scenes` hides what the app draws when it is filled.
 *
 * Fields are told apart by name only, so one filled under the same name elsewhere is not listed.
 */
import type * as babel from '@babel/types';
import { walkNodes } from '../../helpers';
import {
  bare,
  follow,
  keyOf,
  lineOf,
  type Module,
  type Modules,
  sherloName,
} from '../../seams/sceneStructure/modules';
import { placeOf, SCENES_FOLDER } from '../../seams/sceneStructure/places';

export type EmptyField = { field: string; file: string; line: number; values: string[] };

export function emptyFields(modules: Modules): EmptyField[] {
  const empties = new Map<string, EmptyField>();
  const filled = new Set<string>();
  /** The constants something is added to, and the fields given a constant, by file and name. */
  const grown = new Set<string>();
  const constantOf: { field: string; constant: string }[] = [];

  for (const module of modules.values()) {
    const isShared =
      module.path.startsWith(SCENES_FOLDER) &&
      ['api', 'data', 'app'].includes(placeOf(module.path).kind);
    const options = ownOptions(module);
    const destructured = destructuredNames(module);

    walkNodes(module.program, (node) => {
      if (/^TS(Type|Interface)/.test(node.type)) return false;
      const changed = changedBy(node);
      if (changed) {
        const { target, value } = changed;
        if (!value || emptyValue(value, module, modules) === undefined) {
          const field = fieldOf(target);
          if (field) filled.add(field);
          else if (target.type === 'Identifier') grown.add(`${module.path} ${target.name}`);
        }
        return;
      }
      if (node.type !== 'ObjectExpression' && node.type !== 'ObjectPattern') return;
      for (const property of node.properties) {
        if (property.type === 'RestElement' || options.has(property)) continue;
        const field = keyOf(property);
        if (field === undefined) continue;
        const value = property.type === 'ObjectProperty' ? property.value : property;
        // A pattern gives a field a value only through a default.
        if (node.type === 'ObjectPattern' && value.type !== 'AssignmentPattern') continue;
        const written = value.type === 'AssignmentPattern' ? value.right : value;
        // A field passed on from a parameter is filled, or not, where the function is called.
        if (written.type === 'Identifier' && destructured.has(written.name)) continue;
        const empty = emptyValue(written, module, modules);
        if (empty === undefined) {
          filled.add(field);
          continue;
        }
        if (written.type === 'Identifier') {
          constantOf.push({ field, constant: `${module.path} ${written.name}` });
        }
        const known = empties.get(field);
        if (known) {
          if (!known.values.includes(empty)) known.values.push(empty);
        } else if (isShared) {
          empties.set(field, {
            field,
            file: module.path,
            line: lineOf(property),
            values: [empty],
          });
        }
      }
    });
  }
  for (const { field, constant } of constantOf) if (grown.has(constant)) filled.add(field);
  return [...empties.values()].filter(({ field }) => !filled.has(field));
}

/** What a statement changes: `order.note = value`, `order.refunds.push(refund)`, `order.count++`. */
function changedBy(node: babel.Node): { target: babel.Node; value?: babel.Node } | undefined {
  if (node.type === 'UpdateExpression') return { target: bare(node.argument) };
  if (node.type === 'AssignmentExpression') {
    const target = bare(node.left);
    // `order.refunds[0] = refund`
    if (target.type === 'MemberExpression' && target.computed) {
      return { target: bare(target.object) };
    }
    return { target, ...(node.operator === '=' && { value: node.right }) };
  }
  if (node.type !== 'CallExpression' || node.callee.type !== 'MemberExpression') return undefined;
  const { object, property } = node.callee;
  const isAdding = property.type === 'Identifier' && /^(push|unshift|splice)$/.test(property.name);
  return isAdding ? { target: bare(object) } : undefined;
}

const fieldOf = (node: babel.Node): string | undefined =>
  node.type === 'MemberExpression' && !node.computed && node.property.type === 'Identifier'
    ? node.property.name
    : undefined;

/** How an empty value is written, or undefined when it is not one. */
function emptyValue(node: babel.Node, module: Module, modules: Modules): string | undefined {
  const value = follow({ node: bare(node), module }, modules).node;
  if (value.type === 'NullLiteral') return 'null';
  if (value.type === 'BooleanLiteral' && !value.value) return 'false';
  if (value.type === 'NumericLiteral' && value.value === 0) return '0';
  if (value.type === 'StringLiteral' && value.value === '') return '""';
  if (value.type === 'ArrayExpression' && value.elements.length === 0) return '[]';
  return undefined;
}

/** The options of Sherlo's own functions, such as `mockRequest({ status: 0 })`: not data. */
function ownOptions(module: Module): Set<babel.Node> {
  const options = new Set<babel.Node>();
  walkNodes(module.program, (node) => {
    if (node.type !== 'CallExpression' || !sherloName(node.callee, module)) return;
    for (const argument of node.arguments) {
      if (argument.type === 'ObjectExpression') argument.properties.forEach((p) => options.add(p));
    }
  });
  return options;
}

/** The names a file takes out of an object under the name they have there. */
export function destructuredNames(module: Module): Set<string> {
  const names = new Set<string>();
  walkNodes(module.program, (node) => {
    if (node.type !== 'ObjectPattern') return;
    for (const property of node.properties) {
      if (property.type !== 'ObjectProperty') continue;
      const { value } = property;
      const local = value.type === 'AssignmentPattern' ? value.left : value;
      // Only a field that keeps its name is followed to the calls.
      if (local.type === 'Identifier' && local.name === keyOf(property as babel.ObjectProperty)) {
        names.add(local.name);
      }
    }
  });
  return names;
}
