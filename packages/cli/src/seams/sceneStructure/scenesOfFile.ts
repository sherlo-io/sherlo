/** The scenes a scenes file writes out, and what is wrong with how it writes them. */
import type * as babel from '@babel/types';
import {
  bare,
  type Found,
  follow,
  keyOf,
  leadsOutOfSight,
  lineOf,
  type Module,
  type Modules,
  propertyOf,
} from './modules';

export type WrittenScene = {
  name: string;
  line: number;
  /** As the file writes it: an object, or what builds one. */
  value: babel.Node;
  /** The scene itself, behind a helper or a constant. */
  scene: Found;
  /**
   * A scene that opens a command or its own html has no app behind it. What a scene shows is
   * `unknown` when it is built by an import the check cannot follow.
   */
  shows: 'app' | 'terminal' | 'html' | 'unknown';
};

export type ScenesOfFile = {
  scenes: WrittenScene[];
  /** What the file writes in place of scenes: a spread, or a list built elsewhere. */
  notWrittenOut: { line: number; what: string }[];
};

export function scenesOfFile(module: Module, modules: Modules): ScenesOfFile {
  const call = module.defaultExport && follow({ node: module.defaultExport, module }, modules).node;
  const file = call?.type === 'CallExpression' ? call.arguments[0] : undefined;
  const list = file && propertyOf(bare(file), 'scenes');
  const written = list && bare(list);
  if (written?.type !== 'ObjectExpression') {
    const line = call ? lineOf(call) : 1;
    return {
      scenes: [],
      notWrittenOut: [
        {
          line,
          what: 'The file does not write its scenes out: export default scenes({ scenes: { ... } }).',
        },
      ],
    };
  }

  const found: ScenesOfFile = { scenes: [], notWrittenOut: [] };
  for (const property of written.properties) {
    const line = lineOf(property);
    const name = keyOf(property);
    if (property.type !== 'ObjectProperty' || name === undefined) {
      found.notWrittenOut.push({
        line,
        what: 'The list of scenes holds something other than a named scene.',
      });
      continue;
    }
    const value = bare(property.value);
    const scene = follow({ node: value, module }, modules);
    found.scenes.push({ name, line, value, scene, shows: whatItShows(scene, modules) });
  }
  return found;
}

function whatItShows(scene: Found, modules: Modules): WrittenScene['shows'] {
  const open = openOf(scene, modules);
  if (open === 'unknown') return open;
  if (open && propertyOf(open, 'terminal')) return 'terminal';
  return open && propertyOf(open, 'html') ? 'html' : 'app';
}

/** What the scene opens, also when it comes from an object spread into the scene. */
function openOf({ node, module }: Found, modules: Modules): babel.Node | 'unknown' | undefined {
  if (node.type !== 'ObjectExpression') {
    return leadsOutOfSight({ node, module }, modules) ? 'unknown' : undefined;
  }
  const own = propertyOf(node, 'open');
  if (own) return follow({ node: own, module }, modules).node;
  for (const property of node.properties) {
    if (property.type !== 'SpreadElement') continue;
    const spread = openOf(follow({ node: property.argument, module }, modules), modules);
    if (spread) return spread;
  }
  return undefined;
}
