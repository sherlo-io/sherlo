// What a `<Screen>.scenes.ts` file imports, and what it default-exports.
import { ruleOf, saysWhen } from './steps.js';

/**
 * What a step or a ready rule points at: a plain string is a testID. `index` counts the visible
 * matches from 0, the topmost first, then the leftmost.
 */
export type Target = string | { testID?: string; text?: string; label?: string; index?: number };

/** What must hold before the screen is read. */
export interface ReadyRule {
  testID?: string | string[];
  text?: string | string[];
  label?: string | string[];
  gone?: string | string[];
  /** 30_000 when left out. */
  timeoutMs?: number;
  /** Waits for 500 ms with no request, unless false. */
  requestsIdle?: boolean;
}

/** One thing a scene does to its screen; a plain string as `ready` is a testID. */
export type Step =
  | { tap: Target }
  | { longPress: Target }
  | { type: { testID: string; text: string } }
  | { swipe: { testID: string; direction: 'left' | 'right' | 'up' | 'down'; index?: number } }
  /** A path below the address. */
  | { open: string }
  | { ready: string | ReadyRule };

/**
 * One thing that is arranged before a screen is opened. What `start` returns is merged into the
 * context of the parts after it, and one of them returns `{ address }`, the address of the screen.
 */
export interface GivenPart {
  title: string;
  start(context: Record<string, any>): unknown;
  /** Runs after the scene, the last part first, and only when its `start` ran. */
  stop?(context: Record<string, any>): unknown;
}

/** One screen in one state. */
export interface Scene {
  given: GivenPart | GivenPart[];
  play?: Step[];
  ready: string | ReadyRule;
}

const SCENE_NAME = /^[A-Z][A-Za-z0-9]*$/;

/** Refuses a scene that could not run, by its name. */
function checkScene(name: string, { play = [], ready }: Scene): void {
  if (!SCENE_NAME.test(name)) {
    throw new Error(`A scene's name is PascalCase, as "OutOfDate": "${name}" is not`);
  }
  const readies = [ready, ...play.flatMap((step) => ('ready' in step ? [step.ready] : []))];
  if (readies.some((each) => each === undefined || !saysWhen(ruleOf(each)))) {
    throw new Error(
      `Scene ${name} does not say when it is ready: ready names a testID, text, label or gone, or sets requestsIdle: true`
    );
  }
}

/** The scenes of one screen, by their PascalCase names. */
export function scenes<File extends { scenes: Record<string, Scene> }>(file: File): File {
  for (const [name, scene] of Object.entries(file.scenes)) checkScene(name, scene);
  return file;
}

/** The given parts of a scene, in the order they start. */
export const given = (...parts: GivenPart[]): GivenPart[] => parts;
