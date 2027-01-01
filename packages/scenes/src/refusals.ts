// What a scene file may not say, refused before anything is opened: one table for every platform.
//
// A reader hands over the file's values. One that runs the file has them all; one that only parses
// it (Metro) puts COMPUTED where the source holds more than a literal, and that passes.
import { namesAView } from './ready.js';
import { ruleOf } from './types.js';
import type { Ready } from './types.js';
import { oldKey, refusedScene } from './words.js';

/** Stands for a value a reader cannot know. */
export const COMPUTED: unique symbol = Symbol('computed');

const SCENE_INPUTS = ['given', 'play', 'ready'];
const DIRECTIONS = ['left', 'right', 'up', 'down'];
const STEPS = ['tap', 'longPress', 'type', 'swipe', 'open', 'ready'];
/** Why a scene fails whose Difference nothing used. `scene` is "Screen/Scene". */
export const neverUsed = (scene: string, difference: string): string =>
  `Scene "${scene}": ${difference} was never used. The screen never asked for it, so the picture shows the screen without it. Check the operation name, the address or the module path, or remove it.`;

/** The file that holds the mocks of one kind of data. */
export const DATA_MOCKS_FILE = '.sherlo/scenes/data/<thing>.mocks.ts';

/** Where the mock of a request no mock answered goes. */
export const PUT_EACH_MOCK = `Put each mock in ${DATA_MOCKS_FILE}.`;

/** The same for a web scene, which also has a file for its whole screen. */
export const WHERE_A_MOCK_GOES = `${PUT_EACH_MOCK} One that every scene of a screen needs is then listed in the screen's <Screen>/<Screen>.mocks.ts.`;

/** The keys a scene file took before `given`. */
const OLD_KEYS = ['setup', 'device', 'mocks'];

type Values = Record<string, unknown>;
/** What is wrong, as it reads after the scene's name. */
type Wrong = string | undefined;

export interface SceneRule {
  rule: string;
  wrong(scene: Values): Wrong;
}

export interface RefusalOptions {
  /** The inputs this platform takes besides given, play and ready. */
  moreInputs?: readonly string[];
  /** Whether a scene must say when it is ready (see the platform differences). */
  needsReady?: boolean;
  /**
   * Takes a step written with several keys, or whose keys a reader cannot know. The phone has always
   * played the first it knows of such a step, and its scene files in use must go on working.
   */
  anyStepKeys?: boolean;
}

export interface SceneToCheck {
  file: string;
  name: string;
  scene: unknown;
}

const isObject = (value: unknown): value is Values =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function kindOf(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'a list';
  return typeof value === 'object' ? 'an object' : `a ${typeof value}`;
}

const isKnown = (value: unknown): boolean => value !== undefined && value !== COMPUTED;

/** `what` must be of one of the kinds `allowed`; a value left out or not known passes. */
const mustBe = (value: unknown, allowed: string[], what: string): Wrong =>
  isKnown(value) && !allowed.includes(kindOf(value))
    ? `has ${what} that is ${kindOf(value)}, where ${allowed.join(' or ')} belongs`
    : undefined;

const firstOf = <Item>(items: readonly Item[], wrong: (item: Item) => Wrong): Wrong => {
  for (const item of items) {
    const found = wrong(item);
    if (found !== undefined) return found;
  }
  return undefined;
};

/** The one-key pieces of every step of a play. */
const stepsOf = ({ play }: Values): [step: string, value: unknown][] =>
  Array.isArray(play)
    ? play
        .filter(isObject)
        .reduce<[string, unknown][]>((steps, step) => [...steps, ...Object.entries(step)], [])
    : [];

/** What each step takes: its kinds, the names it must hold, and those that are strings. */
const STEP_SHAPES: Record<string, { kinds: string[]; needs: string[]; strings: string[] }> = {
  tap: { kinds: ['a string', 'an object'], needs: [], strings: ['testID', 'text', 'label'] },
  longPress: { kinds: ['a string', 'an object'], needs: [], strings: ['testID', 'text', 'label'] },
  type: { kinds: ['an object'], needs: ['testID', 'text'], strings: ['testID', 'text'] },
  swipe: {
    kinds: ['an object'],
    needs: ['testID', 'direction'],
    strings: ['testID', 'direction'],
  },
  open: { kinds: ['a string'], needs: [], strings: [] },
  ready: { kinds: ['a string', 'an object'], needs: [], strings: [] },
};

/** Whether a `ready` says anything to wait for. */
function saysWhen(ready: unknown): boolean {
  if (ready === COMPUTED) return true;
  if (typeof ready !== 'string' && !isObject(ready)) return false;
  if (isObject(ready) && Object.values(ready).includes(COMPUTED)) return true;
  const rule = ruleOf(ready as Ready);
  return namesAView(rule) || rule.requestsIdle === true;
}

