/**
 * `sherlo open`: a story, or a scene, put on the screen of the running app, and what the command
 * prints and exits with. The bundler is a real server on a free port and the phone tools are fake
 * programs that record what they were told.
 */
import * as http from 'http';
import type { AddressInfo } from 'net';
import { WebSocketServer } from 'ws';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LINE_PATH } from '../../../../../react-native-storybook/metro/sherloLine';
import { openOutsideWorld, type OutsideWorld } from '../../../__tests__/outsideWorld';
import { EXIT_BLOCK } from '../../../helpers';
import open, { type OpenOptions } from '..';

const STORY = 'components-button--primary';
const APP = 'com.example.chat';
/** A question the bundler hears and never answers. */
const SILENCE = Symbol('silence');

/** How long a signal is waited for: a test's own time limit. */
const PATIENCE = { interval: 10, timeout: 5000 };

let world: OutsideWorld;
const closers: (() => unknown)[] = [];

beforeEach(async () => {
  world = await openOutsideWorld();
  world.project();
});

afterEach(async () => {
  while (closers.length) await closers.pop()!();
  await world.close();
});

/** A bundler with Sherlo's address on it, which answers the question as `reply` says. */
async function bundler(reply: unknown) {
  const asked: unknown[] = [];
  const server = http.createServer((request, response) => {
    asked.push(`${request.method} ${request.url}`);
    response.writeHead(request.url === LINE_PATH ? 200 : 404, {
      'Content-Type': 'application/json',
    });
    response.end(JSON.stringify({ protocolVersion: 1 }));
  });
  const sockets = new WebSocketServer({ server, path: LINE_PATH });
  sockets.on('connection', (socket) => {
    asked.push('socket');
    socket.on('message', (data) => {
      const { askId, ...question } = JSON.parse(data.toString());
      asked.push(question);
      if (reply !== SILENCE) socket.send(JSON.stringify({ action: 'reply', askId, reply }));
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const port = String((server.address() as AddressInfo).port);
  const close = () =>
    new Promise<void>((closed) => {
      sockets.clients.forEach((client) => client.terminate());
      (server as { closeAllConnections?: () => void }).closeAllConnections?.();
      server.close(() => closed());
    });
  closers.push(() => server.listening && close());
  /** Whether the asker is still on the line: it answers a ping, and one that gave up hangs up. */
  const stillOnTheLine = () =>
    new Promise<boolean>((answered) => {
      const [asker] = sockets.clients;
      if (!asker) return answered(false);
      asker.once('pong', () => answered(true));
      asker.once('close', () => answered(false));
      asker.ping();
    });
  return { port, asked, close, stillOnTheLine };
}

/** A port some other server holds: nothing of Sherlo's is on it. */
async function foreignServer(): Promise<string> {
  const server = http.createServer((_request, response) => {
    response.writeHead(404);
    response.end('not here');
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  closers.push(() => new Promise((closed) => server.close(closed)));
  return String((server.address() as AddressInfo).port);
}

const openWith = (options: OpenOptions) => world.run(() => open(options));

it('it asks the bundler first, then posts the story', async () => {
  const { port, asked } = await bundler({ kind: 'handed-over', storyId: STORY, rendered: 'yes' });

  const run = await openWith({ story: STORY, wait: true, timeout: '5', port });

  expect(asked).toEqual([
    `GET ${LINE_PATH}`,
    'socket',
    { action: 'openStory', storyId: STORY, wait: true, timeoutSeconds: 5 },
  ]);
  expect(run.output).toContain(`${STORY} is on screen`);
  expect(run.output).toContain('Next: `npx sherlo capture` records it the way a test run would.');
  expect(run.exitCode).toBe(0);
});

it('a story sent without waiting says how to wait for it, after 30 seconds by default', async () => {
  const { port, asked } = await bundler({
    kind: 'handed-over',
    storyId: STORY,
    rendered: 'not-waited',
  });

  const run = await openWith({ story: STORY, port });

  expect(asked[2]).toEqual({
    action: 'openStory',
    storyId: STORY,
    wait: false,
    timeoutSeconds: 30,
  });
  expect(run.output).toContain('Next: `npx sherlo open --story <id> --wait` waits until');
  expect(run.exitCode).toBe(0);
});

it('an unknown story lists the known ones', async () => {
  const known = ['a--one', 'a--two', 'a--three', 'a--four', 'a--five', 'a--six'];
  const { port } = await bundler({ kind: 'no-such-story', known });

  const run = await openWith({ story: STORY, port });

  expect(run.output).toContain(`No story ${STORY} in this app`);
  expect(run.output).toContain('This app has:\n  a--one\n  a--two\n  a--three\n  a--four\n');
  expect(run.output).toContain('... and 2 more');
  expect(run.output).not.toContain('a--five');
  expect(run.exitCode).toBe(EXIT_BLOCK);
});

it('no bundler, no app and a story that never drew each say their own thing', async () => {
  const gone = await bundler(SILENCE);
  await gone.close();
  const noApp = 'and no Sherlo app is attached to it';

  const cases: [string, string[]][] = [
    [gone.port, [`No bundler on port ${gone.port}`, 'Start your app with the bundler running']],
    [(await bundler({ kind: 'no-app' })).port, [noApp, 'Open the app on a device or simulator']],
    [(await bundler({ hello: 'from somewhere else' })).port, [noApp]],
    [await foreignServer(), [noApp]],
    [
      (await bundler({ kind: 'handed-over', storyId: STORY, rendered: 'timed-out' })).port,
      [`${STORY} was sent, and the app did not report it within 7s`],
    ],
  ];

  for (const [port, words] of cases) {
    const run = await openWith({ story: STORY, wait: true, timeout: '7', port });

    for (const word of words) expect(run.output).toContain(word);
    expect(run.exitCode).toBe(EXIT_BLOCK);
  }
});

it('a silent bundler is waited for as many seconds as asked, and a little more', async () => {
  const { port, asked, stillOnTheLine } = await bundler(SILENCE);
  await world.clock.freeze('2026-01-01T00:00:00Z');

  let ended = false;
  const running = openWith({ story: STORY, wait: true, timeout: '10', port });
  running.then(() => (ended = true));
  await expect.poll(() => asked.length, PATIENCE).toBe(3);

  await world.clock.advance(11_000);
  expect(await stillOnTheLine()).toBe(true);
  expect(ended).toBe(false);

  await world.clock.advance(1_000);
  const run = await running;
  expect(run.output).toContain('the app did not report it within 10s');
  expect(run.exitCode).toBe(EXIT_BLOCK);
});

it('a story that drew and threw says what it threw, and the command still succeeds', async () => {
  const threw = { name: 'TypeError', message: "Cannot read property 'label' of undefined" };
  const { port } = await bundler({ kind: 'handed-over', storyId: STORY, rendered: 'yes', threw });

  const run = await openWith({ story: STORY, wait: true, port });

  expect(run.output).toContain(`${STORY} is on screen, and it threw while rendering`);
  expect(run.output).toContain("  TypeError: Cannot read property 'label' of undefined");
  expect(run.output).toContain('The app is showing that error in place of the story.');
  expect(run.exitCode).toBe(0);
});

it('a scene opens on a clean device set up as its file asks, until the command is stopped', async () => {
  world.project({
    'app.json': JSON.stringify({ expo: { android: { package: APP } } }),
    'chat.scenes.tsx':
      'export default scenes({ scenes: { Open: { given: [{ device: { location: { latitude: 52.5, longitude: 13.4 } } }] } } });\n',
  });
  world.programs.on('adb', { stdout: '' });
  world.programs.on('adb', {
    argsInclude: ['dumpsys', 'location'],
    stdout: 'last location=Location[gps 40.5,-70.25 hAcc=5]\n',
  });
  world.programs.on('adb', {
    argsInclude: ['devices'],
    stdout: 'List of devices attached\nemulator-5554\tdevice\n',
  });
  world.programs.on('adb', {
    argsInclude: ['path', APP],
    stdout: 'package:/data/app/base.apk\n',
  });
  world.programs.on('adb', {
    argsInclude: ['resolve-activity'],
    stdout: `priority=0 preferredOrder=0 match=0x108000\n${APP}/.ChatActivity\n`,
  });
  world.programs.on('xcrun', { stdout: '{"devices":{}}' });
  const { port } = await bundler({
    kind: 'scene',
    sceneId: 'chat--open',
    bootMs: 1800,
    reached: { route: ['ChatStack', 'Chat'], ms: 900 },
    settled: { ms: 1500, frames: 6 },
    tree: { primitive: 'RCTView', components: [], children: [] },
  });
  const ran = () => world.programs.calls().map(({ args }) => args.join(' '));
  const listening = process.listeners('SIGINT');
  const exits: unknown[] = [];

  let stopped = false;
  const running = world.run(async () => {
    // Stopping the command ends the process; here it is only noted, so the run can be read after.
    vi.spyOn(process, 'exit').mockImplementation(((code: number) => exits.push(code)) as never);
    const printed = () => vi.mocked(console.log).mock.calls.join('\n');
    const opened = open({ scene: 'chat--open', port }).then(() => (stopped = true));
    const holding = () =>
      process.listeners('SIGINT').some((listener) => !listening.includes(listener));
    await expect.poll(holding, PATIENCE).toBe(true);
    // The scene's answer comes at once: the command says so and is holding the device.
    await expect.poll(printed, PATIENCE).toContain('is on screen');
    expect(ran().join('\n')).toContain('am start');
    expect(stopped).toBe(false);
    const toldWhileOpen = ran().length;

    for (const listener of process.listeners('SIGINT')) {
      if (!listening.includes(listener)) listener('SIGINT');
    }
    await opened;
    return toldWhileOpen;
  });

  const run = await running;
  expect(run.error?.message).toBeUndefined();
  expect(run.output).toContain('chat--open is on screen, booted fresh at ChatStack › Chat');
  const before = ran().slice(0, run.value);
  const after = ran().slice(run.value);
  // The app's data is wiped and animations are off; stopping puts the animation speed back.
  expect(before.join('\n')).toContain(`run-as ${APP} find . -mindepth 1`);
  expect(before.join('\n')).toContain('settings put global animator_duration_scale 0');
  expect(after.join('\n')).toContain('settings delete global animator_duration_scale');
  // So is where the phone is: moved as the scene asks, and moved back.
  expect(before.join('\n')).toContain('geo fix 13.4 52.5');
  expect(after.join('\n')).toContain('geo fix -70.25 40.5');
  expect(exits).toEqual([130]);
  expect(run.exitCode).toBe(0);
});

it('mixed options, a port alone and a timeout that is no number are refused first', async () => {
  const { port, asked } = await bundler({ kind: 'no-app' });

  const refusals: [OpenOptions, string][] = [
    [{ scene: 'chat--open', story: STORY, port }, '--scene'],
    [{ port }, '`--port` needs a story or a scene to open.'],
    [{ story: STORY, timeout: 'soon', port }, '`--timeout` takes a number of seconds, and `soon`'],
    [{ story: STORY, timeout: '0', port }, '`--timeout` takes a number of seconds, and `0`'],
  ];

  for (const [options, words] of refusals) {
    const run = await openWith(options);

    expect(run.error?.message).toContain(words);
    expect(run.exitCode).toBe(1);
  }
  expect(asked).toEqual([]);
  expect(world.programs.calls()).toEqual([]);
});
