/**
 * What `sherlo capture` leaves in the project's `.sherlo/captures`, how one run is set against the
 * last, and the runs over more than one scene. The bundler is a real server on a free port, and the
 * phone tools are one small fake program.
 */
import * as fs from 'fs';
import * as http from 'http';
import type { AddressInfo } from 'net';
import path from 'path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { WebSocketServer } from 'ws';
import { LINE_PATH } from '../../../../../react-native-storybook/metro/sherloLine';
import { openOutsideWorld, type OutsideWorld } from '../../../__tests__/outsideWorld';
import { EXIT_BLOCK } from '../../../helpers/exitCodes';
import capture from '..';

const STORY = 'components-button--primary';
const SCENE = 'chat--open';
const APP = 'com.example.chat';
const SETTLED = { ms: 1400, frames: 6 };
const TREE = { primitive: 'View', components: ['Button'], children: [] };
const A_SCENE = {
  kind: 'scene',
  sceneId: SCENE,
  bootMs: 900,
  reached: { route: ['Chat'], ms: 300 },
  play: [],
  settled: SETTLED,
  tree: TREE,
};
const NEVER_READY = {
  kind: 'never-reached',
  sceneId: SCENE,
  ready: 'chat-ready',
  stayedOn: ['Chat'],
  likelyCause: [],
};
const THREW = { ...A_SCENE, threw: { name: 'TypeError', message: 'boom' } };

type Options = Parameters<typeof capture>[0];

let world: OutsideWorld;
let platform: PropertyDescriptor;
let port: string;
let closeBundler: () => Promise<unknown>;
/** What the pretend app answers, given the question about a story or a scene. */
let answers: (question: { sceneId?: string }) => unknown;

beforeEach(async () => {
  world = await openOutsideWorld();
  platform = Object.getOwnPropertyDescriptor(process, 'platform')!;
  Object.defineProperty(process, 'platform', { value: 'darwin' });
  answers = () => A_SCENE;
  world.project({
    'app.json': JSON.stringify({ expo: { android: { package: APP } } }),
    // Where the emulator's model and Android version are read from.
    'android-home/avd/Pixel_XL_API_31.avd/config.ini':
      'hw.device.name=pixel_xl\nimage.sysdir.1=system-images/android-31/google_apis/arm64-v8a/\n',
  });
  phone();
  process.env.ANDROID_USER_HOME = at('android-home');
  process.env.ANDROID_AVD_HOME = '';

  const server = http.createServer((request, response) => {
    response.writeHead(request.url === LINE_PATH ? 200 : 404, {
      'Content-Type': 'application/json',
    });
    response.end(JSON.stringify({ protocolVersion: 1 }));
  });
  const sockets = new WebSocketServer({ server, path: LINE_PATH });
  sockets.on('connection', (socket) =>
    socket.on('message', (data) => {
      const { askId, ...question } = JSON.parse(data.toString());
      const reply =
        question.action === 'captureStory' || question.action === 'listStories'
          ? answers(question)
          : // No log lines, and a screen that never scrolls.
            { lines: [] };
      socket.send(JSON.stringify({ action: 'reply', askId, reply }));
    })
  );
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  port = String((server.address() as AddressInfo).port);
  closeBundler = () =>
    new Promise((closed) => {
      sockets.clients.forEach((client) => client.terminate());
      (server as { closeAllConnections?: () => void }).closeAllConnections?.();
      server.close(closed);
    });
});

afterEach(async () => {
  await closeBundler();
  Object.defineProperty(process, 'platform', platform);
  await world.close();
});

const at = (file: string) => path.join(process.cwd(), file);

/**
 * One Android emulator, as a shell script that starts far faster than the shared fake's programs: a
 * clean device takes a few dozen calls. `installed: false` is a phone without the app.
 */
function phone({ installed = true }: { installed?: boolean } = {}) {
  const tools = at('phone-tools');
  fs.mkdirSync(tools, { recursive: true });
  const script = [
    '#!/bin/sh',
    'case "${0##*/} $*" in',
    `  'adb devices') printf 'List of devices attached\\nemulator-5554\\tdevice\\n' ;;`,
    `  *'pm path'*) ${installed ? 'echo package:/data/app/base.apk' : 'exit 1'} ;;`,
    `  *resolve-activity*) printf 'priority=0 match=0x108000\\n${APP}/.ChatActivity\\n' ;;`,
    `  *screencap*) printf picture ;;`,
    `  *'emu avd name'*) printf 'Pixel_XL_API_31\\nOK\\n' ;;`,
    `  *'list devices booted'*) echo '{"devices":{}}' ;;`,
    'esac',
    '',
  ].join('\n');
  for (const name of ['adb', 'xcrun']) {
    fs.writeFileSync(path.join(tools, name), script, { mode: 0o755 });
  }
  if (!process.env.PATH!.startsWith(tools)) {
    process.env.PATH = `${tools}${path.delimiter}${process.env.PATH}`;
  }
}

