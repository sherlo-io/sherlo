/**
 * WHAT CAN CHANGE HOW ONE FILE LOOKS - pure, from its code alone: what it opens, the values it
 * switches between, the conditions it draws by and the controls a person can use. They are
 * candidates: the code says they are there, not that each one is a look of its own.
 */
import type * as babel from '@babel/types';
import { walkNodes } from '../../helpers';
import type { ParsedFile } from '../../seams';
import { comparisonsOf, drawingConditions, isConstant, openPropOf } from './conditions';

type Place = {
  file: string;
  line: number;
  /** It is passed on from a prop: the component that gives the prop has it too. */
  isPassedOn?: true;
};
export type Opening = Place & {
  /** The tag or the call: `ConfirmDialog`, `Alert.alert`. */
  name: string;
  /** What its open prop is given: `isDeleteOpen`. */
  when?: string;
  title?: string;
  /** Only the tag's name says it opens. */
  byName?: true;
};
export type Switch = Place & {
  name: string;
  default: string;
  others: string[];
  /** It is also set to something the file does not write, such as a parameter. */
  hasUnwritten?: true;
};
export type Control = Place & {
  name: string;
  label?: string;
  handlers: string[];
  /** A button the code gives nothing to do. */
  hasNoHandler?: true;
};
export type State = Place & { when: string };

export type Looks = {
  opens: Opening[];
  switches: Switch[];
  states: State[];
  controls: Control[];
  /** The openings that are all a component of the file draws, with that component's name. */
  bases: Map<Opening, string>;
};

const OPENING_TAG =
  /(Modal|Dialog|Sheet|Drawer|Popover|Popup|Menu|Dropdown|Tabs|TabView|Accordion|Collapsible|Lightbox)$|^(dialog|details)$/;
const OPENING_CALL =
  /^(window\.)?(alert|confirm|prompt)$|^Alert\.(alert|prompt)$|^ActionSheetIOS\.show\w+$|^show\w*ActionSheet\w*$|\.(present|showModal)$/;
/** Events that are not something a person does to a control. */
const NOT_AN_ACTION =
  /^on(Layout|Load\w*|Error|\w*Scroll\w*|ContentSizeChange|Animation\w*|Transition\w*|ViewableItemsChanged|EndReached)$/;
const BUTTON_TAG = /^(button|Pressable|Touchable\w+|\w*Button)$/;
/** What makes a button do something with no handler of its own. */
const DOES_SOMETHING = ['href', 'to', 'asChild', 'form', 'formAction', 'disabled'];
const LABELS = [
  'aria-label',
  'accessibilityLabel',
  'title',
  'label',
  'text',
  'testID',
  'data-testid',
];

