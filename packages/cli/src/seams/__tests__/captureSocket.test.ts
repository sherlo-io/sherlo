/**
 * `sherlo capture` asks a running app for a story through the bundler. Here the bundler is a real
 * server on a free port with the SDK's own line on it, the app is a pretend one on a socket of its
 * own, and the phone tools are fake programs.
 */
import * as http from 'http';
import type { AddressInfo } from 'net';
import WebSocket, { WebSocketServer } from 'ws';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  attach,
  BUNDLER_STAMP,
  LINE_PATH,
  PROTOCOL_VERSION,
} from '../../../../react-native-storybook/metro/sherloLine';
import type { WebSocketServerClass } from '../../../../react-native-storybook/metro/sherloLine';
import { openOutsideWorld } from '../../__tests__/outsideWorld';
import { keptLeft, liveCaptureSocket, nameWhereItCrashed, STABILIZATION_SETTINGS } from '..';

const STORY = 'components-button--primary';
const OTHER_STORY = 'components-avatar--basic';
const TREE = { primitive: 'RCTView', components: [], children: [] };
const PLAIN_ANSWER = {
  kind: 'captured',
  storyId: STORY,
  settled: { ms: 120, frames: 6 },
  tree: TREE,
};

let world: Awaited<ReturnType<typeof openOutsideWorld>>;
let platform: PropertyDescriptor;
const closers: (() => Promise<void>)[] = [];

beforeEach(async () => {
  world = await openOutsideWorld();
  platform = Object.getOwnPropertyDescriptor(process, 'platform')!;
  Object.defineProperty(process, 'platform', { value: 'darwin' });
});

afterEach(async () => {
  while (closers.length) await closers.pop()!();
  Object.defineProperty(process, 'platform', platform);
  await world.close();
});

/** Long enough for a message just sent to have reached the server on the other side. */
const arrives = () => new Promise((landed) => setTimeout(landed, 40));

/** A bundler's server, closed with every connection when the test ends. */
async function listen(server: http.Server, sockets: () => WebSocketServer): Promise<number> {
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  closers.push(
    () =>
      new Promise<void>((closed) => {
        sockets().clients.forEach((client) => client.terminate());
        (server as { closeAllConnections?: () => void }).closeAllConnections?.();
        server.close(() => closed());
      })
  );
  return (server.address() as AddressInfo).port;
}

/** Answers the plain GET a tool tries before the socket, and the bundler's `/symbolicate`. */
function serveHttp(mappedFrames?: object[]) {
  return (request: http.IncomingMessage, response: http.ServerResponse) => {
    const body =
      request.url === LINE_PATH
        ? { protocolVersion: PROTOCOL_VERSION }
        : request.url === '/symbolicate' && mappedFrames
          ? { stack: mappedFrames }
          : undefined;
    response.writeHead(body ? 200 : 404, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify(body ?? {}));
  };
}

/** A bundler with the SDK's line on it. */
async function startBundler(mappedFrames?: object[]) {
  const server = http.createServer(serveHttp(mappedFrames));
  let line: WebSocketServer;
  class RememberedLine extends WebSocketServer {
    constructor(...args: ConstructorParameters<typeof WebSocketServer>) {
      super(...args);
      line = this;
    }
  }
  attach(server, RememberedLine as unknown as WebSocketServerClass, { appHoldMs: 200 });
  return listen(server, () => line);
}