const run = (options: Options) => world.run(() => capture({ port, ...options }));

const captures = () => at(path.join('.sherlo', 'captures'));

/** Every kept capture, oldest first: each folder is named by the time and the id. */
function kept() {
  const folders = fs.existsSync(captures()) ? fs.readdirSync(captures()).sort() : [];
  return folders.map((folder) => {
    const file = (name: string) => path.join(captures(), folder, name);
    const text = (name: string) =>
      fs.existsSync(file(name)) ? fs.readFileSync(file(name), 'utf8') : undefined;
    const json = (name: string) => JSON.parse(text(name) ?? 'null');
    return {
      id: folder.slice(folder.indexOf('_') + 1),
      files: fs.readdirSync(path.join(captures(), folder)).sort(),
      screen: text('screen.png'),
      screenPath: path.relative(process.cwd(), file('screen.png')),
      record: json('record.json'),
      device: json('device.json'),
    };
  });
}

const KEPT_IN = `Kept in .sherlo/captures as ${SCENE}`;
const RECORD_ONLY = `No picture was saved. Only the record of the attempt is in .sherlo/captures as ${SCENE}`;

type Kept = [
  ending: string,
  options: Options,
  answer: unknown,
  files: string[],
  line: string,
  record: object,
];

const WITH_PICTURE = ['device.json', 'record.json', 'screen.png'];
const WITH_LAST_FRAME = ['device.json', 'ended-on.png', 'record.json'];

const KEPT: Kept[] = [
  [
    'a scene that never got ready',
    { scene: SCENE },
    NEVER_READY,
    WITH_LAST_FRAME,
    RECORD_ONLY,
    { kind: 'never-reached', waitedMs: expect.any(Number), noPicture: { ending: 'not-captured' } },
  ],
  [
    'a scene that threw',
    { scene: SCENE },
    THREW,
    WITH_LAST_FRAME,
    RECORD_ONLY,
    { noPicture: { ending: 'threw' } },
  ],
  [
    'a scene that threw and wrote its --png picture',
    { scene: SCENE, png: 'chat.png' },
    THREW,
    WITH_LAST_FRAME,
    KEPT_IN,
    { noPicture: { ending: 'threw' } },
  ],
  [
    'a --discover run',
    { scene: SCENE, discover: true },
    NEVER_READY,
    WITH_LAST_FRAME,
    RECORD_ONLY,
    { kind: 'never-reached', discover: true },
  ],
];

it.each(KEPT)('%s is kept as its own record', async (_, options, answer, files, line, record) => {
  answers = () => answer;

  const { output } = await run(options);

  const [only] = kept();
  expect(only.id).toBe(SCENE);
  expect(only.files).toEqual(files);
  expect(only.record).toMatchObject(record);
  expect(only.device).toEqual({ local: true, model: 'pixel_xl', os: 'Android 12' });
  expect(output).toContain(line);
  // What is only for the record stays off the screen.
  expect(output).not.toMatch(/waitedMs|noPicture/);
});

it('an app that is not installed leaves a record and no picture of the home screen', async () => {
  phone({ installed: false });

  const { output } = await run({ scene: SCENE });

  expect(kept()[0].files).toEqual(['record.json']);
  expect(output).not.toContain(KEPT_IN);
});

it('a story keeps its picture when captured, and only its record when the app crashed', async () => {
  answers = () => ({ kind: 'captured', storyId: STORY, settled: SETTLED, tree: TREE });
  const captured = await run({ story: STORY });
  answers = () => ({ kind: 'crashed' });
  const crashed = await run({ story: STORY });

  const [first, second] = kept();
  expect(first.screen).toBe('picture');
  expect(second.files).toEqual(['device.json', 'record.json']);
  expect(captured.output).toContain(`Kept in .sherlo/captures as ${STORY}`);
  expect(crashed.output).toContain('No picture was saved.');
});

it('each run is set against the last, and a failed one never replaces the good picture', async () => {
  const first = await run({ scene: SCENE });
  const same = await run({ scene: SCENE });
  answers = () => NEVER_READY;
  const worse = await run({ scene: SCENE });

  const [one, two, three] = kept();
  const captured = { ending: 'captured', route: ['Chat'], refused: 0 };
  expect(one.files).toEqual(WITH_PICTURE);
  expect(one.record).toMatchObject({ kind: 'scene' });
  expect(one.device).toEqual({ local: true, model: 'pixel_xl', os: 'Android 12' });
  expect(first.output).toContain(KEPT_IN);
  expect(first.output).not.toContain('No picture was saved');
  expect(one.record).not.toHaveProperty('lastRun');
  expect(two.record).toMatchObject({ lastRun: captured });
  expect(two.record).not.toHaveProperty('changeSinceLastRun');
  expect(three.record).toMatchObject({
    lastRun: captured,
    noPicture: { ending: 'not-captured', lastPicture: two.screenPath },
  });
  const since = 'Since the last run of this scene:';
  expect(first.output).not.toContain(since);
  expect(same.output).not.toContain(since);
  expect(worse.output).toContain(since);
  expect(worse.output).toContain('was captured, now never got ready');
  expect(two.screen).toBe('picture');
});

