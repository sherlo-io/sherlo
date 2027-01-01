/** What is worth saying about the scenes folder, and stops nothing. */
import type * as babel from '@babel/types';
import { walkNodes } from '../../helpers';
import { readTsconfig } from '../componentGaps';
import {
  bare,
  filesBehind,
  type Found,
  follow,
  keyOf,
  lineOf,
  type Module,
  type Modules,
  propertyOf,
  sherloName,
} from './modules';
import { placeOf } from './places';
import { APP, layerOf, PERSON } from './scenesFileRules';
import type { ScenesOfFile, WrittenScene } from './scenesOfFile';

/** Scenes of one file that differ in nothing but what they wait for: one picture, drawn twice. */
export function sameSceneNotes(module: Module, { scenes }: ScenesOfFile): string[] {
  const seen = new Map<string, string>();
  return scenes.flatMap(({ name, value, shows }) => {
    if (shows !== 'app' || value.type !== 'ObjectExpression') return [];
    const written = value.properties
      .filter((property) => keyOf(property) !== 'ready')
      .map((property) => textOf(property, module))
      .sort()
      .join();
    const first = seen.get(written);
    if (first === undefined) {
      seen.set(written, name);
      return [];
    }
    return [`${module.path}: scenes ${first} and ${name} show the same thing. Delete one of them.`];
  });
}

/** Scenes that start from the app and do not say who uses it. */
export function noPersonNotes(module: Module, { scenes }: ScenesOfFile): string[] {
  const names = scenes.flatMap(({ name, value, shows }) => {
    const given = propertyOf(value, 'given');
    const list = given && bare(given);
    if (shows !== 'app' || list?.type !== 'ArrayExpression') return [];
    const layers = list.elements.map((entry) => entry && layerOf(entry, module));
    const mayHavePerson = layers.includes(PERSON) || layers.includes('unknown');
    return layers.includes(APP) && !mayHavePerson ? [name] : [];
  });
  return names.length === 0
    ? []
    : [
        `${module.path}: no person in ${names.join(', ')}. ` +
          'If the app has a login, add signedIn() or signedOutUser() after appMocks.',
      ];
}

/** Scenes drawn while requests still run, with no comment that says why. */
export function notIdleNotes(module: Module, { scenes }: ScenesOfFile, modules: Modules): string[] {
  const names = scenes
    .filter(
      (written) =>
        written.shows !== 'terminal' &&
        readysOf(written, modules).some((ready) => {
          const rule = follow(ready, modules);
          const idle = propertyOf(rule.node, 'requestsIdle');
          if (idle?.type !== 'BooleanLiteral' || idle.value) return false;
          return !(
            hasComment(rule.module, lineOf(idle)) ||
            hasComment(ready.module, lineOf(ready.node)) ||
            hasComment(module, written.line)
          );
        })
    )
    .map(({ name }) => name);
  return names.length === 0
    ? []
    : [
        `${module.path}: requestsIdle: false with no reason in ${names.join(', ')}. ` +
          'Say in a comment beside it which request never ends.',
      ];
}

/** What a scene waits for: its own `ready`, and the one of each step of its `play`. */
function readysOf({ scene }: WrittenScene, modules: Modules): Found[] {
  const readyIn = (found: Found): Found[] => {
    const ready = propertyOf(found.node, 'ready');
    return ready ? [{ ...found, node: ready }] : [];
  };
  const play = propertyOf(scene.node, 'play');
  const steps = play && follow({ ...scene, node: play }, modules);
  const written = steps?.node.type === 'ArrayExpression' ? steps.node.elements : [];
  return [
    ...readyIn(scene),
    ...written.flatMap((step) =>
      step && steps ? readyIn(follow({ ...steps, node: step }, modules)) : []
    ),
  ];
}

/** A comment on the line, or one that stands alone on the line above it. */
function hasComment({ comments, text }: Module, line: number): boolean {
  const lines = text.split('\n');
  return comments.some(({ loc }) => {
    if (!loc) return false;
    if (loc.start.line <= line && line <= loc.end.line) return true;
    const isAlone = lines[loc.start.line - 1].slice(0, loc.start.column).trim() === '';
    return isAlone && loc.end.line === line - 1;
  });
}