export function looksOf(
  { path: file, ast }: ParsedFile,
  text: string,
  textsOfType: (type: babel.Node) => string[] | undefined
): Looks {
  const sourceOf = (node: babel.Node): string =>
    text.slice(node.start!, node.end!).replace(/\s+/g, ' ').trim();
  const lineOf = (node: babel.Node): number => node.loc?.start.line ?? 1;
  const props = propNames(ast);
  const isProp = (node: babel.Node): boolean =>
    (node.type === 'Identifier' && props.has(node.name)) ||
    (node.type === 'MemberExpression' &&
      node.object.type === 'Identifier' &&
      node.object.name === 'props');
  const placeOf = (node: babel.Node, passed: babel.Node[] = []): Place => ({
    file,
    line: lineOf(node),
    ...(passed.length > 0 && passed.every(isProp) && { isPassedOn: true as const }),
  });

  const opens: Opening[] = [];
  const bases = new Map<Opening, string>();
  const roots = componentRoots(ast, sourceOf);
  const controls: Control[] = [];
  /** The tags whose parent already does something when they are pressed. */
  const answeredByParent = new Set<babel.Node>();

  walkNodes(ast, (node) => {
    if (node.type === 'CallExpression') {
      const name = sourceOf(node.callee);
      if (!OPENING_CALL.test(name)) return;
      const [first] = node.arguments;
      const title = first?.type === 'StringLiteral' ? first.value : undefined;
      opens.push({ name, ...(title && { title }), ...placeOf(node) });
      return;
    }
    if (node.type !== 'JSXElement') return;

    const tag = node.openingElement;
    const name = sourceOf(tag.name);
    const given = expressionsOf(tag);
    const handlers = [...given.keys()].filter((prop) => /^on[A-Z]/.test(prop));
    const label = LABELS.map((prop) => given.get(prop)).find(
      (value) => value?.type === 'StringLiteral'
    ) as babel.StringLiteral | undefined;
    const ownText = node.children
      .flatMap((child) =>
        child.type === 'JSXText' ? [child.value.replace(/\s+/g, ' ').trim()] : []
      )
      .find(Boolean);

    const openProp = openPropOf(tag);
    if (openProp || OPENING_TAG.test(name.replace(/\.Root$/, ''))) {
      const when = openProp && given.get(String(openProp.name.name));
      const opening: Opening = {
        name,
        ...(when ? { when: sourceOf(when) } : { byName: true as const }),
        ...(label && { title: label.value }),
        ...placeOf(node, when && [when]),
      };
      opens.push(opening);
      const component = roots.get(node);
      if (component) bases.set(opening, component);
    }

    const actions = handlers.filter((prop) => !NOT_AN_ACTION.test(prop));
    const isInert =
      BUTTON_TAG.test(name) &&
      handlers.length === 0 &&
      !answeredByParent.has(node) &&
      !DOES_SOMETHING.some((prop) => given.has(prop)) &&
      !tag.attributes.some((attribute) => attribute.type === 'JSXSpreadAttribute') &&
      !/submit|reset/.test(sourceOf(tag));
    if (actions.length > 0 || isInert) {
      const shown = ownText ?? label?.value;
      controls.push({
        name,
        ...(shown && { label: shown }),
        handlers: actions,
        ...(isInert && { hasNoHandler: true as const }),
        ...placeOf(
          node,
          actions.map((prop) => given.get(prop)!)
        ),
      });
    }
    if (handlers.length > 0 || /(Link|Trigger|Close)$/.test(name) || given.has('asChild')) {
      node.children.forEach((child) => answeredByParent.add(child));
    }
  });

  const states = new Map<string, State>();
  for (const { test, drawn } of drawingConditions(ast)) {
    const when = test ? sourceOf(test) : 'default';
    const at = test ?? drawn.find(Boolean);
    if (!states.has(when)) states.set(when, { when, ...placeOf(at ?? ast) });
  }

  return {
    opens,
    bases,
    switches: switchesOf(ast, sourceOf, textsOfType).map(({ node, ...rest }) => ({
      ...rest,
      ...placeOf(node),
    })),
    states: [...states.values()],
    controls,
  };
}

/** What a tag's props are given, by name; a prop with no value is given the prop itself. */
function expressionsOf(tag: babel.JSXOpeningElement): Map<string, babel.Node> {
  const given = new Map<string, babel.Node>();
  for (const attribute of tag.attributes) {
    if (attribute.type !== 'JSXAttribute') continue;
    const { value } = attribute;
    given.set(
      String(attribute.name.name),
      value?.type === 'JSXExpressionContainer' ? value.expression : (value ?? attribute)
    );
  }
  return given;
}

/** The names the file's functions take out of their props. */
function propNames(program: babel.Program): Set<string> {
  const names = new Set<string>();
  const addFrom = (pattern: babel.Node | null | undefined) => {
    if (pattern?.type !== 'ObjectPattern') return;
    for (const property of pattern.properties) {
      if (property.type !== 'ObjectProperty') continue;
      const local =
        property.value.type === 'AssignmentPattern' ? property.value.left : property.value;
      if (local.type === 'Identifier') names.add(local.name);
    }
  };
  walkNodes(program, (node) => {
    if (
      node.type === 'FunctionDeclaration' ||
      node.type === 'FunctionExpression' ||
      node.type === 'ArrowFunctionExpression'
    ) {
      addFrom(node.params[0]);
    } else if (
      node.type === 'VariableDeclarator' &&
      node.init?.type === 'Identifier' &&
      node.init.name === 'props'
    ) {
      addFrom(node.id);
    }
  });
  return names;
}

type FunctionNode =
  | babel.FunctionDeclaration
  | babel.FunctionExpression
  | babel.ArrowFunctionExpression;
