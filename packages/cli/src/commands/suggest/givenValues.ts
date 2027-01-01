/**
 * WHICH VALUES THE SCENES GIVE, told by the name of the field alone - pure. A field is not known once
 * one scene gives it something the code does not write out.
 */
import type * as babel from '@babel/types';
import { walkNodes } from '../../helpers';
import {
  follow,
  type Found,
  keyOf,
  type Modules,
  walkFound,
} from '../../seams/sceneStructure/modules';
import { destructuredNames } from './emptyFields';
import type { ComparedField, ScreenGraph } from './screenGraph';

/** What is surely not one of the values the code compares: another kind of value, or none. */
const OTHER_KIND =
  /^(Null|Boolean)Literal$|^(Array|Object|Function|ArrowFunction)Expression$|^ObjectMethod$/;

/**
 * Answers with the values of a field the scenes never give it. A value is told only when the scenes
 * give the field another value of the same union or enum.
 */
export function makeNeverGiven(
  { resolve, routes, valueOf, sets }: ScreenGraph,
  modules: Modules
): (field: ComparedField) => { text: string; is: string }[] {
  const given = new Map<string, Set<string>>();
  const unknown = new Set<string>();
  let isAllUnknown = false;

  // The address of a scene gives these.
  for (const { addresses } of routes.values()) {
    for (const [, inFile, inCode] of addresses.join(' ').matchAll(/\[(?:\.{3})?(\w+)|:(\w+)/g)) {
      unknown.add(inFile ?? inCode);
    }
  }

  const give = (field: string, value: string) =>
    given.set(field, (given.get(field) ?? new Set()).add(value));
  const read = (field: string, found: Found): void => {
    const { node, ...where } = follow(found, modules);
    const inner = (next: babel.Node) => read(field, { ...where, node: next });
    if (node.type === 'ConditionalExpression') [node.consequent, node.alternate].forEach(inner);
    else if (node.type === 'LogicalExpression') [node.left, node.right].forEach(inner);
    else if (node.type === 'NumericLiteral') give(field, String(node.value));
    else if (node.type === 'TemplateLiteral' && node.expressions.length === 0) {
      give(field, node.quasis[0].value.cooked ?? '');
    } else {
      const value = valueOf(where.module.path, node);
      const isNothing = node.type === 'Identifier' && node.name === 'undefined';
      if (value !== undefined) give(field, value);
      else if (!OTHER_KIND.test(node.type) && !isNothing) unknown.add(field);
    }
  };

  for (const module of modules.values()) {
    const destructured = destructuredNames(module);
    for (const [local, { source, file }] of module.imports) {
      // What the app's own code makes, or a JSON file holds, is not read here.
      const isData = /^[a-z]/.test(local) && !/^use[A-Z]/.test(local);
      if (!file && isData && (source.endsWith('.json') || resolve(module.path, source))) {
        isAllUnknown = true;
      }
    }

    walkFound({ node: module.program, module }, (found) => {
      const { node } = found;
      const at = (value: babel.Node): Found => ({ ...found, node: value });
      if (/^TS(Type|Interface|Enum)/.test(node.type)) return false;
      if (node.type === 'ObjectExpression') {
        for (const property of node.properties) {
          if (property.type === 'SpreadElement') {
            const spread = follow(at(property.argument), modules);
            const isParameter =
              spread.node.type === 'Identifier' && spread.values?.has(spread.node.name);
            if (spread.node.type !== 'ObjectExpression' && !isParameter) isAllUnknown = true;
            continue;
          }
          const field = keyOf(property);
          if (field === undefined) isAllUnknown = true;
          else if (property.type === 'ObjectProperty') {
            const { value } = property;
            // A field passed on from a parameter is given where the function is called.
            if (value.type !== 'Identifier' || !destructured.has(value.name)) {
              read(field, at(value));
            }
          }
        }
      } else if (node.type === 'ObjectPattern') {
        for (const property of node.properties) {
          if (property.type === 'RestElement') continue;
          const field = keyOf(property);
          if (field && property.value.type === 'AssignmentPattern') {
            read(field, at(property.value.right));
          }
        }
      } else if (node.type === 'AssignmentExpression' && node.left.type === 'MemberExpression') {
        const { property, computed } = node.left;
        if (computed && property.type !== 'NumericLiteral') isAllUnknown = true;
        else if (property.type === 'Identifier') read(property.name, at(node.right));
      } else if (node.type === 'JSXSpreadAttribute') isAllUnknown = true;
      else if (node.type === 'JSXAttribute' && node.value) {
        const { value } = node;
        read(
          String(node.name.name),
          at(value.type === 'JSXExpressionContainer' ? value.expression : value)
        );
      }
      return undefined;
    });

    // `/order?status=paid`
    walkNodes(module.program, (node) => {
      const isTemplate = node.type === 'TemplateElement';
      const text = isTemplate ? node.value.raw : node.type === 'StringLiteral' ? node.value : '';
      for (const { 0: whole, 1: field, 2: value, index } of text.matchAll(/[?&](\w+)=([^&#]*)/g)) {
        const isCut = isTemplate && !node.tail && index + whole.length === text.length;
        if (isCut) unknown.add(field);
        else give(field, value);
      }
    });
  }

  return ({ name, values }) => {
    const known = given.get(name);
    if (!known || isAllUnknown || unknown.has(name)) return [];
    return values.flatMap(({ text, is }) =>
      is !== undefined &&
      !known.has(is) &&
      sets.some((set) => set.has(is) && [...known].some((other) => set.has(other)))
        ? [{ text, is }]
        : []
    );
  };
}