/** Two data files that answer the same request: the later one in `given` wins, unseen. */
export function sameRequestNotes(modules: Modules): string[] {
  const filesOf = new Map<string, Set<string>>();
  for (const module of modules.values()) {
    if (placeOf(module.path).kind !== 'data') continue;
    walkNodes(module.program, (node) => {
      const request = node.type === 'CallExpression' ? requestOf(node, module) : undefined;
      if (request === undefined) return;
      filesOf.set(request, (filesOf.get(request) ?? new Set()).add(module.path));
    });
  }
  return [...filesOf].flatMap(([request, files]) =>
    files.size > 1 ? [`${[...files].join(' and ')} both mock ${request}. Keep it in one file.`] : []
  );
}

/** The request a mock answers, when it is written out whole. */
function requestOf(call: babel.CallExpression, module: Module): string | undefined {
  const [first] = call.arguments;
  if (!first) return undefined;
  const matcher = bare(first);

  const callee = bare(call.callee);
  const from = callee.type === 'Identifier' ? module.imports.get(callee.name)?.file : undefined;
  if (from !== undefined && placeOf(from).kind === 'api') {
    return matcher.type === 'StringLiteral' ? matcher.value : undefined;
  }

  if (sherloName(callee, module) !== 'mockRequest') return undefined;
  if (matcher.type === 'StringLiteral') return matcher.value;
  if (matcher.type !== 'ObjectExpression') return undefined;
  const parts = ['method', 'url', 'operationName'].map((key) => propertyOf(matcher, key));
  const written = parts.filter((part) => part !== undefined);
  // Any other key narrows the request, and a computed value may be a different one in each file.
  const isWhole =
    written.length === matcher.properties.length &&
    written.every((part) => part.type === 'StringLiteral');
  return isWhole ? written.map((part) => textOf(part, module)).join(' ') : undefined;
}

/** Mocks that were written and never listed in a scene. */
export function unusedExportNotes(modules: Modules): string[] {
  const used = new Set<string>();
  for (const { sources } of modules.values()) {
    for (const source of sources) {
      for (const file of filesBehind(source, modules)) {
        for (const name of source.names) used.add(`${file}#${name}`);
      }
    }
  }
  return [...modules.values()].flatMap((module) => {
    const { kind, misplaced } = placeOf(module.path);
    const holdsMocks = kind === 'api' || kind === 'data' || kind === 'app' || kind === 'screen';
    if (!holdsMocks || misplaced) return [];
    const unused = [...module.exported].flatMap(([name, local]) => {
      if (!module.declared.has(local)) return [];
      const isUsed =
        used.has(`${module.path}#${name}`) ||
        used.has(`${module.path}#*`) ||
        module.text.split(new RegExp(`\\b${local}\\b`)).length > 2;
      return isUsed ? [] : [name];
    });
    return unused.length === 0
      ? []
      : [
          `${module.path}: no file of .sherlo/scenes uses ${unused.join(', ')}. Delete what is not needed.`,
        ];
  });
}

export function outsideNotes(scenesFiles: string[]): string[] {
  if (scenesFiles.length === 0) return [];
  const more = scenesFiles.length > 3 ? ` and ${scenesFiles.length - 3} more` : '';
  return [
    `Scenes files outside .sherlo/scenes are not checked: ${scenesFiles.slice(0, 3).join(', ')}${more}.`,
  ];
}

/** TypeScript's own wildcards skip folders that start with a dot, so `.sherlo` has to be named. */
export function tsconfigNotes(tsconfig: string | undefined): string[] {
  const config = tsconfig === undefined ? undefined : readTsconfig(tsconfig);
  if (!config) return [];
  const isNamed = Array.isArray(config.include)
    ? config.include.some((entry) => typeof entry !== 'string' || entry.includes('.sherlo'))
    : ['extends', 'files', 'references'].some((key) => key in config);
  return isNamed
    ? []
    : [
        'tsconfig.json does not cover the scenes. Add ".sherlo/**/*.ts" to its "include", and ' +
          '".sherlo/**/*.tsx" for .tsx scenes, so their types are checked.',
      ];
}

const textOf = (node: babel.Node, module: Module): string =>
  module.text.slice(node.start ?? 0, node.end ?? 0).replace(/\s+/g, ' ');
