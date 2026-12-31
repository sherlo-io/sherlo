// What a `<Screen>.scenes.ts` file imports, and what it default-exports.
import type { ClockMock, RequestMock, StorageMock, UrlMatch, WebMock } from './drawWebScene.js';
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

/** A path on the built site, or a page that is one self-contained html file. */
export type Open = string | { html: string | (() => string | Promise<string>) };

/**
 * One screen in one state: given parts serve its address, or it is opened on a built site. Its
 * design can be linked with `figmaUrl`.
 */
export type Scene = {
  play?: Step[];
  ready: string | ReadyRule;
  /**
   * The URL of the Figma frame with the design of this screen. It can be viewed during review, to
   * compare the screen with its design.
   */
  figmaUrl?: string;
} & (
  | { given: GivenPart | GivenPart[]; open?: never; mocks?: never }
  | {
      open: Open;
      mocks?: WebMock[];
      given?: never;
      /**
       * Setting disableScrollCapture to true will force a single viewport snapshot of the scene,
       * even if the page is scrollable.
       *
       * By default, Sherlo automatically captures a scrollable page as one long screenshot.
       */
      disableScrollCapture?: boolean;
    }
);

const SCENE_NAME = /^[A-Z][A-Za-z0-9]*$/;

/** Refuses a scene that could not run, by its name. */
function checkScene(name: string, { given: parts, open, mocks = [], play = [], ready }: Scene) {
  if (!SCENE_NAME.test(name)) {
    throw new Error(`A scene's name is PascalCase, as "OutOfDate": "${name}" is not`);
  }
  if ((parts === undefined) === (open === undefined)) {
    throw new Error(`Scene ${name} takes "open" or "given", exactly one of them`);
  }
  if (parts !== undefined && mocks.length > 0) {
    throw new Error(`Scene ${name} has mocks: they go with "open", not with "given"`);
  }
  if (typeof open === 'string' && (!open.startsWith('/') || open.startsWith('//'))) {
    throw new Error(`Scene ${name} opens "${open}": a path starts with one "/"`);
  }
  if (mocks.some((mock) => 'answerIsFunction' in mock)) {
    throw new Error(`Scene ${name} answers with a function: a mocked answer is data`);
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
}): StorageMock {
  return {
    kind: 'storage',
    local: asTexts(local),
    session: asTexts(session),
    cookies: cookies.map(({ name, value, path = '/' }) => ({ name, value, path })),
  };
}

/** The date the page sees; it stands still. */
export function mockClock(now: string): ClockMock {
  if (Number.isNaN(Date.parse(now))) throw new Error(`mockClock takes a date: "${now}" is none`);
  return { kind: 'clock', now };
}

const urlMatch = (url: string | RegExp): UrlMatch => {
  if (url instanceof RegExp) return { regex: url.source, flags: url.flags };
  return url.endsWith('*') ? { prefix: url.slice(0, -1) } : { exact: url };
};

/**
 * The answer to a request the page makes; the first mock that matches wins. `url` is a path on
 * the site, a full address, the start of one ending in "*", or a RegExp.
 */
export function mockRequest({
  url,
  method,
  operationName,
  status = 200,
  headers = {},
  json,
  body,
  delayMs = 0,
}: {
  url: string | RegExp;
  method?: string;
  /** Of a GraphQL request. */
  operationName?: string;
  status?: number;
  headers?: Record<string, string>;
  json?: unknown;
  body?: string;
  delayMs?: number;
}): RequestMock {
  const isFunction = typeof json === 'function' || typeof body === 'function';
  const text = isFunction ? '' : json !== undefined ? JSON.stringify(json) : (body ?? '');
  return {
    kind: 'request',
    url: urlMatch(url),
    method,
    operationName,
    status,
    headers: { ...(json !== undefined && { 'content-type': 'application/json' }), ...headers },
    bodyBase64: Buffer.from(text).toString('base64'),
    delayMs,
    // Refused by `scenes`, which knows the scene's name.
    ...(isFunction && { answerIsFunction: true }),
  };
}