const ONE_KEY_A_STEP: SceneRule = {
  rule: 'a step has one key',
  wrong: ({ play }) =>
    firstOf(Array.isArray(play) ? play.filter(isObject) : [], (step) => {
      const keys = Object.keys(step);
      if (keys.length === 1) return undefined;
      const has = keys.length === 0 ? 'no key' : `the keys ${keys.join(', ')}`;
      return `has a "play" step with ${has}, where one of ${STEPS.join(', ')} belongs`;
    }),
};

/** Every rule for a scene, in the order they are asked. */
export const SCENE_RULES: readonly SceneRule[] = [
  {
    rule: 'given is a part or a list',
    wrong: ({ given }) => mustBe(given, ['a list', 'an object'], 'a "given"'),
  },
  {
    rule: 'ready is a testID or a rule',
    wrong: ({ ready }) => mustBe(ready, ['a string', 'an object'], 'a "ready"'),
  },
  { rule: 'play is a list', wrong: ({ play }) => mustBe(play, ['a list'], 'a "play"') },
  {
    rule: 'a step is an object',
    wrong: ({ play }) =>
      firstOf(Array.isArray(play) ? play : [], (step) =>
        mustBe(step, ['an object'], 'a "play" step')
      ),
  },
  ONE_KEY_A_STEP,
  {
    rule: 'a step is one the player knows',
    wrong: (scene) =>
      firstOf(stepsOf(scene), ([step]) =>
        STEPS.includes(step)
          ? undefined
          : `has a "play" step "${step}", which is no step (${STEPS.join(', ')})`
      ),
  },
  {
    rule: 'a step holds what it needs',
    wrong: (scene) =>
      firstOf(stepsOf(scene), ([step, value]) => {
        const { kinds, needs, strings } = STEP_SHAPES[step];
        const wrongKind = mustBe(value, kinds, `the "${step}" of a "play" step`);
        if (wrongKind !== undefined || !isObject(value)) return wrongKind;
        const missing = needs.find((name) => value[name] === undefined);
        if (missing !== undefined) return `has a "${step}" step with no "${missing}"`;
        return firstOf(strings, (name) =>
          mustBe(value[name], ['a string'], `the "${name}" of a "${step}" step`)
        );
      }),
  },
  {
    rule: 'a swipe goes one of four ways',
    wrong: (scene) =>
      firstOf(stepsOf(scene), ([step, value]) => {
        if (step !== 'swipe' || !isObject(value) || typeof value.direction !== 'string') {
          return undefined;
        }
        return DIRECTIONS.includes(value.direction)
          ? undefined
          : `has a "swipe" step with the direction "${value.direction}" (${DIRECTIONS.join(', ')})`;
      }),
  },
];

const SAYS_WHEN_READY: SceneRule = {
  rule: 'a scene says when it is ready',
  wrong: (scene) => {
    const readies = [
      scene.ready,
      ...stepsOf(scene)
        .filter(([step]) => step === 'ready')
        .map(([, ready]) => ready),
    ];
    return readies.every(saysWhen)
      ? undefined
      : 'does not say when it is ready: ready names a testID, text, label or gone, or sets requestsIdle: true';
  },
};

/** Refuses a key a scene file no longer takes, on the file itself or on one scene. */
export function refuseOldKeys(file: string, where: 'the file' | `scene ${string}`, value: unknown) {
  if (!isObject(value)) return;
  const key = OLD_KEYS.find((each) => value[each] !== undefined);
  if (key !== undefined) throw new Error(oldKey(file, where, key));
}

/** Refuses a scene that could not run, naming its file, the scene and what is wrong. */
export function refuseWrongScene(
  { file, name, scene }: SceneToCheck,
  { moreInputs = [], needsReady = false, anyStepKeys = false }: RefusalOptions = {}
): void {
  if (!isKnown(scene)) return;
  const refuse = (reason: Wrong) => {
    if (reason !== undefined) throw new Error(refusedScene(file, name, reason));
  };
  if (!isObject(scene)) {
    return refuse(`is ${kindOf(scene)}, where an object of given, play and ready belongs`);
  }
  const inputs = [...SCENE_INPUTS, ...moreInputs];
  refuse(
    firstOf(Object.keys(scene), (input) =>
      inputs.includes(input)
        ? undefined
        : `has an input "${input}", which a scene does not take (${inputs.join(', ')})`
    )
  );
  const rules = anyStepKeys ? SCENE_RULES.filter((rule) => rule !== ONE_KEY_A_STEP) : SCENE_RULES;
  refuse(firstOf(rules, ({ wrong }) => wrong(scene)));
  if (needsReady) refuse(SAYS_WHEN_READY.wrong(scene));
}

/** The names of screens and of scenes: `OutOfDate`. */
export const isPascalCase = (name: string): boolean => /^[A-Z][A-Za-z0-9]*$/.test(name);

/** What is wrong with a scene named any other way, as it reads after the scene's name. */
export const NOT_PASCAL_CASE = 'has a name that is not PascalCase, as "OutOfDate" is';
