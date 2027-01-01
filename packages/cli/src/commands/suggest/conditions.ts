/** The conditions that change what a component draws - pure, from one parsed file. */
import type * as babel from '@babel/types';
import { bareExpression } from '../../../../scenes/src/differences';
import { walkNodes } from '../../helpers';

type Condition = {
  /** What is asked; absent for the `default` of a `switch`. */
  test?: babel.Node;
  /** What is drawn by the answer. */
  drawn: (babel.Node | null | undefined)[];
  line: number;
};

/** `order.status === 'paid'`: the field is `status`, the value is a string or `Enum.Member`. */
export type Comparison = { field: string; value: babel.Node; line: number };

/** A prop that opens what it is given to. */
export const OPEN_PROP =
  /^(is|are|default)?-?(open|opened|visible|shown|expanded|presented)$|^is\w+(Open|Visible|Shown|Expanded)$/i;

/** Whether any of it draws something: an empty fragment does not. */
export function draws(nodes: unknown): boolean {
  let found = false;
  walkNodes(nodes, (node) => {
    if (found) return false;
    if (node.type === 'JSXElement') found = true;
    if (node.type === 'JSXFragment') {
      found = node.children.some((child) => child.type !== 'JSXText' || child.value.trim() !== '');
    }
  });
  return found;
}

/** Every condition with a drawn branch, in the order written. */
export function drawingConditions(program: babel.Program): Condition[] {
  const conditions: Condition[] = [];
  walkNodes(program, (node) => {
    const line = node.loc?.start.line ?? 1;
    const add = (test: babel.Node | undefined, drawn: Condition['drawn']) => {
      if (draws(drawn)) conditions.push({ test, drawn, line });
    };
    if (node.type === 'ConditionalExpression' || node.type === 'IfStatement') {
      add(node.test, [node.consequent, node.alternate]);
    } else if (node.type === 'LogicalExpression') add(node.left, [node.right]);
    else if (node.type === 'SwitchCase') add(node.test ?? undefined, node.consequent);
  });
  return conditions;
}

/** The expression a tag's open-like prop is given, when it is not written out. */
export function openPropOf(tag: babel.JSXOpeningElement): babel.JSXAttribute | undefined {
  return tag.attributes.find((attribute): attribute is babel.JSXAttribute => {
    if (attribute.type !== 'JSXAttribute' || !OPEN_PROP.test(String(attribute.name.name))) {
      return false;
    }
    const { value } = attribute;
    return (
      value?.type === 'JSXExpressionContainer' &&
      !/Literal$|^JSXEmptyExpression$/.test(value.expression.type)
    );
  });
}

/** The comparisons of a file: `drawn` decide what is drawn or opened, `all` are every one. */
export function comparisonsOf(program: babel.Program): { drawn: Comparison[]; all: Comparison[] } {
  /** What a constant is set to, and the field a renamed one is taken from. */
  const constants = new Map<string, babel.Node>();
  const renamed = new Map<string, string>();
  const drawnSwitches: babel.SwitchStatement[] = [];
  const openProps: babel.Node[] = [];
  walkNodes(program, (node) => {
    if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier' && node.init) {
      constants.set(node.id.name, node.init);
    } else if (node.type === 'ObjectPattern') {
      for (const property of node.properties) {
        if (property.type !== 'ObjectProperty' || property.key.type !== 'Identifier') continue;
        const { value } = property;
        const local = value.type === 'AssignmentPattern' ? value.left : value;
        if (local.type === 'Identifier') renamed.set(local.name, property.key.name);
      }
    } else if (node.type === 'SwitchStatement' && draws(node.cases)) drawnSwitches.push(node);
    else if (node.type === 'JSXOpeningElement') {
      const prop = openPropOf(node);
      if (prop) openProps.push(prop);
    }
  });

  const fieldOf = (given: babel.Node): string | undefined => {
    const node = bareExpression(given) as babel.Node;
    if (node.type === 'LogicalExpression') return fieldOf(node.left);
    if (node.type === 'Identifier') {
      const held = constants.get(node.name);
      return renamed.get(node.name) ?? (held && memberName(held)) ?? node.name;
    }
    return memberName(node);
  };
  const compared = (one: babel.Node, other: babel.Node): Comparison[] => {
    const isOther = other.type === 'StringLiteral' || (isConstant(other) && !isConstant(one));
    const [value, asked] = isOther ? [other, one] : [one, other];
    if (value.type !== 'StringLiteral' && !isConstant(value)) return [];
    // `Platform.OS` is the device's, not something a scene gives.
    const field = isConstant(asked) ? undefined : fieldOf(asked);
    return field ? [{ field, value, line: value.loc?.start.line ?? 1 }] : [];
  };
  const comparedBy = (node: babel.Node): Comparison[] => {
    if (node.type === 'BinaryExpression' && /^[!=]==?$/.test(node.operator)) {
      return compared(node.left, node.right);
    }
    if (node.type === 'SwitchStatement') {
      return node.cases.flatMap(({ test }) => (test ? compared(node.discriminant, test) : []));
    }
    // `['paid', 'sent'].includes(status)`
    if (node.type !== 'CallExpression' || node.callee.type !== 'MemberExpression') return [];
    const { object, property } = node.callee;
    const [asked] = node.arguments;
    if (object.type !== 'ArrayExpression' || !asked) return [];
    if (property.type !== 'Identifier' || property.name !== 'includes') return [];
    return object.elements.flatMap((element) => (element ? compared(asked, element) : []));
  };

  const all: Comparison[] = [];
  walkNodes(program, (node) => void all.push(...comparedBy(node)));

  const drawn = drawnSwitches.flatMap(comparedBy);
  const seen = new Set<unknown>();
  const read = (test: babel.Node | undefined) =>
    walkNodes(test, (node) => {
      if (seen.has(node) || node.type.endsWith('FunctionExpression')) return false;
      seen.add(node);
      drawn.push(...comparedBy(node));
      if (node.type === 'Identifier') read(constants.get(node.name));
      if (/^(Optional)?MemberExpression$/.test(node.type)) {
        const { object, property, computed } = node as babel.MemberExpression;
        read(object);
        if (computed) read(property);
        return false;
      }
      return undefined;
    });
  for (const { test } of drawingConditions(program)) read(test);
  openProps.forEach(read);
  return { drawn, all };
}

/** `Status.Paid`: a member of something named like a type. */
export const isConstant = (
  node: babel.Node
): node is babel.MemberExpression & { object: babel.Identifier; property: babel.Identifier } =>
  node.type === 'MemberExpression' &&
  !node.computed &&
  node.object.type === 'Identifier' &&
  /^[A-Z]/.test(node.object.name) &&
  node.property.type === 'Identifier';

function memberName(node: babel.Node): string | undefined {
  const { type, computed, property } = node as babel.MemberExpression;
  const isNamed = /^(Optional)?MemberExpression$/.test(type) && !computed;
  return isNamed && property.type === 'Identifier' ? property.name : undefined;
}
