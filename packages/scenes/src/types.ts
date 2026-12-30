// What a scene file is made of, the same on every platform.

/**
 * The view a step acts on. `index` counts the visible matches from 0, the topmost first, then the
 * leftmost.
 */
export interface TapTarget {
  testID?: string;
  text?: string;
  label?: string;
  index?: number;
}

/** A plain string is a testID. */
export type Target = string | TapTarget;

export type Direction = 'left' | 'right' | 'up' | 'down';

/** What must hold before the screen is drawn. */
export interface ReadyRule {
  testID?: string | string[];
  text?: string | string[];
  label?: string | string[];
  /** The testIDs of the views that must have left. */
  gone?: string | string[];
  /** 30_000 when left out. */
  timeoutMs?: number;
  /** Waits until no request has been on its way for 500 ms, unless false. */
  requestsIdle?: boolean;
}

/** A plain string is the testID of the view that must show. */
export type Ready = string | ReadyRule;

/** One thing a scene does to its screen. */
export type PlayStep =
  | { tap: Target }
  | { longPress: Target }
  | { type: { testID: string; text: string } }
  | { swipe: { testID: string; direction: Direction; index?: number } }
  | { open: string }
  | { ready: Ready };

/** What a scene starts from: one part or a list of them, lists inside lists too. */
export type Given<Part> = Part | readonly Given<Part>[];

/** One screen in one state. */
export interface Scene<Part = unknown> {
  given?: Given<Part>;
  play?: PlayStep[];
  ready?: Ready;
}

/** What a scene file default-exports: the scenes of one screen, by name. */
export interface SceneFile<OneScene = Scene> {
  scenes: Record<string, OneScene>;
}

/** Every way a scene can end. Only `drawn` has a picture. */
export const SCENE_ENDINGS = [
  'drawn',
  'unmocked-request',
  'play-failed',
  'never-ready',
  'page-failed',
] as const;

export type SceneEnding = (typeof SCENE_ENDINGS)[number];

/** The target a step names, a plain string read as its testID. */
export const targetOf = (target: Target): TapTarget =>
  typeof target === 'string' ? { testID: target } : target;

/** The rule a `ready` stands for, a plain string read as a testID. */
export const ruleOf = (ready: Ready): ReadyRule =>
  typeof ready === 'string' ? { testID: ready } : ready;
