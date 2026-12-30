/**
 * THE SHERLO LINE - the server half of the app's connection (metro/sherloLine.js), over real
 * sockets on this machine's loopback: an app that says hello, and drivers that ask, either over a
 * socket of their own (the bundler's relay, which `sherlo open` and `sherlo capture` use) or in the
 * same process (`line.ask`). Its clock is faked, so a hold passes only when a test says so.
 */
import * as fs from 'fs';
import * as http from 'http';
import type { AddressInfo } from 'net';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SherloLine } from '../../../metro/sherloLine';

const { attach, BUNDLER_STAMP, LINE_PATH, PROTOCOL_VERSION } = require('../../../metro/sherloLine');
const { watchBuildErrors } = require('../../../metro/bundleBuildFailure');
const { aStoryOrSceneFileChangedSince } = require('../../../metro/applySherloTransforms');
const ws = require('ws');
const WebSocketServer = ws.WebSocketServer || ws.Server;

const STORY = 'components-button--primary';
const OTHER_STORY = 'components-button--secondary';
const STORIES = [STORY, OTHER_STORY];
const SCENE = 'inbox--full';
const SETTINGS = { requiredMatches: 3, minScreenshotsCount: 6, intervalMs: 500, timeoutMs: 20000 };
const START_ERROR = { name: 'TypeError', message: 'undefined is not a function' };

type Message = Record<string, any>;

/** Everything a test opened, closed after it. */
const toCloseAfterTheTest: Array<() => void> = [];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
});

afterEach(() => {
  toCloseAfterTheTest.splice(0).forEach((close) => close());
  vi.useRealTimers();
});

/* ---- The line, an app and a driver ---------------------------------------------------------- */

/** A line on a fresh server on loopback, and a way to wait until it heard an app say something. */
async function startALine(settings?: {
  appHoldMs?: number;
  warn?: (message: string) => void;
  storyFileChangedSince?: (time: number) => boolean | string;
}) {
  const server = http.createServer();
  const line: SherloLine = attach(server, WebSocketServer, settings);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  toCloseAfterTheTest.push(() => server.close());

  const heardWaiters: Array<{ action: string; resolve: () => void }> = [];
  line.onApp((app) =>
    app.onMessage((message) => {
      const index = heardWaiters.findIndex((waiter) => waiter.action === message.action);
      if (index !== -1) heardWaiters.splice(index, 1)[0].resolve();
    })
  );

  return {
    line,
    port: (server.address() as AddressInfo).port,
    /** Resolves once the line hears an app's next message of `action`. Call before it is sent. */
    nextHeard(action: string): Promise<void> {
      return new Promise((resolve) => heardWaiters.push({ action, resolve }));
    },
  };
}

type RunningLine = Awaited<ReturnType<typeof startALine>>;

/** A socket on the line, and every message it is sent, to be taken in order. */
async function openSocket(port: number) {
  const socket = new ws(`ws://127.0.0.1:${port}${LINE_PATH}`);
  toCloseAfterTheTest.push(() => socket.terminate());
  await new Promise((resolve) => socket.once('open', resolve));

  const received: Message[] = [];
  /** Every message sent to this socket, in order, taken or not. */
  const everything: Message[] = [];
  const waiters: Array<{ matches: (message: Message) => boolean; resolve: (m: Message) => void }> =
    [];
  socket.on('message', (data: unknown) => {
    const message = JSON.parse(String(data));
    everything.push(message);
    const index = waiters.findIndex((waiter) => waiter.matches(message));
    if (index === -1) received.push(message);
    else waiters.splice(index, 1)[0].resolve(message);
  });

  return {
    socket,
    everything,
    send: (message: Message) => socket.send(JSON.stringify(message)),
    /** The first message sent to this socket that matches, now or once it arrives. */
    next(matches: (message: Message) => boolean): Promise<Message> {
      const index = received.findIndex(matches);
      if (index !== -1) return Promise.resolve(received.splice(index, 1)[0]);
      return new Promise((resolve) => waiters.push({ matches, resolve }));
    },
  };
}

