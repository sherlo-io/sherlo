/** The scenes the project already has, read from its scenes files - pure. */
import { SCENE_FILE_ENDINGS, sceneIdOf } from '../../../../scenes/src/ids';
import { walkNodes } from '../../helpers';
import { NOT_APP_CODE, type SourceFile } from '../../seams';
import {
  bare,
  follow,
  type Found,
  type Modules,
  propertyOf,
  readModules,
} from '../../seams/sceneStructure/modules';
import { SCENES_FOLDER } from '../../seams/sceneStructure/places';
import { scenesOfFile } from '../../seams/sceneStructure/scenesOfFile';

export type WrittenScene = {
  id: string;
  file: string;
  line: number;
  /** The address it opens, `/` when it only starts the app; `*` is a part only the run knows. */
  open?: string;
  hasPlay: boolean;
  /** The words of its `play` and `ready`. */
  words: string[];
};

export const isScenesFile = (file: string): boolean =>
  SCENE_FILE_ENDINGS.some((ending) => file.endsWith(ending));

export type WrittenScenes = ReturnType<typeof writtenScenes>;

export function writtenScenes(files: SourceFile[], tsconfig?: string) {
  const { modules } = readModules(
    files.filter(
      ({ path }) => !NOT_APP_CODE.test(path) && (path.includes(SCENES_FOLDER) || isScenesFile(path))
    ),
    tsconfig
  );
  const scenes: WrittenScene[] = [];
  /** The files some scenes of which cannot be listed from the code. */
  const notWrittenOut: string[] = [];
  for (const module of modules.values()) {
    if (!isScenesFile(module.path)) continue;
    const found = scenesOfFile(module, modules);
    if (found.notWrittenOut.length > 0) notWrittenOut.push(module.path);
    for (const { name, line, scene, shows } of found.scenes) {
      const open = shows === 'app' ? given(scene, 'open', modules) : undefined;
      const play = given(scene, 'play', modules);
      const ready = given(scene, 'ready', modules);
      scenes.push({
        id: sceneIdOf(module.path, name),
        file: module.path,
        line,
        ...(shows === 'app' && { open: open ? textOf(open, modules) : '/' }),
        hasPlay: play !== undefined,
        words: [play, ready].flatMap((part) => (part ? wordsIn(part, modules) : [])),
      });
    }
  }
  return { scenes, notWrittenOut, modules };
}

/** What a scene gives under `name`, also when an object spread into the scene gives it. */
function given({ node, module }: Found, name: string, modules: Modules): Found | undefined {
  if (node.type !== 'ObjectExpression') return undefined;
  const own = propertyOf(node, name);
  if (own) return follow({ node: own, module }, modules);
  for (const property of node.properties) {
    if (property.type !== 'SpreadElement') continue;
    const spread = given(follow({ node: property.argument, module }, modules), name, modules);
    if (spread) return spread;
  }
  return undefined;
}

function textOf(found: Found, modules: Modules): string {
  const { node, module } = follow(found, modules);
  const part = (inner: Found['node']) => textOf({ node: inner, module }, modules);
  if (node.type === 'StringLiteral') return node.value;
  if (node.type === 'NumericLiteral') return String(node.value);
  if (node.type === 'TemplateLiteral') {
    return node.quasis
      .map((quasi, at) => {
        const expression = node.expressions[at];
        return (quasi.value.cooked ?? '') + (expression ? part(expression) : '');
      })
      .join('');
  }
  if (node.type === 'BinaryExpression' && node.operator === '+') {
    return part(node.left) + part(node.right);
  }
  return '*';
}

/** The strings of an expression, and of what it names in the scenes folder. */
function wordsIn(found: Found, modules: Modules, depth = 0): string[] {
  const words: string[] = [];
  walkNodes(found.node, (node) => {
    if (node.type === 'StringLiteral') words.push(node.value);
    if (depth >= 3 || (node.type !== 'Identifier' && node.type !== 'CallExpression')) return;
    const named = follow({ node, module: found.module }, modules);
    if (named.node !== bare(node)) words.push(...wordsIn(named, modules, depth + 1));
  });
  return words;
}
