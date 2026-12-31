// One scene at a time held open in a headless browser while the UI is worked on: its picture is
// streamed out as it changes, what a person does on it comes back in, and it is drawn again as its
// files change. The messages are those of the page that shows it.
import { resolve } from 'node:path';
import type { Browser } from 'playwright-core';
import { sceneIdOf } from './builtIn/scenes/index.js';
import { messageOf } from './builtIn/scenes/ready.js';
import type { SceneDescription } from './describeScene.js';
import { WEB_DEVICES, type WebTarget } from './drawWebScene.js';
import { type Draft, isScenesFile, type Refusal, sceneDrafts, watchDraft } from './liveDraft.js';
import { type LiveSceneNews, openWindow, servedBy, type Tab } from './liveWindow.js';
import { listScenesAndBroken } from './listScenes.js';
import { oneAtATime } from './oneAtATime.js';
import { launchStreamBrowser } from './webScreen.js';
import { within } from './within.js';

export type StreamScene = {
  id: string;
  name: string;
  screen: string;
  /** The scene shows what a command printed: it is held as a person or an agent reads it. */
  terminal?: true;
  /** Why the scene's file could not be read; its `id` is then what the file's ids start with. */
  error?: string;
};

export type StreamMessage =
  | { type: 'scenes'; list: StreamScene[] }
  | {
      type: 'scene';
      sceneId: string;
      target: WebTarget;
      description?: SceneDescription;
      fileText?: string;
    }
  | { type: 'state'; state: 'shown' | 'loading' | 'problem'; message?: string }
  /** Something the page asked for that no mock answers; `message` says it in words. */
  | { type: 'gap'; method: string; address: string; message: string }
  /** `jpeg` in base64; `width` and `height` are the page's CSS size. The next waits for `ack`. */
  | { type: 'frame'; jpeg: string; width: number; height: number };

/** `x`, `y`, `deltaX` and `deltaY` are in CSS pixels of the scene's page. */
export type StreamInput =
  | { type: 'open'; sceneId: string }
  | { type: 'target'; target: WebTarget }
  | { type: 'restart' }
  | { type: 'ack' }
  | {
      type: 'pointer';
      kind: 'down' | 'move' | 'up';
      x: number;
      y: number;
      button: 'left' | 'middle' | 'right' | 'none';
    }
  | { type: 'wheel'; x: number; y: number; deltaX: number; deltaY: number }
  | {
      type: 'key';
      kind: 'down' | 'up';
      key: string;
      code: string;
      text?: string;
      modifiers: ('Alt' | 'Control' | 'Meta' | 'Shift')[];
    };

export type SceneStream =
  | {
      kind: 'opened';
      receive(input: StreamInput): void;
      /** Tells again all that a page just connected has not seen. */
      join(): void;
      close(): Promise<void>;
    }
  | { kind: 'no-such-scene' | 'cannot-open' | 'no-browser'; message: string };

type State = Extract<StreamMessage, { type: 'state' }>;
type Gap = Extract<StreamMessage, { type: 'gap' }>;

/** The scene being held open, with all that goes when another is opened. */
type Held = {
  sceneId: string;
  target: WebTarget;
  draft?: Draft;
  /** Why it never opened. */
  failure?: Refusal | { kind: 'no-browser'; message: string };
  window?: Awaited<ReturnType<typeof openWindow>>;
  tab?: Tab;
  state: State;
  /** How the last drawing ended, told again once a file that could not be read is mended. */
  drawn?: State;
  gaps: Gap[];
  /** The frames the browser holds back the next ones for. */
  unacked: number[];
  files?: ReturnType<typeof watchDraft>;
  /** Aborted once another opening is asked for. */
  leaving: AbortController;
};

const JPEG = { format: 'jpeg', quality: 85, maxWidth: 2400, maxHeight: 5000 } as const;