/** An app on the line: it says hello, and waits for `sherlo open` and `sherlo capture`. */
async function connectAnApp(running: RunningLine) {
  const app = await openSocket(running.port);
  app.send({
    action: 'hello',
    protocolVersion: PROTOCOL_VERSION,
    nativeVersion: '3.0.0',
    jsVersion: '3.0.0',
  });

  /** Send one of the app's messages, and resolve once the line has heard it. */
  async function say(message: Message): Promise<void> {
    const heard = running.nextHeard(message.action);
    app.send(message);
    await heard;
  }

  return {
    waitsForAStory: (saying: Message) => say({ action: 'waitForStory', ...saying }),
    // An app of the code this bundler serves says its stamp.
    waitsForACapture: (saying: Message) =>
      say({ action: 'waitForACapture', codeStamp: BUNDLER_STAMP, ...saying }),
    logs: (line: string) => say({ action: 'log', line }),
    /** Any other message of the app's, once the line has heard it. */
    says: say,
    /** The next message of `action` the line sends this app. */
    nextMessage: (action: string) => app.next((m) => m.action === action),
    /** The action of every message the line sent this app so far, in order. */
    actionsSent: () => app.everything.map((m) => m.action),
    /** The JavaScript starts again on this same connection, as it does after a reload. */
    startsItsJavaScript: () => say({ action: 'JS_EVAL_COMPLETE' }),
    /** The app's socket closes. */
    leaves: () => app.socket.close(),
    /** The polyfill's word that this app's JavaScript died as it started. */
    startFails: (error: Message) => say({ action: 'start-failed', ...error }),
    /** The letterbox's next answer to this app, without its action. */
    nextLetterboxAnswer: () => app.next((m) => m.action === 'letterboxAnswer').then(withoutAction),
    /** The capture relay's next answer to this app, without its action. */
    nextCaptureInstruction: () =>
      app.next((m) => m.action === 'captureInstruction').then(withoutAction),
  };
}

/** A driver on a socket of its own, as `sherlo open` and `sherlo capture` are. */
async function connectADriver(running: RunningLine) {
  const driver = await openSocket(running.port);
  let questionsAsked = 0;

  function ask(question: Message): Promise<Message> {
    questionsAsked += 1;
    const askId = String(questionsAsked);
    driver.send({ ...question, askId });
    return driver.next((m) => m.action === 'reply' && m.askId === askId).then((m) => m.reply);
  }

  return {
    ask,
    /** Resolves once the line has taken every question asked before: it answers them in order. */
    settled: () => ask({ action: 'whatIsOnScreen' }).then(() => undefined),
  };
}

/** A line with an app and a driver already on it. */
async function startALineWithBoth(settings?: Parameters<typeof startALine>[0]) {
  const running = await startALine(settings);
  const app = await connectAnApp(running);
  const driver = await connectADriver(running);
  return { running, app, driver };
}

function withoutAction({ action: _action, ...rest }: Message): Message {
  return rest;
}

/** What an app says as it waits for a story: the stories it lists (null when it cannot) and where it stands. */
function appSays(
  stories: string[] | null,
  atTheStoryBrowser: boolean,
  showing: string | null = null
) {
  return { stories, atTheStoryBrowser, showing, threw: null };
}

/** A wait of an app in testing mode, with STORIES and SCENE in its bundle. */
const testing = (answer: Message | null = null) => ({
  mode: 'testing',
  stories: STORIES,
  scenes: [SCENE],
  answer,
});

const captureStory = (storyId = STORY) => ({
  action: 'captureStory',
  storyId,
  settings: SETTINGS,
});
const captureScene = (sceneId = SCENE) => ({
  action: 'captureStory',
  sceneId,
  settings: SETTINGS,
});
const SCENE_RECORD = { kind: 'scene', sceneId: SCENE };

/** The driver's reply when the line answers it at once, or 'parked' when it keeps it waiting. */
function replyOrParked(
  reply: Promise<Message>,
  driver: Awaited<ReturnType<typeof connectADriver>>
): Promise<Message | 'parked'> {
  return Promise.race([reply, driver.settled().then(() => 'parked' as const)]);
}

/** What a driver that gave up reads off the feed: the lines, and the restarts counted. */
async function readFeed(running: RunningLine) {
  return (await running.line.ask({ action: 'readLogLines' })) as {
    lines: string[];
    restarts?: number;
  };
}

/* ---- The cases ------------------------------------------------------------------------------ */