/** An app on the line: it says hello, then waits for captures and logs. */
async function connectApp(port: number) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}${LINE_PATH}`);
  const waiting: ((instruction: unknown) => void)[] = [];
  socket.on('message', (data) => {
    const { action, ...instruction } = JSON.parse(data.toString());
    if (action === 'captureInstruction') waiting.shift()?.(instruction);
  });
  await new Promise((opened) => socket.once('open', opened));
  const send = (message: object) => socket.send(JSON.stringify(message));
  send({
    action: 'hello',
    protocolVersion: PROTOCOL_VERSION,
    nativeVersion: 'test',
    jsVersion: null,
  });

  return {
    /** Says what the app recorded last and waits for the next instruction. */
    wait(answer: unknown = null, { stories = [STORY], codeStamp = BUNDLER_STAMP } = {}) {
      const instruction = new Promise((resolve) => waiting.push(resolve));
      send({ action: 'waitForACapture', mode: 'testing', stories, answer, codeStamp });
      return instruction;
    },
    async log(text: string) {
      send({ action: 'log', line: text });
      await arrives();
    },
  };
}

async function startApp(mappedFrames?: object[]) {
  const port = await startBundler(mappedFrames);
  return { port, app: await connectApp(port) };
}

const ask = (port: number, storyId = STORY) =>
  liveCaptureSocket.captureStory({ storyId, port, settings: STABILIZATION_SETTINGS });

/** One whole capture: the app waits, the tool asks, the app comes back with what it recorded. */
async function capture(
  { port, app }: Awaited<ReturnType<typeof startApp>>,
  recorded: unknown,
  storyId = STORY
) {
  const handed = app.wait(null, { stories: [storyId] });
  await arrives();
  const asked = ask(port, storyId);
  await handed;
  void app.wait(recorded, { stories: [storyId] });
  return asked;
}

describe('the answer of a running app', () => {
  it('the bundler relay keeps nothing between captures', async () => {
    const running = await startApp();

    for (const [storyId, primitive, ms] of [
      [STORY, 'RCTView', 120],
      [OTHER_STORY, 'RCTTextView', 340],
    ] as const) {
      const handed = running.app.wait(null, { stories: [storyId] });
      await arrives();
      const asked = ask(running.port, storyId);
      expect(await handed).toEqual({ storyId, settings: STABILIZATION_SETTINGS });
      const tree = { ...TREE, primitive };
      void running.app.wait(
        { kind: 'captured', storyId, settled: { ms, frames: 6 }, tree },
        { stories: [storyId] }
      );

      expect(await asked).toEqual({ kind: 'captured', storyId, settled: { ms, frames: 6 }, tree });
    }
  });

  describe('it says why nothing came back', () => {
    it('no bundler on the port', async () => {
      const port = await startBundler();
      await closers.pop()!();

      expect(await ask(port)).toEqual({ kind: 'no-bundler' });
    });

    it('a bundler no app ever reached', async () => {
      expect(await ask(await startBundler())).toEqual({ kind: 'no-app' });
    });

    it('an app running code an earlier bundler served', async () => {
      const { port, app } = await startApp();
      void app.wait(null, { codeStamp: 'an-earlier-bundler' });
      await arrives();

      expect(await ask(port)).toMatchObject({ kind: 'no-app', why: 'old-code' });
    });

    it('an app asking for its bundler on another port', async () => {
      world.project({
        'app.json': JSON.stringify({ expo: { ios: { bundleIdentifier: 'com.example.chat' } } }),
      });
      world.programs.on('xcrun', {
        argsInclude: 'list',
        stdout: JSON.stringify({ devices: { ios: [{ udid: 'UDID-1', state: 'Booted' }] } }),
      });
      world.programs.on('xcrun', { argsInclude: 'get_app_container', stdout: '/apps/Chat.app\n' });
      world.programs.on('xcrun', {
        argsInclude: 'RCT_jsLocation',
        code: 1,
        stderr: 'no such pair',
      });
      world.programs.on('adb', { argsInclude: 'devices', stdout: 'List of devices attached\n' });
      const { port, app } = await startApp();
      void app.wait(null, { codeStamp: 'the-code-built-into-the-app' });
      await arrives();

      expect(await ask(port)).toMatchObject({
        kind: 'no-app',
        appAsks: { platform: 'ios', port: 8081 },
      });
    });

    it('a story the app does not have, with the stories it does have', async () => {
      const answer = await capture(await startApp(), {
        kind: 'no-such-story',
        known: [OTHER_STORY, 7],
      });

      expect(answer).toEqual({ kind: 'no-such-story', known: [OTHER_STORY] });
    });
  });

  describe('every part of the app’s answer is read', () => {
    it('brings back all a newer app sends', async () => {
      const sent = {
        ...PLAIN_ANSWER,
        parts: 3,
        hasNetworkImage: true,
        density: 2.75,
        fontScale: 1.3,
        waited: {
          metadata: { outcome: 'first-check', ms: 1 },
          storyViews: { outcome: 'polled', ms: 200, rereads: 4 },
        },
        root: { at: 'story', nodeCount: 2 },
        tree: {
          primitive: 'RCTView',
          components: ['Card', 7],
          testID: 'card',
          size: { width: 100, height: 40 },
          style: { opacity: 0.5 },
          props: { placeholder: 'Email', numberOfLines: 2, accessibilityLabel: 'Card', other: 1 },
          children: [{ primitive: 'RCTText', text: 'Hello', size: { width: 'wide' } }],
        },
      };

      expect(await capture(await startApp(), sent)).toEqual({
        ...sent,
        tree: {
          primitive: 'RCTView',
          components: ['Card'],
          size: { width: 100, height: 40 },
          style: { opacity: 0.5 },
          props: {
            testID: 'card',
            placeholder: 'Email',
            numberOfLines: 2,
            accessibilityLabel: 'Card',
          },
          children: [{ primitive: 'RCTText', components: [], text: 'Hello', children: [] }],
        },
      });
    });

    it('leaves out what an older app never sends', async () => {
      const answer = await capture(await startApp(), PLAIN_ANSWER);

      expect(answer).toStrictEqual({
        kind: 'captured',
        storyId: STORY,
        settled: { ms: 120, frames: 6 },
        tree: TREE,
      });
    });

    const rootReasons: [string, object, object | undefined][] = [
      [
        'nothing was published',
        { cause: 'nothing-published', providerRenderedRelativeToPollMs: -5 },
        { cause: 'nothing-published', providerRenderedRelativeToPollMs: -5 },
      ],
      [
        'no reading named the story',
        {
          cause: 'story-unnamed',
          publishedAtPollStart: true,
          providerRenderedRelativeToPollMs: 12,
          testIdsAtGiveUp: ['other', 3],
        },
        {
          cause: 'story-unnamed',
          publishedAtPollStart: true,
          providerRenderedRelativeToPollMs: 12,
          testIdsAtGiveUp: ['other'],
        },
      ],
      [
        'an older app names no test ids',
        { cause: 'story-unnamed' },
        { cause: 'story-unnamed', publishedAtPollStart: false, testIdsAtGiveUp: [] },
      ],
      [
        'the story is broken',
        { cause: 'story-broken', source: 'fallback-text', generation: 'live' },
        { cause: 'story-broken', source: 'fallback-text', generation: 'live' },
      ],
      ['a cause an older app used', { cause: 'no-metadata' }, undefined],
    ];

    it.each(rootReasons)('says why the whole window was recorded: %s', async (_, reason, read) => {
      const root = { at: 'window', nodeCount: 9 };
      const answer = await capture(await startApp(), {
        ...PLAIN_ANSWER,
        root: { ...root, reason },
      });

      expect(answer).toMatchObject({ kind: 'captured' });
      expect((answer as { root?: unknown }).root).toStrictEqual(
        read ? { ...root, reason: read } : root
      );
    });

    it('keeps in a scene’s record the fakes never used and the fields a partial fake missed', () => {
      expect(
        keptLeft({
          answerFindings: [
            { kind: 'field-missing', operation: 'Chat', path: 'a.b', extra: 1 },
            { kind: 'unheard-of' },
          ],
          loggedErrors: {
            messages: [{ message: 'boom', times: 2 }, { message: 'no count' }],
          },
          unanswered: [{ method: 'GET', url: 'https://a.test/x', scope: 'story' }, { url: 'no' }],
          stillReal: ['react-native-maps', 4],
        })
      ).toEqual({
        answerFindings: [{ kind: 'field-missing', operation: 'Chat', path: 'a.b' }],
        loggedErrors: { messages: [{ message: 'boom', times: 2 }], moreLeftOut: 0 },
        unanswered: [{ method: 'GET', url: 'https://a.test/x', scope: 'story' }],
        stillReal: ['react-native-maps'],
      });
    });
  });

  describe('a broken or crashing app is reported', () => {
    const error = { name: 'TypeError', message: 'undefined is not a function' };

    it.each([
      [
        'story files that threw as they loaded',
        {
          kind: 'no-such-story',
          known: [],
          brokenFiles: [{ file: 'Button.stories.tsx', error }, { file: 7 }, 'nope'],
        },
        { kind: 'no-such-story', known: [], brokenFiles: [{ file: 'Button.stories.tsx', error }] },
      ],
      [
        'views that never stopped changing',
        { ...PLAIN_ANSWER, settled: 'timed-out', changing: ['Spinner'] },
        { kind: 'captured', settled: 'timed-out', changing: ['Spinner'] },
      ],
      [
        'real code and requests no mock answered',
        {
          ...PLAIN_ANSWER,
          stillReal: ['react-native-maps'],
          unanswered: [{ method: 'GET', url: 'https://a.test/x' }],
        },
        {
          stillReal: ['react-native-maps'],
          unanswered: [{ method: 'GET', url: 'https://a.test/x' }],
        },
      ],
      [
        'a red error screen, with its words',
        { ...PLAIN_ANSWER, threw: error },
        { kind: 'captured', threw: error },
      ],
      ['a crash as the app started', { kind: 'crashed', error }, { kind: 'crashed', error }],
      ['a crash without words', { kind: 'crashed' }, { kind: 'crashed', storyId: STORY }],
    ])('%s', async (_, recorded, expected) => {
      const answer = await capture(await startApp(), recorded);

      expect(answer).toMatchObject(expected);
      if (!('error' in expected)) expect(answer).not.toHaveProperty('error');
    });

    it('a crash names the file and line in the app’s own code, and the data it was reading', async () => {
      const mapped = [
        { file: '/work/app/node_modules/react/index.js', lineNumber: 1, column: 1 },
        { file: '/work/app/src/Profile.tsx', lineNumber: 12, column: 3 },
      ];
      const running = await startApp(mapped);
      const frame = (column: number) =>
        `    at render (http://localhost:${running.port}/index.bundle?platform=ios:1:${column})`;
      const answer = await capture(running, {
        kind: 'crashed',
        error: {
          name: 'TypeError',
          message: "undefined is not an object (evaluating 'user.profile.name')",
          componentStack: '   ',
          stack: ['TypeError: boom', frame(100), frame(200)].join('\n'),
        },
      });
      if (answer.kind !== 'crashed') throw new Error(`not a crash: ${answer.kind}`);

      expect(await nameWhereItCrashed(answer.error!, running.port, '/work/app')).toEqual({
        name: 'TypeError',
        message: "undefined is not an object (evaluating 'user.profile.name')",
        file: 'src/Profile.tsx',
        line: 12,
        dataPath: 'user.profile.name',
      });

      // Hermes words the same crash another way, and may send no frame at all.
      const hermes = {
        name: 'TypeError',
        message: "Cannot read properties of undefined (reading 'name')",
      };
      expect(await nameWhereItCrashed(hermes, running.port, '/work/app')).toEqual({
        ...hermes,
        dataPath: 'name',
      });
    });
  });

  describe('app log lines are reported once', () => {
    it('gives each line to the capture that saw it, and no field when there is none', async () => {
      const running = await startApp();
      await running.app.log('12:00:00: storybook style');
      await running.app.log('12:00:01: attempt to test story');

      const first = await capture(running, PLAIN_ANSWER);
      const second = await capture(running, PLAIN_ANSWER);

      expect(first).toMatchObject({
        logs: ['12:00:00: storybook style', '12:00:01: attempt to test story'],
      });
      expect(second).not.toHaveProperty('logs');
    });

    it('carries the lines of an app that crashed', async () => {
      const running = await startApp();
      await running.app.log('12:00:00: paint barrier error');

      expect(await capture(running, { kind: 'crashed' })).toEqual({
        kind: 'crashed',
        storyId: STORY,
        logs: ['12:00:00: paint barrier error'],
      });
    });

    it('reads a log it cannot make out as silence', async () => {
      const server = http.createServer(serveHttp());
      const sockets = new WebSocketServer({ server, path: LINE_PATH });
      sockets.on('connection', (socket) => {
        socket.on('message', (data) => {
          const { action, askId } = JSON.parse(data.toString());
          const reply = action === 'captureStory' ? PLAIN_ANSWER : { lines: 'not a list' };
          socket.send(JSON.stringify({ action: 'reply', askId, reply }));
        });
      });
      const port = await listen(server, () => sockets);

      const answer = await ask(port);

      expect(answer).toMatchObject({ kind: 'captured', storyId: STORY });
      expect(answer).not.toHaveProperty('logs');
    });
  });
});
