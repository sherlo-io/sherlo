// One scene held open in a window while the UI is worked on, drawn again as its files change.
import { resolve } from 'node:path';
import type { Browser } from 'playwright-core';
import { messageOf } from './builtIn/scenes/ready.js';
import { type Draft, type Refusal, sceneDrafts, watchDraft } from './liveDraft.js';
import { openWindow } from './liveWindow.js';
import { oneAtATime } from './oneAtATime.js';
import { launchWindow } from './webScreen.js';
import { within } from './within.js';

export type LiveSceneNews =
  /** The page was drawn anew and its steps finished; a warning says what to mend in the scene. */
  | { kind: 'shown'; warnings: string[] }
  /** Something the page asked for that no mock answers. */
  | { kind: 'gap'; message: string }
  /** The warnings are those of the steps before it. */
  | { kind: 'problem'; message: string; warnings?: string[] };

export type LiveScene =
  | {
      kind: 'opened';
      /** None for a scene that opens a page of its own: no other window can open that one. */
      address?: string;
      /** Settles when the window is closed, the browser ends or `close` is called. */
      closed: Promise<void>;
      close(): Promise<void>;
    }
  | { kind: 'no-such-scene' | 'cannot-open' | 'no-browser'; message: string };

export async function openLiveScene({
  cwd,
  sceneId,
  tell,
  signal,
  headless = false,
}: {
  cwd: string;
  sceneId: string;
  tell(news: LiveSceneNews): void;
  /** Aborted, it closes the browser, and gives up on a scene still opening. */
  signal?: AbortSignal;
  /** For tests only. */
  headless?: boolean;
}): Promise<LiveScene> {
  const root = resolve(cwd);
  let draft: Draft | undefined;
  let refusal: Refusal | undefined;
  let held: Awaited<ReturnType<typeof openWindow>> | undefined;

  const draftScene = sceneDrafts(root, sceneId);
  const remake = oneAtATime(async () => {
    const made = await draftScene();
    if ('message' in made) {
      // The last good page stays.
      if (draft) tell({ kind: 'problem', message: made.message });
      else refusal = made;
      return;
    }
    // An equal page is not drawn again, which also ends a loop when making it writes files.
    if (JSON.stringify(made) === JSON.stringify(draft)) return;
    draft = made;
    held?.show(made);
  });
  // Watched from before the first draft, so that no edit is lost.
  const files = watchDraft(root, () => draft, {
    remake: () => void remake().then(() => files.follow()),
    redraw: () => held?.redraw(),
  });
  let browser: Browser | undefined;
  let closing: Promise<void> | undefined;
  const closeBrowser = (): Promise<void> | undefined =>
    (closing ??=
      browser && within(5_000, browser.close(), 'the browser does not close').catch(() => {}));
  const giveUp = async (scene: LiveScene): Promise<LiveScene> => {
    files.stop();
    await closeBrowser();
    return scene;
  };
  const stopped: LiveScene = { kind: 'cannot-open', message: 'Stopped before the scene opened' };
  const aborted = new Promise<void>((resolve) => {
    if (signal?.aborted) resolve();
    signal?.addEventListener('abort', () => resolve(), { once: true });
  });
  // What the window still does in a browser that is gone fails at once.
  void aborted.then(closeBrowser);

  // The project's own code runs here, and may take any time.
  await Promise.race([remake(), aborted]);
  if (signal?.aborted) return giveUp(stopped);
  if (!draft) return giveUp(refusal!);
  files.follow();

  try {
    browser = await launchWindow(headless);
  } catch (thrown) {
    return giveUp({ kind: 'no-browser', message: messageOf(thrown) });
  }
  if (signal?.aborted) return giveUp(stopped);
  try {
    const drawn = draft;
    held = await openWindow(browser, drawn, tell);
    if (signal?.aborted) return giveUp(stopped);
    if (held.failure) return giveUp({ kind: 'cannot-open', message: held.failure });
    // An edit made while the window was opening.
    if (draft !== drawn) held.show(draft);
  } catch (thrown) {
    return giveUp({ kind: 'cannot-open', message: messageOf(thrown) });
  }

  const { address, close } = held;
  const closed = held.closed.then(files.stop);
  return { kind: 'opened', address, closed, close: () => close().then(() => closed) };
}