const isFunction = (node: babel.Node): node is FunctionNode =>
  /^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/.test(node.type);

/** The one tag each component draws everything in, with the component's name. */
function componentRoots(
  program: babel.Program,
  sourceOf: (node: babel.Node) => string
): Map<babel.Node, string> {
  const names = new Map<babel.Node, string>();
  const roots = new Map<babel.Node, string>();
  walkNodes(program, (node) => {
    if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier') {
      let held: babel.Node | null | undefined = node.init;
      // `memo(forwardRef(() => ...))`
      while (held?.type === 'CallExpression') held = held.arguments[0];
      if (held && isFunction(held)) names.set(held, node.id.name);
    } else if (node.type === 'ExportDefaultDeclaration') names.set(node.declaration, 'default');
    if (!isFunction(node)) return;
    const own = node.type === 'FunctionDeclaration' ? node.id?.name : undefined;
    const name = own ?? names.get(node);
    if (!name || (!/^[A-Z]/.test(name) && name !== 'default')) return;

    const returned: babel.Node[] = node.body.type === 'BlockStatement' ? [] : [node.body];
    walkNodes(node.body, (inner) => {
      if (isFunction(inner)) return false;
      if (inner.type === 'ReturnStatement' && inner.argument) returned.push(inner.argument);
      return undefined;
    });
    const tags = returned.flatMap(tagsDrawn);
    const tagNames = tags.map((tag) =>
      tag.type === 'JSXElement' ? sourceOf(tag.openingElement.name) : undefined
    );
    // Two different tags are two looks.
    if (new Set(tagNames).size === 1) tags.forEach((tag) => roots.set(tag, name));
  });
  return roots;
}

/** The outermost tags an expression draws, one of them at a time. */
function tagsDrawn(node: babel.Node): babel.Node[] {
  if (node.type === 'JSXElement') return [node];
  if (node.type === 'ConditionalExpression') {
    return [node.consequent, node.alternate].flatMap(tagsDrawn);
  }
  if (node.type === 'LogicalExpression') return tagsDrawn(node.right);
  if (node.type === 'JSXExpressionContainer') return tagsDrawn(node.expression);
  if (node.type !== 'JSXFragment') return [];
  const drawn = node.children.filter((child) => child.type !== 'JSXText' || child.value.trim());
  return drawn.length === 1 ? tagsDrawn(drawn[0]) : [node];
}

/**
 * The `useState` and `useReducer` values that are set to something else somewhere in the file. Where
 * the file does not write what, the values of the declared type are told, or those it is compared to.
 */
