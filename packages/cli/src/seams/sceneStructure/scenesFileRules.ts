/** The rules of one scenes file: only scenes, each written out, its `given` in the fixed order. */
import type * as babel from '@babel/types';
import { differenceNameOf } from '../../../../scenes/src/differences';
import { isPascalCase, NOT_PASCAL_CASE } from '../../../../scenes/src/refusals';
import { walkNodes } from '../../helpers';
import {
  bare,
  follow,
  isOutOfSight,
  leadsOutOfSight,
  lineOf,
  mocksIn,
  type Module,
  type Modules,
  propertyOf,
  sherloName,
} from './modules';
import { placeOf } from './places';
import type { ScenesOfFile, WrittenScene } from './scenesOfFile';
import type { Report } from './types';

/** Where each of Sherlo's functions that fake something goes instead of scenes and steps. */
const MOCK_CALLS: Record<string, string> = {
  mockRequest: 'Move it to data/<thing>.mocks.ts as with<Thing>() or <thing>Failed().',
  mock:
    'Put the call in the appMocks list in app.mocks.ts when the whole app needs it, or move it to ' +
    'data/<thing>.mocks.ts.',
  browserStorage:
    'Move it to signedIn() in app.mocks.ts when it says who is signed in, or to data/<thing>.mocks.ts.',
  startState:
    'Move it to signedIn() in app.mocks.ts when it says who is signed in, or to data/<thing>.mocks.ts.',
  startServer: 'Put the call in the appMocks list in app.mocks.ts.',
};

const WRITE_IT_OUT = 'Write the scene out here: open, given, play and ready.';

export function checkScenesFile(
  module: Module,
  { scenes, notWrittenOut }: ScenesOfFile,
  { modules, hasAppMocks }: { modules: Modules; hasAppMocks: boolean },
  report: Report
): void {
  for (const { line, what } of notWrittenOut) report(line, what, WRITE_IT_OUT);

  checkMockCalls(module, 'a scenes file', report);

  for (const scene of scenes) {
    const reportScene: Report = (line, what, fix) =>
      report(line, `Scene ${scene.name} ${what}`, fix);
    if (!isPascalCase(scene.name)) {
      reportScene(scene.line, `${NOT_PASCAL_CASE}.`, 'Rename the scene.');
    }
    if (scene.shows === 'app') {
      const isWrittenOut = checkWrittenOut(scene, reportScene);
      if (!isWrittenOut) continue;
      checkGiven(scene, module, { modules, hasAppMocks }, reportScene);
    }
    checkReady(scene, modules, reportScene);
  }
}

/** Refuses Sherlo's functions that fake something in a file that holds no mocks. */
export function checkMockCalls(module: Module, file: string, report: Report): void {
  walkNodes(module.program, (node) => {
    if (node.type !== 'CallExpression') return;
    const name = sherloName(node.callee, module)?.split('.')[0];
    if (name !== undefined && Object.prototype.hasOwnProperty.call(MOCK_CALLS, name)) {
      report(lineOf(node), `${name}() is called in ${file}.`, MOCK_CALLS[name]);
    }
  });
}

/** False when the scene is not an object written in place, so its parts cannot be checked. */
function checkWrittenOut({ value, line }: WrittenScene, report: Report): boolean {
  if (value.type !== 'ObjectExpression') {
    report(line, 'is built somewhere else.', WRITE_IT_OUT);
    return false;
  }
  const spread = value.properties.find((property) => property.type === 'SpreadElement');
  if (spread) report(lineOf(spread), 'is built with a spread.', WRITE_IT_OUT);
  return !spread;
}

/* ========================================================================== */
/* given                                                                      */
/* ========================================================================== */

/** The layers of `given`, in the order they are listed. */
const LAYERS = [
  'appMocks',
  'the person',
  'the mocks of the screen',
  'the data that differs',
  'the clock and the phone settings',
];
export const [APP, PERSON, SCREEN, DATA, SETTINGS] = LAYERS.keys();

const GIVEN_ORDER =
  'List them in this order: appMocks, signedIn() or signedOutUser(), the mocks of the screen, ' +
  'the data that differs, then mockClock() and phone settings.';

function checkGiven(
  { value, line }: WrittenScene,
  module: Module,
  { modules, hasAppMocks }: { modules: Modules; hasAppMocks: boolean },
  report: Report
): void {
  const written = propertyOf(value, 'given');
  const given = written && bare(written);
  if (!given || (given.type === 'ArrayExpression' && given.elements.length === 0)) {
    if (hasAppMocks) report(line, 'has no given.', 'Add given, starting with appMocks.');
    return;
  }
  if (given.type !== 'ArrayExpression') {
    report(lineOf(given), 'does not write its given out.', `Write a list here. ${GIVEN_ORDER}`);
    return;
  }

  let highest = -1;
  const answers: string[] = [];
  for (const entry of given.elements) {
    if (!entry) continue;
    const text = module.text.slice(entry.start ?? 0, entry.end ?? 0).replace(/\s+/g, ' ');
    if (entry.type === 'SpreadElement') {
      report(
        lineOf(entry),
        `holds a spread in its given: ${text}.`,
        'Delete the three dots: given takes a list inside a list.'
      );
      return;
    }
    const layer = layerOf(entry, module);
    if (layer === 'reported') continue;
    if (layer === 'unknown') {
      // It may be appMocks, so what follows it is not the start of the list.
      highest = Math.max(highest, APP);
      continue;
    }
    if (layer === 'unread') {
      report(
        lineOf(entry),
        `holds ${text} in its given, from an import the run does not know as data.`,
        "Import it by its relative path, as '../data/<thing>.mocks'."
      );
      return;
    }
    if (layer === undefined) {
      report(
        lineOf(entry),
        `holds ${text} in its given, which comes from no mocks file.`,
        'Write a name imported from app.mocks.ts, from the mocks of this screen or from data.'
      );
      return;
    }
    if (highest === -1 && layer !== APP) {
      report(
        lineOf(entry),
        'does not start its given with appMocks.',
        'Put appMocks, from app.mocks.ts, first.'
      );
      return;
    }
    if (layer < highest) {
      report(
        lineOf(entry),
        `lists ${text} too late: ${LAYERS[layer]} goes before ${LAYERS[highest]}.`,
        GIVEN_ORDER
      );
      return;
    }
    if (layer === PERSON && highest === PERSON) {
      report(
        lineOf(entry),
        `lists a second person: ${text}.`,
        'Keep one: make one function in app.mocks.ts for this person.'
      );
      return;
    }
    highest = layer;
    if (layer !== DATA || !answersTheApp(entry, module, modules)) continue;
    answers.push(text);
    // The last answer to a request wins, so the run would call the data before it never used.
    if (answers.length > 1) {
      report(
        lineOf(entry),
        `holds more than one difference: ${answers.join(' and ')}.`,
        'Put the data the screen normally shows in <Screen>.mocks.ts. When one fact changes ' +
          'several answers, make one function in data that returns them in a list.'
      );
      return;
    }
  }
}