describe('the Sherlo line', () => {
  it('only a socket that said hello in the spoken protocol is an app', async () => {
    const warn = vi.fn();
    const running = await startALine({ warn });
    const appsHeardOf = vi.fn();
    running.line.onApp(appsHeardOf);

    const stranger = await openSocket(running.port);
    const closed = new Promise<{ code: number; reason: string }>((resolve) =>
      stranger.socket.once('close', (code: number, reason: unknown) =>
        resolve({ code, reason: String(reason) })
      )
    );
    const takenForAnApp = new Promise<string>((resolve) =>
      appsHeardOf.mockImplementationOnce(() => resolve('taken for an app'))
    );
    stranger.send({ action: 'hello', protocolVersion: 2, nativeVersion: '9.0.0', jsVersion: null });
    const reason = "Sherlo's line speaks protocol 1, and the app said hello in protocol 2.";
    await expect(Promise.race([closed, takenForAnApp])).resolves.toEqual({ code: 4001, reason });
    expect(warn).toHaveBeenCalledWith(reason);
    expect(appsHeardOf).not.toHaveBeenCalled();

    // What a socket says before its hello goes nowhere: the wait is dropped, the log line after the
    // hello is heard.
    const late = await openSocket(running.port);
    late.send({ action: 'waitForStory', ...appSays([STORY], true) });
    const heardTheLogLine = running.nextHeard('log');
    const hello = {
      action: 'hello',
      protocolVersion: PROTOCOL_VERSION,
      nativeVersion: '3.0.0',
      jsVersion: null,
    };
    late.send(hello);
    late.send({ action: 'log', line: 'after the hello' });
    await heardTheLogLine;

    await expect(running.line.ask({ action: 'whatIsOnScreen' })).resolves.toEqual({
      kind: 'no-app',
    });
    expect(appsHeardOf).toHaveBeenCalledOnce();
    expect(appsHeardOf.mock.calls[0][0].hello).toEqual(hello);
  });

  it("a story is checked against the app's list, and a missing one names the broken story files", async () => {
    const { running, app, driver } = await startALineWithBoth();
    const list = { action: 'listStories' };

    // No app has ever waited.
    await expect(driver.ask(list)).resolves.toEqual({ kind: 'no-app' });

    // An app that shows itself cannot list its stories: it is sent to its story browser.
    await app.waitsForAStory(appSays(null, false));
    const listed = driver.ask(list);
    await expect(app.nextLetterboxAnswer()).resolves.toEqual({ goToTheStoryBrowser: true });
    await app.waitsForAStory(appSays(STORIES, true));
    await expect(listed).resolves.toEqual({ kind: 'listed', stories: STORIES });

    // A story it lists is handed over, and the driver is answered once the app drew it. Drivers on
    // a socket and in the same process are two callers of the one line.
    const drawn = driver.ask({ action: 'openStory', storyId: STORY, wait: true });
    await expect(app.nextLetterboxAnswer()).resolves.toEqual({ storyId: STORY });
    await app.waitsForAStory(appSays(STORIES, true, STORY));
    await expect(drawn).resolves.toEqual({
      kind: 'handed-over',
      storyId: STORY,
      rendered: 'yes',
    });
    await expect(running.line.ask({ action: 'whatIsOnScreen' })).resolves.toEqual({
      kind: 'showing',
      storyId: STORY,
    });
    await app.waitsForAStory(appSays(STORIES, true, STORY));
    await expect(running.line.ask({ action: 'openStory', storyId: OTHER_STORY })).resolves.toEqual({
      kind: 'handed-over',
      storyId: OTHER_STORY,
      rendered: 'not-waited',
    });

    // An app that cannot list leaves the check to its story browser.
    const second = await startALineWithBoth();
    await second.app.waitsForAStory(appSays(null, false));
    const unknown = second.driver.ask({ action: 'openStory', storyId: STORY, wait: true });
    await expect(second.app.nextLetterboxAnswer()).resolves.toEqual({ goToTheStoryBrowser: true });
    await second.app.waitsForAStory(appSays([OTHER_STORY], true));
    await expect(unknown).resolves.toEqual({ kind: 'no-such-story', known: [OTHER_STORY] });

    // A capture of such an app is checked after the restart.
    const third = await startALineWithBoth();
    await third.app.waitsForACapture({ mode: 'default', stories: null, answer: null });
    const captured = third.driver.ask(captureStory());
    await expect(third.app.nextCaptureInstruction()).resolves.toEqual({
      restartIntoTesting: true,
      storyId: STORY,
    });
    await third.app.waitsForACapture({ mode: 'testing', stories: [OTHER_STORY], answer: null });
    await expect(captured).resolves.toEqual({ kind: 'no-such-story', known: [OTHER_STORY] });

    // The broken story files the app names ride with no-such-story: the ones whose recorded title
    // is the asked id's title part, or all of them when none is.
    const error = { name: 'TypeError', message: 'boom' };
    const broken = await startALineWithBoth();
    const waitsWithBrokenFiles = () =>
      broken.app.waitsForACapture({
        mode: 'default',
        stories: [],
        brokenFiles: [
          { file: './src/Cart.stories.tsx', title: 'Shop/Checkout', error },
          { file: './src/Unread.stories.tsx', error },
        ],
        answer: null,
      });
    await waitsWithBrokenFiles();
    await expect(broken.driver.ask(captureStory('shop-checkout--primary'))).resolves.toEqual({
      kind: 'no-such-story',
      known: [],
      brokenFiles: [{ file: './src/Cart.stories.tsx', error }],
    });
    await waitsWithBrokenFiles();
    await expect(broken.driver.ask(captureStory('nowhere--primary'))).resolves.toEqual({
      kind: 'no-such-story',
      known: [],
      brokenFiles: [
        { file: './src/Cart.stories.tsx', error },
        { file: './src/Unread.stories.tsx', error },
      ],
    });
  });

  it('a capture is paired with the app it launched, and no-app comes only after the hold', async () => {
    const running = await startALine();
    const driver = await connectADriver(running);
    const captureLaunched = () => ({ ...captureScene(), launchedAt: Date.now() });

    // A story asked before the launched app says hello waits for it.
    const storyLaunched = () => ({ ...captureStory(), launchedAt: Date.now() });
    const firstReply = driver.ask(storyLaunched());
    await expect(replyOrParked(firstReply, driver)).resolves.toBe('parked');
    const firstApp = await connectAnApp(running);
    await firstApp.waitsForACapture(testing());
    await expect(firstApp.nextCaptureInstruction()).resolves.toEqual({
      storyId: STORY,
      settings: SETTINGS,
    });

    // A hold that passes after the app was handed the capture ends nothing.
    vi.advanceTimersByTime(60_000);
    await expect(replyOrParked(firstReply, driver)).resolves.toBe('parked');
    await firstApp.waitsForACapture(testing({ kind: 'captured' }));
    await expect(firstReply).resolves.toEqual({ kind: 'captured' });
    await expect(firstApp.nextCaptureInstruction()).resolves.toEqual({});

    // The first app waits again, its process stopped and its socket not closed. A scene launches
    // its own app, so until that one waits there is no app: it is not paired with the first, and
    // an earlier app's start failure is no crash of the launched one.
    await firstApp.waitsForACapture(testing());
    await firstApp.startFails(START_ERROR);
    vi.advanceTimersByTime(5);
    const question = captureLaunched();
    await expect(driver.ask(question)).resolves.toEqual({ kind: 'no-app' });
    const secondApp = await connectAnApp(running);
    await secondApp.waitsForACapture(testing());
    await firstApp.waitsForACapture(testing());
    const secondReply = driver.ask(question);
    await expect(secondApp.nextCaptureInstruction()).resolves.toEqual({
      sceneId: SCENE,
      settings: SETTINGS,
    });

    // The first app's late answer is no answer to the capture the second one walks.
    await firstApp.waitsForACapture(testing(SCENE_RECORD));
    await expect(replyOrParked(secondReply, driver)).resolves.toBe('parked');
    const newRecord = { ...SCENE_RECORD, bootMs: 2 };
    await secondApp.waitsForACapture(testing(newRecord));
    await expect(secondReply).resolves.toEqual(newRecord);

    // With no app saying hello, no-app comes when the hold ends and not before.
    const empty = await startALine({ appHoldMs: 50 });
    const alone = await connectADriver(empty);
    const unanswered = alone.ask({ ...captureStory(), launchedAt: Date.now() });
    await alone.settled();
    vi.advanceTimersByTime(49);
    await expect(replyOrParked(unanswered, alone)).resolves.toBe('parked');
    vi.advanceTimersByTime(1);
    await expect(unanswered).resolves.toEqual({ kind: 'no-app' });

    // A capture that names no launch is paired with whichever app waits.
    const plain = await startALineWithBoth();
    await plain.app.waitsForACapture(testing());
    vi.advanceTimersByTime(5);
    void plain.driver.ask(captureScene());
    await expect(plain.app.nextCaptureInstruction()).resolves.toEqual({
      sceneId: SCENE,
      settings: SETTINGS,
    });
  });

  it('a crashed app answers at once with its error, and a recovered one is captured', async () => {
    const crashed = { kind: 'crashed', storyId: STORY, error: START_ERROR };

    // It never reached a wait: only the polyfill spoke.
    const first = await startALineWithBoth();
    await first.app.startFails(START_ERROR);
    await expect(first.driver.ask(captureStory())).resolves.toEqual(crashed);

    // The start error arrives after the capture was asked, from the restart it caused.
    const second = await startALineWithBoth();
    await second.app.waitsForACapture({ mode: 'default', stories: null, answer: null });
    const reply = second.driver.ask(captureStory());
    await second.app.nextCaptureInstruction();
    await second.app.startFails(START_ERROR);
    await expect(reply).resolves.toEqual(crashed);

    // An app that waits again after its failure is alive.
    const third = await startALineWithBoth();
    await third.app.startFails(START_ERROR);
    await third.app.waitsForACapture(testing());
    void third.driver.ask(captureStory());
    await expect(third.app.nextCaptureInstruction()).resolves.toEqual({
      storyId: STORY,
      settings: SETTINGS,
    });
  });

  it('a build that does not bundle answers with the place until it builds again', async () => {
    const { running, app, driver } = await startALineWithBoth();
    const forwarded: unknown[] = [];
    // The bundler's reporter, watched as applySherloTransforms watches it.
    const reporter = watchBuildErrors(
      { update: (event: unknown) => forwarded.push(event) },
      '/proj',
      { failed: running.line.bundleDoesNotBuild, built: running.line.bundleBuilt }
    );
    const syntaxError = Object.assign(
      new SyntaxError('/proj/src/Inbox.tsx: Unexpected token (12:3)\n\n> 12 | <View\n     |   ^'),
      { lineNumber: 12, column: 3 }
    );
    const syntaxFailure = {
      kind: 'syntax',
      message: 'Unexpected token',
      file: 'src/Inbox.tsx',
      line: 12,
      column: 3,
      frame: ['> 12 | <View', '     |   ^'],
    };

    await app.waitsForACapture(testing());
    const waiting = driver.ask(captureScene());
    await app.nextCaptureInstruction();
    reporter.update({ type: 'bundling_error', error: syntaxError });
    await expect(waiting).resolves.toEqual({
      kind: 'bundle-does-not-build',
      sceneId: SCENE,
      failure: syntaxFailure,
    });

    // Asked while it does not build, answered at once.
    await expect(driver.ask(captureScene())).resolves.toMatchObject({
      failure: syntaxFailure,
    });

    reporter.update({
      type: 'bundling_error',
      error: {
        type: 'UnableToResolveError',
        message: 'Unable to resolve module scenes/helpers from /proj/src/App.tsx: not found',
        originModulePath: '/proj/src/App.tsx',
      },
    });
    await expect(driver.ask(captureScene())).resolves.toMatchObject({
      failure: { kind: 'unresolved-import', importPath: 'scenes/helpers', file: 'src/App.tsx' },
    });

    reporter.update({ type: 'bundle_build_done' });
    await app.waitsForACapture(testing());
    void driver.ask(captureScene());
    await expect(app.nextCaptureInstruction()).resolves.toMatchObject({ sceneId: SCENE });
    expect(forwarded).toHaveLength(3);
    // A bundler with no reporter gets none.
    expect(watchBuildErrors(undefined, '/proj', running.line)).toBeUndefined();
  });

  it('the app is reloaded or freshly started only when needed', async () => {
    let changedAt = 0;
    const { running, app, driver } = await startALineWithBoth({
      storyFileChangedSince: (time) => changedAt > time,
    });
    const reloads = () => app.actionsSent().filter((action) => action === 'reload-after-edit');
    const handed = { storyId: STORY, settings: SETTINGS };
    const handedScene = { sceneId: SCENE, settings: SETTINGS };

    /** The app answers the capture it was handed, is let go, and waits for the next. */
    async function answers(answer: Message) {
      await app.waitsForACapture(testing(answer));
      await expect(app.nextCaptureInstruction()).resolves.toEqual({});
      await app.waitsForACapture(testing());
    }
    async function handOver(question: Message) {
      void driver.ask(question);
      return app.nextCaptureInstruction();
    }

    await app.waitsForACapture(testing());
    await expect(handOver(captureStory())).resolves.toEqual(handed);
    await answers({ kind: 'captured' });
    // An edit with no scene left on the app reloads nothing.
    running.line.filesChanged(['src/Inbox.js']);

    // The same story on JavaScript that already walked it: a fresh start. Another story: none.
    await expect(handOver(captureStory())).resolves.toEqual({ ...handed, startFresh: true });
    await answers({ kind: 'captured' });
    await expect(handOver(captureStory(OTHER_STORY))).resolves.toEqual({
      storyId: OTHER_STORY,
      settings: SETTINGS,
    });
    await answers({ kind: 'captured' });

    // JavaScript started since needs no fresh start.
    vi.advanceTimersByTime(30);
    await app.startsItsJavaScript();
    await app.waitsForACapture(testing());
    await expect(handOver(captureStory(OTHER_STORY))).resolves.toEqual({
      storyId: OTHER_STORY,
      settings: SETTINGS,
    });
    await answers({ kind: 'captured' });

    // A story file changed since the app's code loaded: reload first, and only once.
    vi.advanceTimersByTime(30);
    changedAt = Date.now();
    await expect(handOver(captureStory())).resolves.toEqual({
      restartIntoTesting: true,
      storyId: STORY,
    });
    vi.advanceTimersByTime(30);
    await app.startsItsJavaScript();
    await app.waitsForACapture(testing());
    await expect(app.nextCaptureInstruction()).resolves.toEqual(handed);
    await answers({ kind: 'captured' });
    expect(reloads()).toHaveLength(0);

    // An edit while a scene capture waits is no reload.
    await expect(handOver(captureScene())).resolves.toEqual(handedScene);
    running.line.filesChanged(['src/Inbox.js']);
    await answers(SCENE_RECORD);
    expect(reloads()).toHaveLength(0);

    // The scene is left on the app. A file the CLI or Sherlo saves is no edit; an edit reloads once,
    // also of a scene file in the .sherlo folder.
    running.line.filesChanged(['.sherlo/captures/one/screen.png', '/app/.sherlo/captures/x.json']);
    running.line.filesChanged(['node_modules/.cache/sherlo/scenes.json']);
    running.line.filesChanged(['.sherlo/scenes/inbox/Inbox.scenes.tsx']);
    running.line.filesChanged(['.sherlo/scenes/inbox/Inbox.scenes.tsx']);
    await expect(app.nextMessage('reload-after-edit')).resolves.toEqual({
      action: 'reload-after-edit',
      sceneId: SCENE,
    });
    expect(reloads()).toHaveLength(1);

    // Its new JavaScript is handed the scene again.
    await app.startsItsJavaScript();
    await app.waitsForACapture(testing());
    await expect(app.nextCaptureInstruction()).resolves.toEqual(handedScene);
    await answers(SCENE_RECORD);

    // A story handed since: the scene is no longer what the app shows.
    await handOver(captureStory(OTHER_STORY));
    await answers({ kind: 'captured' });
    running.line.filesChanged(['src/Inbox.js']);
    await handOver(captureStory());
    expect(reloads()).toHaveLength(1);

    // What the bundler says changed: the story or scene files its bundle loads, on disk.
    for (const [file, withStorybook] of [
      ['src/Button.stories.tsx', true],
      ['src/Inbox.scenes.tsx', false],
    ] as const) {
      const project = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-changed-since-'));
      toCloseAfterTheTest.push(() => fs.rmSync(project, { recursive: true, force: true }));
      fs.mkdirSync(path.join(project, 'src'));
      fs.writeFileSync(path.join(project, file), 'export default {};\n');
      if (withStorybook) {
        fs.mkdirSync(path.join(project, '.rnstorybook'));
        fs.writeFileSync(
          path.join(project, '.rnstorybook', 'storybook.requires.ts'),
          "const entries = [{ titlePrefix: '', directory: './src', req: require.context('../src', true, /\\.stories\\.tsx$/) }];\n"
        );
      }
      const modifiedAt = Date.now() - 10_000;
      fs.utimesSync(path.join(project, file), modifiedAt / 1000, modifiedAt / 1000);

      expect(aStoryOrSceneFileChangedSince(project, {}, modifiedAt - 1000)).toBe(
        path.normalize(file)
      );
      expect(aStoryOrSceneFileChangedSince(project, {}, modifiedAt + 1000)).toBe(false);
    }
  });

  it('testing mode reaches an app not yet in it, and an unknown scene is refused', async () => {
    // The driver asks first, and the app arrives to find it waiting.
    const first = await startALineWithBoth();
    await first.app.waitsForACapture({ mode: 'default', stories: [STORY], answer: { kind: 'x' } });
    await expect(first.app.nextCaptureInstruction()).resolves.toEqual({});
    void first.driver.ask(captureStory());
    await first.driver.settled();
    await first.app.waitsForACapture({ mode: 'default', stories: [STORY], answer: null });
    await expect(first.app.nextCaptureInstruction()).resolves.toEqual({
      restartIntoTesting: true,
      storyId: STORY,
    });

    // A scene is carried by the restart too, and then handed as a sceneId, never checked against
    // the stories.
    const { app, driver } = await startALineWithBoth();
    await app.waitsForACapture({ mode: 'default', stories: [STORY], answer: null });
    const reply = driver.ask(captureScene());
    await expect(app.nextCaptureInstruction()).resolves.toEqual({
      restartIntoTesting: true,
      storyId: SCENE,
    });
    await app.waitsForACapture({ mode: 'testing', stories: [STORY], answer: null });
    await expect(app.nextCaptureInstruction()).resolves.toEqual({
      sceneId: SCENE,
      settings: SETTINGS,
    });
    await app.waitsForACapture(testing(SCENE_RECORD));
    await expect(reply).resolves.toEqual(SCENE_RECORD);

    // A scene the bundle does not hold is refused once the app is in testing mode.
    const held = ['home--welcome', SCENE];
    const third = await startALineWithBoth();
    const wait = { stories: null, scenes: held, answer: null };
    await third.app.waitsForACapture({ mode: 'default', ...wait });
    const refused = third.driver.ask(captureScene('inbox--menu-open'));
    await expect(third.app.nextCaptureInstruction()).resolves.toEqual({
      restartIntoTesting: true,
      storyId: 'inbox--menu-open',
    });
    await third.app.waitsForACapture({ mode: 'testing', ...wait });
    await expect(third.app.nextCaptureInstruction()).resolves.toEqual({});
    await expect(refused).resolves.toEqual({ kind: 'no-such-story', known: held });
  });

  it('a later wait replaces the earlier one, and an ask goes to the newest app', async () => {
    const running = await startALine();
    const driver = await connectADriver(running);
    const scroll = { action: 'askTheApp', ask: { action: 'is-scrollable' } };
    await expect(driver.ask(scroll)).resolves.toEqual({ kind: 'no-app' });

    // The JavaScript waits, is reloaded, and waits again on the same connection: one answer only.
    const app = await connectAnApp(running);
    await app.waitsForAStory(appSays([STORY], true));
    await app.waitsForAStory(appSays([STORY], true));
    await driver.ask({ action: 'openStory', storyId: STORY });
    await expect(app.nextLetterboxAnswer()).resolves.toEqual({ storyId: STORY });
    await app.waitsForAStory(appSays(STORIES, true, STORY));
    await driver.ask({ action: 'openStory', storyId: OTHER_STORY });
    await expect(app.nextLetterboxAnswer()).resolves.toEqual({ storyId: OTHER_STORY });

    const newer = await connectAnApp(running);
    await newer.logs('hello');
    const reply = driver.ask(scroll);
    const asked = await newer.nextMessage('is-scrollable');
    await newer.says({ action: 'scroll-answer', askId: asked.askId, scrollable: true });
    await expect(reply).resolves.toEqual({ kind: 'answered', answer: { scrollable: true } });
    expect(app.actionsSent()).not.toContain('is-scrollable');
  });

  it('restarts are counted once with their cause', async () => {
    const began = (count: number) =>
      `Sherlo bundler: the app took the capture instruction for ${SCENE} and started over (restart ${count}).`;
    const launch = { ...captureScene(), launchedAt: 1 };

    /** An app handed a scene capture it takes while in `mode`, which then starts over. */
    async function startedOver(mode: string, changed: boolean | string = false) {
      const both = await startALineWithBoth({ storyFileChangedSince: () => changed });
      await both.app.waitsForACapture({ ...testing(), mode });
      void both.driver.ask(launch);
      await both.app.nextCaptureInstruction();
      await both.app.startsItsJavaScript();
      await both.app.waitsForACapture(testing());
      await both.app.nextCaptureInstruction();
      return both;
    }

    const { running, app } = await startedOver('default');
    // Nobody asked for the next one: the app took the scene and started over.
    await app.startsItsJavaScript();
    await app.waitsForACapture(testing());
    await app.nextCaptureInstruction();
    await expect(readFeed(running)).resolves.toEqual({
      lines: [
        `${began(1)} Sherlo asked for it, because the app was in default mode, not testing mode.`,
        `${began(2)} Sherlo did not ask for it.`,
      ],
      restarts: 2,
    });

    // What Metro sees while a scene is captured is written too, by path.
    running.line.filesChanged(['a.ts', 'b.ts']);
    running.line.filesChanged(['1.ts', '2.ts', '3.ts', '4.ts', '5.ts', '6.ts', '7.ts']);
    expect((await readFeed(running)).lines).toEqual([
      'Sherlo bundler: Metro saw a.ts, b.ts change while the scene was captured.',
      'Sherlo bundler: Metro saw 1.ts, 2.ts, 3.ts, 4.ts, 5.ts and 2 more change while the scene was captured.',
    ]);

    const causes: Array<[string, boolean | string, string]> = [
      ['', false, 'the app was in an unknown mode, not testing mode'],
      [
        'testing',
        'src/inbox/Inbox.stories.tsx',
        'the story file src/inbox/Inbox.stories.tsx changed',
      ],
      ['testing', true, 'a story file changed'],
    ];
    for (const [mode, changed, cause] of causes) {
      const next = await startedOver(mode, changed);
      expect((await readFeed(next.running)).lines).toEqual([
        `${began(1)} Sherlo asked for it, because ${cause}.`,
      ]);
    }

    // An app that leaves after taking the instruction is counted once.
    const gone = await startALineWithBoth();
    await gone.app.waitsForACapture(testing());
    await expect(readFeed(gone.running)).resolves.toEqual({ lines: [] });
    void gone.driver.ask(launch);
    await gone.app.nextCaptureInstruction();
    gone.app.leaves();
    const lines: string[] = [];
    await vi.waitFor(async () => {
      const feed = await readFeed(gone.running);
      lines.push(...feed.lines);
      expect(feed.restarts).toBe(1);
    });
    expect(lines).toEqual([`${began(1)} Sherlo did not ask for it.`]);

    // The reload an edit causes is one line, however many edits follow.
    const edited = await startALineWithBoth();
    await edited.app.waitsForACapture(testing());
    void edited.driver.ask(launch);
    await edited.app.nextCaptureInstruction();
    await edited.app.waitsForACapture(testing(SCENE_RECORD));
    await edited.app.nextCaptureInstruction();
    await edited.app.waitsForACapture(testing());
    edited.running.line.filesChanged(['src/inbox/Inbox.scene.tsx']);
    edited.running.line.filesChanged(['src/inbox/Inbox.scene.tsx']);
    await edited.app.nextMessage('reload-after-edit');
    expect((await readFeed(edited.running)).lines).toEqual([
      'Sherlo bundler: told the app to reload after an edit',
    ]);
  });

  it('the log feed hands lines oldest first and drops the oldest past its cap', async () => {
    const running = await startALine();
    await expect(readFeed(running)).resolves.toEqual({ lines: [] });
    const app = await connectAnApp(running);

    for (let lineNumber = 1; lineNumber < 1001; lineNumber += 1) {
      void app.logs(`line ${lineNumber}`);
    }
    await app.logs('line 1001');

    const { lines } = await readFeed(running);
    expect(lines).toHaveLength(1000);
    expect(lines.slice(0, 2)).toEqual(['line 2', 'line 3']);
    expect(lines[999]).toBe('line 1001');
    // A read drains the feed.
    await expect(readFeed(running)).resolves.toEqual({ lines: [] });
  });

  it('the line requires no file and no package, so a byte copy of it runs alone', () => {
    const lineSource = fs.readFileSync(
      path.join(__dirname, '../../../metro/sherloLine.js'),
      'utf8'
    );

    expect(lineSource).not.toMatch(/\brequire\s*\(/);
    expect(lineSource).not.toMatch(/^\s*import\b/m);
  });
});