const listOf = async (root: string): Promise<StreamScene[]> => {
  const { scenes, broken } = await listScenesAndBroken({ cwd: root });
  return [
    ...scenes.map(({ id, name, screen, terminal }) => ({
      id,
      name,
      screen,
      ...(terminal && { terminal }),
    })),
    ...broken.map(({ file, screen, error }) => ({
      id: sceneIdOf(file, ''),
      name: file,
      screen,
      error,
    })),
  ];
};

/**
 * With `sceneId` it gives back once that scene is on screen, or says why it cannot be. Without one
 * it only lists the scenes, and the page opens one.
 */
export async function openSceneStream({
  cwd,
  sceneId,
  tell,
  signal,
}: {
  cwd: string;
  sceneId?: string;
  tell(message: StreamMessage): void;
  /** Aborted, it closes the browser, and gives up on a scene still opening. */
  signal?: AbortSignal;
}): Promise<SceneStream> {
  const root = resolve(cwd);
  let target: WebTarget = 'desktop';
  let asked = sceneId;
  let held: Held | undefined;
  let list: StreamScene[] = [];
  let ended = false;

  let browser: Promise<Browser> | undefined;
  const launched = (): Promise<Browser> => {
    browser ??= launchStreamBrowser().then((started) => {
      started.on('disconnected', () => {
        browser = undefined;
        if (ended || !held?.window) return;
        // The next edit then opens a new one.
        held.window = undefined;
        held.tab = undefined;
        held.unacked = [];
        say(held, 'problem', 'The browser closed: edit the scene to open it again');
      });
      return started;
    });
    browser.catch(() => (browser = undefined));
    return browser;
  };

  const say = (scene: Held, state: State['state'], message?: string): void => {
    const next: State = { type: 'state', state, ...(message && { message }) };
    // The same problem is told once; each drawing is told.
    if (state === 'problem' && JSON.stringify(next) === JSON.stringify(scene.state)) return;
    scene.state = next;
    if (scene === held) tell(next);
  };

  /** The page forgets the requests no mock answers when it is told of the scene, at each drawing. */
  const tellScene = ({ sceneId, target, draft, gaps }: Held): void => {
    const { description, fileText } = draft ?? {};
    tell({ type: 'scene', sceneId, target, description, fileText });
    gaps.forEach(tell);
  };

  const isLeft = (scene: Held): boolean => ended || scene.leaving.signal.aborted;

  const news = (scene: Held, news: LiveSceneNews): void => {
    if (news.kind === 'drawing') {
      scene.gaps = [];
      if (scene === held) tellScene(scene);
    } else if (news.kind === 'gap') {
      const { message, method, address } = news;
      // Two requests that differ only in what is hidden read the same.
      if (scene.gaps.some((gap) => gap.method === method && gap.address === address)) return;
      const gap: Gap = { type: 'gap', method, address, message };
      scene.gaps.push(gap);
      if (scene === held) tell(gap);
    } else {
      if (news.kind === 'shown') say(scene, 'shown', news.warnings.join('\n'));
      else say(scene, 'problem', [news.message, ...(news.warnings ?? [])].join('\n'));
      scene.drawn = scene.state;
    }
  };

  /** Streams the tab's picture, a new tab's as well. */
  const film = async (scene: Held, tab: Tab): Promise<void> => {
    scene.tab = tab;
    scene.unacked = [];
    const { width, height } = WEB_DEVICES[scene.target].viewport;
    tab.session.on('Page.screencastFrame', ({ data, sessionId }) => {
      scene.unacked.push(sessionId);
      if (scene === held) tell({ type: 'frame', jpeg: data, width, height });
    });
    await tab.session.send('Page.startScreencast', JPEG);
  };

  /** Draws what the files say now, into the window there is or a new one. */
  const draw = async (scene: Held, make: ReturnType<typeof sceneDrafts>): Promise<void> => {
    if (isLeft(scene)) return;
    const made = await make();
    if (isLeft(scene)) return;
    if ('message' in made) {
      // The last good page stays.
      if (!scene.window) scene.failure = made;
      say(scene, 'problem', made.message);
      return;
    }
    // An equal page is not drawn again, which also ends a loop when making it writes files.
    if (scene.window && JSON.stringify(made) === JSON.stringify(scene.draft)) {
      const { drawn } = scene;
      if (drawn && drawn !== scene.state) {
        say(scene, drawn.state, drawn.message);
        scene.drawn = scene.state;
      }
      return;
    }
    const before = scene.draft;
    scene.draft = made;
    // An edit may turn a page into a command, or mend a file whose scenes were not known yet.
    const fitting = targetFor(made.agentHtml !== undefined);
    const fits = fitting === scene.target;
    scene.target = fitting;
    if (scene.window && fits && before && servedBy(before) === servedBy(made)) {
      scene.window.show(made);
      return;
    }
    await scene.window?.close();
    scene.window = undefined;
    scene.failure = undefined;
    if (isLeft(scene)) return;
    let started: Browser;
    try {
      started = await launched();
    } catch (thrown) {
      scene.failure = { kind: 'no-browser', message: messageOf(thrown) };
      say(scene, 'problem', scene.failure.message);
      return;
    }
    if (isLeft(scene)) return;
    try {
      const window = await openWindow(
        started,
        made,
        scene.target,
        (each) => news(scene, each),
        (tab) => film(scene, tab),
        scene.leaving.signal
      );
      if (window.failure) {
        await window.close();
        throw new Error(window.failure);
      }
      if (isLeft(scene)) return await window.close();
      scene.window = window;
    } catch (thrown) {
      // Cut short: its page was closed under it.
      if (isLeft(scene)) return;
      scene.failure = { kind: 'cannot-open', message: messageOf(thrown) };
      say(scene, 'problem', scene.failure.message);
    }
  };

  /** The asked target, or the scene's own first one: a terminal has no phone, and a page no reader. */
  const targetFor = (isTerminal: boolean): WebTarget => {
    const isReader = target === 'person' || target === 'agent';
    if (isTerminal) return isReader ? target : 'person';
    return isReader ? 'desktop' : target;
  };

  /** Puts the asked scene on the asked device in place of the one held: started from clean. */
  const openAsked = oneAtATime(async () => {
    if (ended || asked === undefined) return;
    const scene: Held = {
      sceneId: asked,
      target: targetFor(list.some(({ id, terminal }) => id === asked && terminal)),
      state: { type: 'state', state: 'loading' },
      gaps: [],
      unacked: [],
      leaving: new AbortController(),
    };
    const left = held;
    held = scene;
    left?.files?.stop();
    await left?.window?.close();
    // Closed meanwhile: watching the files now would keep the process alive.
    if (ended) return;
    tellScene(scene);
    tell(scene.state);

    const make = sceneDrafts(root, scene.sceneId);
    const remake = oneAtATime(() => draw(scene, make));
    // Watched from before the first draft, so that no edit is lost.
    scene.files = watchDraft(root, () => scene.draft, {
      remake: () => void remake().then(() => scene === held && scene.files!.follow()),
      redraw: () => scene.window?.redraw(),
      dependsOn: make.dependsOn,
    });
    await remake();
    if (scene === held && !ended) scene.files.follow();
  });

  /** Cuts short what the held scene is still doing, so that the next one does not wait for it. */
  const openInstead = (): void => {
    held?.leaving.abort();
    void openAsked();
  };

  const relist = oneAtATime(async () => {
    const found = await listOf(root).catch(() => list);
    if (ended || JSON.stringify(found) === JSON.stringify(list)) return;
    list = found;
    tell({ type: 'scenes', list });
  });
  const listed = watchDraft(root, () => undefined, {
    remake: () => void relist(),
    redraw: () => {},
    // A broken file may be mended in a file it imports.
    dependsOn: (path) => isScenesFile(path) || list.some((scene) => scene.error !== undefined),
  });

  let closing: Promise<void> | undefined;
  const close = (): Promise<void> =>
    (closing ??= (async () => {
      ended = true;
      listed.stop();
      held?.files?.stop();
      // What a window still does in a browser that is gone fails at once.
      const started = await browser?.catch(() => undefined);
      if (started) {
        await within(5_000, started.close(), 'the browser does not close').catch(() => {});
      }
    })());
  const giveUp = async (failed: SceneStream): Promise<SceneStream> => {
    await close();
    return failed;
  };
  const aborted = new Promise<void>((done) => {
    if (signal?.aborted) done();
    signal?.addEventListener('abort', () => done(), { once: true });
  });
  void aborted.then(close);

  // The project's own code runs here, and may take any time.
  await Promise.race([relist().then(openAsked), aborted]);
  if (signal?.aborted) {
    return giveUp({ kind: 'cannot-open', message: 'Stopped before the scene opened' });
  }
  if (held?.failure) return giveUp(held.failure);

  /** One after another, as a person did it. */
  let inputs = Promise.resolve();
  let touching = false;
  const act = async (input: StreamInput): Promise<void> => {
    const scene = held;
    const tab = scene?.tab;
    if (!scene || !tab) return;
    const { page, session } = tab;
    if (input.type === 'pointer') {
      const { kind, x, y, button } = input;
      if (WEB_DEVICES[scene.target].hasTouch) {
        // A finger that is not down does not move.
        if (kind !== 'down' && !touching) return;
        touching = kind !== 'up';
        const type = { down: 'touchStart', move: 'touchMove', up: 'touchEnd' } as const;
        const touchPoints = kind === 'up' ? [] : [{ x, y }];
        await session.send('Input.dispatchTouchEvent', { type: type[kind], touchPoints });
        return;
      }
      await page.mouse.move(x, y);
      if (kind !== 'move' && button !== 'none') await page.mouse[kind]({ button });
    } else if (input.type === 'wheel') {
      const { x, y, deltaX, deltaY } = input;
      const wheel = { type: 'mouseWheel', x, y, deltaX, deltaY } as const;
      await session.send('Input.dispatchMouseEvent', wheel);
    } else if (input.type === 'key') {
      const { kind, key, text, modifiers } = input;
      // Alt and Shift come as keys of their own too: holding them here would let them go early.
      const around = modifiers.filter((each) => each === 'Control' || each === 'Meta');
      for (const modifier of around) await page.keyboard.down(modifier);
      try {
        await page.keyboard[kind](key);
      } catch (thrown) {
        // A letter no key of the browser's keyboard writes.
        if (!/Unknown key/.test(String(thrown))) throw thrown;
        if (kind === 'down' && text) await page.keyboard.insertText(text);
      } finally {
        for (const modifier of around) await page.keyboard.up(modifier);
      }
    }
  };

  return {
    kind: 'opened',
    close,
    receive: (input) => {
      if (input.type === 'open') {
        asked = input.sceneId;
        openInstead();
      } else if (input.type === 'target') {
        if (input.target === target) return;
        target = input.target;
        openInstead();
      } else if (input.type === 'restart') {
        openInstead();
      } else if (input.type === 'ack') {
        const sessionId = held?.unacked.shift();
        if (sessionId === undefined) return;
        void held!.tab!.session.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
      } else {
        // An input into a page that has just gone is lost with it.
        inputs = inputs.then(() => act(input)).catch(() => {});
      }
    },
    join: () => {
      tell({ type: 'scenes', list });
      if (!held) return;
      tellScene(held);
      tell(held.state);
      const { tab } = held;
      if (!tab) return;
      held.unacked = [];
      // Started again, the browser sends the picture there is, of a page at rest too.
      void tab.session
        .send('Page.stopScreencast')
        .then(() => tab.session.send('Page.startScreencast', JPEG))
        .catch(() => {});
    },
  };
}