function switchesOf(
  program: babel.Program,
  sourceOf: (node: babel.Node) => string,
  textsOfType: (type: babel.Node) => string[] | undefined
) {
  const found: {
    node: babel.VariableDeclarator;
    name: string;
    default: string;
    setter: string;
    /** The function it is declared in, where its setter can be used. */
    scope: babel.Node;
    /** What the setter is given; undefined when the file does not write it. */
    set: (string | undefined)[];
    type?: babel.Node;
    isReducer: boolean;
  }[] = [];
  const functions: babel.Node[] = [program];
  /** The nodes that are written like a name and are no use of it, or a use already read. */
  const passedOver = new Set<babel.Node | null | undefined>();

  walkNodes(program, (node) => {
    if (isFunction(node) || /^(Object|Class)Method$/.test(node.type)) functions.push(node);
  });
  const isIn = (inner: babel.Node, outer: babel.Node) =>
    inner.start! >= outer.start! && inner.end! <= outer.end!;
  const nearest = <Scoped>(
    scoped: Scoped[],
    scopeOf: (each: Scoped) => babel.Node,
    at: babel.Node
  ): Scoped | undefined =>
    scoped
      .filter((each) => isIn(at, scopeOf(each)))
      .sort((a, b) => scopeOf(b).start! - scopeOf(a).start!)[0];

  walkNodes(program, (node) => {
    if (node.type !== 'VariableDeclarator' || node.id.type !== 'ArrayPattern') return;
    if (node.init?.type !== 'CallExpression') return;
    const hook = /(?:^|\.)use(State|Reducer)$/.exec(sourceOf(node.init.callee))?.[1];
    const [value, setter] = node.id.elements;
    if (!hook || value?.type !== 'Identifier' || setter?.type !== 'Identifier') return;
    const initial = node.init.arguments[hook === 'State' ? 0 : 1];
    passedOver.add(setter);
    found.push({
      node,
      name: value.name,
      default: initial ? textOf(initial, sourceOf) : 'undefined',
      setter: setter.name,
      scope: nearest(functions, (each) => each, node) ?? program,
      set: [],
      type: (node.init.typeParameters as babel.TSTypeParameterInstantiation | undefined)?.params[0],
      isReducer: hook === 'Reducer',
    });
  });

  const setBy = (name: babel.Identifier) =>
    nearest(
      found.filter(({ setter }) => setter === name.name),
      ({ scope }) => scope,
      name
    );
  walkNodes(program, (node) => {
    if (node.type === 'MemberExpression' && !node.computed) passedOver.add(node.property);
    else if (node.type === 'ObjectProperty' && !node.computed) passedOver.add(node.key);
    else if (node.type === 'CallExpression' && node.callee.type === 'Identifier') {
      // The list a hook watches: `useEffect(() => ..., [setTab])`.
      const watched = /^use[A-Z]/.test(node.callee.name) ? node.arguments[1] : undefined;
      if (watched?.type === 'ArrayExpression') {
        watched.elements.forEach((each) => passedOver.add(each));
      }
      passedOver.add(node.callee);
      setBy(node.callee)?.set.push(...literalsOf(node.arguments[0], sourceOf));
    } else if (node.type === 'Identifier' && !passedOver.has(node)) {
      setBy(node)?.set.push(undefined);
    }
  });

  const { all } = comparisonsOf(program);
  const switches = found.flatMap(({ node, name, default: start, set, type, isReducer }) => {
    const written = set.filter((value): value is string => value !== undefined);
    const isBoolean = [start, ...written].some((value) => /^(true|false)$/.test(value));
    const others = new Set(written);
    let hasUnwritten = false;
    if (!isReducer && written.length < set.length) {
      const ofType = type
        ? textsOfType(type)
        : isBoolean && !/^(null|undefined)$/.test(start)
          ? ['true', 'false']
          : undefined;
      const compared = all.filter(({ field }) => field === name);
      const known = ofType ?? compared.map(({ value }) => textOf(value, sourceOf));
      known.forEach((value) => others.add(value));
      hasUnwritten = known.length === 0;
    }
    others.delete(start);
    if (others.size === 0 && !hasUnwritten) return [];
    return [
      {
        node,
        name,
        default: start,
        others: [...others],
        ...(hasUnwritten && { hasUnwritten: true as const }),
      },
    ];
  });
  // Those with values to draw come first.
  return switches.sort((a, b) => Number(a.others.length === 0) - Number(b.others.length === 0));
}

const textOf = (node: babel.Node, sourceOf: (node: babel.Node) => string): string =>
  node.type === 'StringLiteral' ? `'${node.value}'` : sourceOf(node);

/**
 * The values an expression can come to, as they are written, and undefined for one that is not; an
 * action is told by its type.
 */
function literalsOf(
  node: babel.Node | null | undefined,
  sourceOf: (node: babel.Node) => string
): (string | undefined)[] {
  if (!node) return ['undefined'];
  const inner = (next: babel.Node) => literalsOf(next, sourceOf);
  if (/^(String|Numeric|Boolean|Null)Literal$/.test(node.type)) return [textOf(node, sourceOf)];
  if (node.type === 'Identifier' && node.name === 'undefined') return ['undefined'];
  if (isConstant(node)) return [sourceOf(node)];
  if (node.type === 'UnaryExpression' && node.operator === '!') return ['true', 'false'];
  if (node.type === 'ConditionalExpression') {
    return [...inner(node.consequent), ...inner(node.alternate)];
  }
  if (node.type === 'ArrowFunctionExpression') return inner(node.body);
  if (node.type === 'ObjectExpression') {
    const type = node.properties.find(
      (property): property is babel.ObjectProperty =>
        property.type === 'ObjectProperty' &&
        property.key.type === 'Identifier' &&
        property.key.name === 'type'
    );
    return type ? inner(type.value) : [undefined];
  }
  return [undefined];
}