/** Stored values alone set a scene up, and are no answer that could make a second difference. */
function answersTheApp(entry: babel.Node, module: Module, modules: Modules): boolean {
  const mocks = mocksIn({ node: entry, module }, modules);
  return mocks.size === 0 || mocks.has('mockRequest') || mocks.has('mock');
}

/**
 * The layer an entry of `given` is, told from the file its name comes from; `unknown` when the
 * check cannot follow the import.
 */
export function layerOf(
  entry: babel.Node,
  module: Module
): number | undefined | 'reported' | 'unread' | 'unknown' {
  const node = bare(entry);
  if (node.type === 'ObjectExpression') return SETTINGS;
  let head = node.type === 'CallExpression' ? bare(node.callee) : node;

  const ofSherlo = sherloName(head, module);
  if (ofSherlo !== undefined) {
    if (ofSherlo === 'mockClock' || ofSherlo === 'mockRandom') return SETTINGS;
    if (ofSherlo === 'signedOut' || ofSherlo === 'freshInstall') return PERSON;
    return Object.prototype.hasOwnProperty.call(MOCK_CALLS, ofSherlo.split('.')[0])
      ? 'reported'
      : undefined;
  }

  while (head.type === 'MemberExpression') head = bare(head.object);
  const imported = head.type === 'Identifier' ? module.imports.get(head.name) : undefined;
  if (!imported) return undefined;
  if (imported.file === undefined) return isOutOfSight(imported) ? 'unknown' : undefined;
  const { kind } = placeOf(imported.file);
  if (kind === 'app') return imported.name === 'appMocks' ? APP : PERSON;
  if (kind === 'screen') return SCREEN;
  if (kind !== 'data' && kind !== 'api') return undefined;
  // The run asks the same function, and fails a scene whose difference was never used.
  const sourceOf = (name: string) => module.imports.get(name)?.source;
  return differenceNameOf(entry, module.path, sourceOf) === undefined ? 'unread' : DATA;
}

/* ========================================================================== */
/* ready                                                                      */
/* ========================================================================== */

const NAME_IT =
  'Add ready and name something the screen shows when it is done: a text, label or testID.';

function checkReady({ line, scene, shows }: WrittenScene, modules: Modules, report: Report): void {
  if (scene.node.type !== 'ObjectExpression' || shows === 'unknown') return;
  const read = (node: babel.Node) => follow({ node, module: scene.module }, modules).node;

  const ready = propertyOf(scene.node, 'ready');
  const play = propertyOf(scene.node, 'play');
  const playFound = play && follow({ node: play, module: scene.module }, modules);
  const played = playFound?.node.type === 'ArrayExpression' ? playFound.node.elements : [];
  const steps = played.flatMap((step) =>
    step && playFound ? follow({ ...playFound, node: step }, modules) : []
  );
  const readySteps = steps.flatMap(({ node }) => propertyOf(node, 'ready') ?? []);
  const written = [...(ready ? [ready] : []), ...readySteps].map(read);
  if (written.length === 0) {
    const mayWait = [...(playFound ? [playFound] : []), ...steps].some((step) =>
      leadsOutOfSight(step, modules)
    );
    return mayWait ? undefined : report(line, 'has no ready.', NAME_IT);
  }
  if (shows === 'terminal') return;

  // A rule that is not an object in sight is left to the run itself.
  const names = written.map((rule) =>
    rule.type === 'ObjectExpression'
      ? rule.properties.filter((property) => !('key' in property && isRequestsIdle(property)))
      : [rule]
  );
  if (names.every((each) => each.length === 0)) {
    return report(lineOf(written[0]), 'names nothing on the screen in its ready.', NAME_IT);
  }
  const extra = written.find((rule) => {
    const idle = propertyOf(rule, 'requestsIdle');
    return idle?.type === 'BooleanLiteral' && idle.value;
  });
  if (extra) {
    report(
      lineOf(extra),
      'sets requestsIdle: true beside what it waits for, which is the default.',
      'Delete requestsIdle.'
    );
  }
}

const isRequestsIdle = ({ key }: { key: babel.Node }): boolean =>
  key.type === 'Identifier' && key.name === 'requestsIdle';
