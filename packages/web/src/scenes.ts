// What a `<Screen>.scenes.ts` file of a web app imports, and what it default-exports.
import type { Declaration } from '../mocking-engine/core.js';
import type { WebStorage } from '../mocking-engine/web.js';
import { partsOf } from './builtIn/scenes/index.js';
import type { Given, PlayStep, Ready } from './builtIn/scenes/index.js';
import type { Reader } from './terminalPage.js';

export { mockClock, mockRandom, mockRequest } from '../mocking-engine/core.js';
export type { PlayStep, Ready, ReadyRule, Target } from './builtIn/scenes/index.js';
export type { Reader } from './terminalPage.js';

export type StoragePart = { kind: 'storage' } & WebStorage;

/**
 * A server of this machine that a scene needs. What `start` returns is merged into the context of
 * the servers after it, and one of them returns `{ address }`, the address of the screen.
 */
export interface ServerPart {
  kind: 'server';
  title: string;
  start(context: Record<string, any>): unknown;
  /** Runs after the scene, the last server first, and only when its `start` ran. */
  stop?(context: Record<string, any>): unknown;
}

/** One thing a scene starts from. Of two that say the same thing, the last one counts. */
export type GivenPart = Declaration | StoragePart | ServerPart;

/** A page that is one self-contained html file. */
export type HtmlPage = { html: string | (() => string | Promise<string>) };

/** What a command printed, its color codes kept: once for a person, once for an agent. */
export type TerminalPage = { terminal: (reader: Reader) => string | Promise<string> };

/** A path on the site, or what the scene makes itself. */
export type Open = string | HtmlPage | TerminalPage;

/** Whether a scene shows what a command printed. */
export const isTerminal = (open?: Open): open is TerminalPage =>
  typeof open === 'object' && 'terminal' in open;

/** One screen in one state. */
export interface Scene {
  /** "/" when left out. */
  open?: Open;
  given?: Given<GivenPart>;
  play?: PlayStep[];
  ready: Ready;
  /**
   * The URL of the Figma frame with the design of this screen. It can be viewed during review, to
   * compare the screen with its design.
   */
  figmaUrl?: string;
  /**
   * Setting disableScrollCapture to true will force a single viewport snapshot of the scene, even
   * if the page is scrollable.
   *
   * By default, Sherlo automatically captures a scrollable page as one long screenshot.
   */
  disableScrollCapture?: boolean;
}

const SCENE_NAME = /^[A-Z][A-Za-z0-9]*$/;
/** The kinds of a given part that a web page can start from. */
const PART_KINDS = ['request', 'socket', 'clock', 'random', 'storage', 'server'];

export const isServer = (part: GivenPart): part is ServerPart => part.kind === 'server';

/** What only a web scene can get wrong, as it reads after the scene's name; nothing when it is right. */
export function wrongOnWeb(name: string, scene: Scene): string | undefined {
  if (!SCENE_NAME.test(name)) return 'has a name that is not PascalCase, as "OutOfDate" is';
  const { open = '/', given: parts } = scene;
  const problem = typeof open === 'string' ? pathProblem(open) : undefined;
  if (problem) return `opens "${open}": ${problem}`;

  const listed = partsOf(parts);
  if (listed.some((part) => !PART_KINDS.includes(part?.kind))) {
    return 'has a "given" part that a web page cannot start from: it takes mockRequest, mockClock, mockRandom, browserStorage and startServer';
  }
  return typeof open !== 'string' && listed.some(isServer)
    ? 'opens a page of its own and starts a server: use one or the other'
    : undefined;
}

/** Why `path` is none a scene can open; nothing when it is one. */
export const pathProblem = (path: string): string | undefined =>
  path.startsWith('/') && !path.startsWith('//') ? undefined : 'a path starts with one "/"';

/** The scenes of one screen, by their PascalCase names. */
export const scenes = <File extends { scenes: Record<string, Scene> }>(file: File): File => file;

/** A list of given parts to share between scenes. */
export const given = (...parts: Given<GivenPart>[]): Given<GivenPart> => parts;

/** A server that a scene starts before its screen opens and stops after it. Not in the cloud. */
export const startServer = (server: Omit<ServerPart, 'kind'>): ServerPart => ({
  kind: 'server',
  ...server,
});

const asTexts = (values: Record<string, unknown>): Record<string, string> =>
  Object.fromEntries(
    Object.entries(values).map(([key, value]) => [
      key,
      typeof value === 'string' ? value : JSON.stringify(value),
    ])
  );

/** What the browser already holds when the page opens: the way a person is signed in. */
export function browserStorage({
  local = {},
  session = {},
  cookies = [],
}: {
  local?: Record<string, unknown>;
  session?: Record<string, unknown>;
  cookies?: { name: string; value: string; path?: string }[];
}): StoragePart {
  return {
    kind: 'storage',
    local: asTexts(local),
    session: asTexts(session),
    cookies: cookies.map(({ name, value, path = '/' }) => ({ name, value, path })),
  };
}