/** A project whose scenes file declares these scenes, all under `chat`. */
function scenes(...names: string[]) {
  const declared = names.map((name) => `${name}: {}`).join(', ');
  fs.writeFileSync(at('chat.scenes.tsx'), `export default scenes({ scenes: { ${declared} } });\n`);
}

it('--all-scenes runs and keeps every scene, one line each, then counts them', async () => {
  scenes('Open', 'Menu');
  answers = ({ sceneId }) =>
    sceneId === SCENE ? A_SCENE : { ...NEVER_READY, sceneId: 'chat--menu' };

  const shown = await run({ allScenes: true });

  expect(
    kept()
      .map(({ id }) => id)
      .sort()
  ).toEqual(['chat--menu', SCENE]);
  expect(shown.output).toContain('chat--open captured');
  expect(shown.output).toContain('chat--menu never reached');
  expect(shown.output).toContain(
    '2 scenes: 1 captured, 0 never settled, 1 never reached, 0 failed'
  );
  expect(shown.exitCode).toBe(EXIT_BLOCK);
});

it('--all-scenes warns once that scenes failing for one cause may go on failing', async () => {
  scenes('Open', 'Menu', 'List');
  answers = ({ sceneId }) => ({ ...NEVER_READY, sceneId });

  const { output } = await run({ allScenes: true });

  expect(output.split('may fail the same way')).toHaveLength(2);
  expect(output).toContain('ready view never showed on Chat');
  expect(output).toContain('3 scenes: 0 captured, 0 never settled, 3 never reached, 0 failed');
});

it('--all-scenes --json prints one document holding every record', async () => {
  scenes('Open');

  const shown = await run({ allScenes: true, json: true });

  const printed = JSON.parse(shown.output);
  expect(printed.scenes.map(({ sceneId }: { sceneId: string }) => sceneId)).toEqual([SCENE]);
  expect(printed.scenes[0].record).toMatchObject({ kind: 'scene', tree: TREE });
  expect(shown.exitCode).toBe(0);
});

it('--all-scenes says code that does not build once, and runs no further scene', async () => {
  scenes('Open', 'Menu', 'List');
  answers = () => ({
    kind: 'bundle-does-not-build',
    failure: { kind: 'other', message: 'Unexpected token in Chat.tsx' },
  });

  const shown = await run({ allScenes: true });

  expect(shown.output.split("The bundler cannot build the app's code")).toHaveLength(2);
  expect(kept()).toHaveLength(1);
  expect(shown.exitCode).toBe(EXIT_BLOCK);
});

it('--list prints the story ids, one per line or as JSON, and keeps nothing', async () => {
  answers = () => ({ kind: 'listed', stories: ['a--one', 'b--two'] });

  const lines = await run({ list: true });
  const json = await run({ list: true, json: true });

  expect(lines.output).toBe('a--one\nb--two\n');
  expect(JSON.parse(json.output)).toEqual(['a--one', 'b--two']);
  expect(lines.exitCode).toBe(0);
  expect(kept()).toEqual([]);
});

it('--list with no app says so and exits with the block code', async () => {
  answers = () => ({ kind: 'no-app' });

  const shown = await run({ list: true });
  const json = await run({ list: true, json: true });

  expect(shown.output).toContain('and no Sherlo app is attached to it');
  expect(shown.exitCode).toBe(EXIT_BLOCK);
  expect(JSON.parse(json.output)).toMatchObject({ kind: 'no-app' });

  await closeBundler();
  const nothingListening = await run({ list: true, json: true });
  expect(JSON.parse(nothingListening.output)).toMatchObject({ kind: 'no-bundler' });
  expect(nothingListening.exitCode).toBe(EXIT_BLOCK);
});

it('a capture that stops with an error leaves nothing half kept', async () => {
  fs.writeFileSync(
    at('chat.scenes.tsx'),
    'export default scenes({ scenes: { Open: { given: [{ device: someDevice() }] } } });\n'
  );

  const shown = await run({ scene: SCENE });

  expect(shown.error?.message).toContain('chat.scenes.tsx');
  expect(shown.exitCode).toBe(1);
  expect(kept()).toEqual([]);
});
