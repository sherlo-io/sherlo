/**
 * `sherlo capture`: what it prints, keeps and exits with for one story or one scene. The bundler is
 * a real server on a free port, and the phone tools are answered in this process, which records what
 * they were told.
 */
import * as fs from 'fs';
import * as http from 'http';
import * as net from 'net';
import path from 'path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { WebSocketServer } from 'ws';
import { LINE_PATH } from '../../../../../react-native-storybook/metro/sherloLine';
import { openOutsideWorld, type OutsideWorld } from '../../../__tests__/outsideWorld';
import { fakePhoneTools, type ToolSays } from '../../../__tests__/phoneTools';
import { EXIT_BLOCK } from '../../../helpers';
import capture from '..';

vi.mock('child_process', async (load) =>
  (await import('../../../__tests__/phoneTools')).withPhoneTools(load)
);

const STORY = 'components-button--primary';
const SCENE = 'chat--open';
const APP = 'com.example.chat';
const SETTLED = { ms: 1400, frames: 6 };
const ONE_VIEW = { primitive: 'View', components: ['Button'], children: [] };
const CAPTURED = { kind: 'captured', storyId: STORY, settled: SETTLED, tree: ONE_VIEW };
const A_SCENE = {
  kind: 'scene',
  sceneId: SCENE,
  bootMs: 900,
  reached: { route: ['Chat'], ms: 300 },
  play: [],
  settled: SETTLED,
  tree: ONE_VIEW,
};
const NEVER_READY = {
  kind: 'never-reached',
  sceneId: SCENE,
  ready: 'chat-ready',
  stayedOn: ['Chat'],
  likelyCause: ['unanswered-requests'],
  unanswered: [{ method: 'POST', url: '/graphql', operation: 'Chat' }],
};

type Options = Parameters<typeof capture>[0];

let world: OutsideWorld;
let platform: PropertyDescriptor;
let port: string;
let closeBundler: () => Promise<unknown>;
/** What the bundler was asked, in order. */
let asked: any[];
/** What the pretend app answers about the story or scene. */
let answers: () => unknown;
let logLines: unknown[];

beforeEach(async () => {
  world = await openOutsideWorld();
  platform = Object.getOwnPropertyDescriptor(process, 'platform')!;
  Object.defineProperty(process, 'platform', { value: 'darwin' });
  asked = [];
  told.length = 0;
  answers = () => CAPTURED;
  logLines = [];
  world.project({
    'app.json': JSON.stringify({
      expo: { android: { package: APP }, ios: { bundleIdentifier: APP } },
    }),
  });
  phone();

  const server = http.createServer((request, response) => {
    response.writeHead(request.url === LINE_PATH ? 200 : 404, {
      'Content-Type': 'application/json',
    });
    response.end(JSON.stringify({ protocolVersion: 1 }));
  });
  const sockets = new WebSocketServer({ server, path: LINE_PATH });
  sockets.on('connection', (socket) =>
    socket.on('message', async (data) => {
      const { askId, ...question } = JSON.parse(data.toString());
      asked.push(question);
      const reply =
        question.action === 'captureStory'
          ? await answers()
          : // The log lines, or nothing to say: the screen never scrolls.
            { lines: logLines };
      socket.send(JSON.stringify({ action: 'reply', askId, reply }));
    })
  );
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  port = String((server.address() as net.AddressInfo).port);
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
const told: string[] = [];

/**
 * The phone tools. `serial` is the one Android phone running, `simulator` boots SIM-1 instead, and
 * with neither there is no phone at all. `first` answers a call ahead of these.
 */
function phone({
  serial = '',
  simulator = false,
  brokenScreenshot = false,
  first = () => undefined,
}: {
  serial?: string;
  simulator?: boolean;
  brokenScreenshot?: boolean;
  first?: (line: string) => ToolSays | undefined;
} = {}) {
  fs.mkdirSync(at('app-data'), { recursive: true });
  const devices = simulator ? '{"ios":[{"udid":"SIM-1","state":"Booted"}]}' : '{}';
  const broken = { code: 1, stderr: 'screenshot failed' };
  fakePhoneTools(told, ({ line, args }) => {
    const said = first(line);
    if (said !== undefined) return said;
    if (line === 'adb devices') {
      return `List of devices attached\n${serial ? `${serial}\tdevice\n` : ''}`;
    }
    if (line.includes('pm path')) return 'package:/data/app/base.apk\n';
    if (line.includes('resolve-activity')) {
      return `priority=0 match=0x108000\n${APP}/.ChatActivity\n`;
    }
    if (line.includes('screencap')) return brokenScreenshot ? broken : 'bytes';
    if (line.includes('io SIM-1 screenshot')) {
      if (brokenScreenshot) return broken;
      fs.writeFileSync(args[args.length - 1], 'bytes');
    }
    if (line.includes('list devices booted')) return `{"devices":${devices}}\n`;
    if (line.includes('get_app_container')) return `${at('app-data')}\n`;
    if (line.startsWith('plutil')) return '{}\n';
    return '';
  });
}

/** Run the command in the project; `json` is what it wrote when asked for `--json`. */
async function run(options: Options) {
  const result = await world.run(() => capture({ port, ...options }));
  return {
    ...result,
    json: () => JSON.parse(result.output.slice(result.output.indexOf('{'))),
  };
}

/** A file kept by the newest capture of `id`; each capture has a folder named by its time and id. */
const kept = (id: string, file: string) => {
  const captures = at(path.join('.sherlo', 'captures'));
  const folders = fs.existsSync(captures) ? fs.readdirSync(captures).sort() : [];
  return path.join(captures, folders.filter((name) => name.endsWith(`_${id}`)).pop() ?? id, file);
};
const record = (id: string) => JSON.parse(fs.readFileSync(kept(id, 'record.json'), 'utf8'));
const where = (words: string) => told.findIndex((line) => line.includes(words));
const lastWhere = (words: string) =>
  told.reduce((last, line, index) => (line.includes(words) ? index : last), -1);

it('a story is captured with the same stabilization values a test run uses', async () => {
  const shown = await run({ story: STORY });

  expect(asked[0]).toEqual({
    action: 'captureStory',
    storyId: STORY,
    settings: {
      requiredMatches: 3,
      minScreenshotsCount: 6,
      intervalMs: 500,
      timeoutMs: 20_000,
      threshold: 0.02,
      includeAA: true,
    },
  });
  expect(shown.output).toContain('captured, the way a test run records it');
  expect(shown.exitCode).toBe(0);
});

type Ending = [name: string, answer: unknown, prints: string[], silent: string[], exit: number];

const ENDINGS: Ending[] = [
  [
    'no app',
    { kind: 'no-app' },
    [', and no Sherlo app is attached to it', 'Open the app on a device or simulator'],
    [],
    EXIT_BLOCK,
  ],
  [
    'an unknown story',
    { kind: 'no-such-story', known: ['a--one', 'a--two', 'a--three', 'a--four', 'a--five'] },
    ['in this app', 'This app has:', '  a--one', '... and 1 more', 'npx sherlo capture --list'],
    ['a--five'],
    EXIT_BLOCK,
  ],
  [
    'captured in exactly one screenful',
    { ...CAPTURED, parts: 1, hasNetworkImage: false },
    [
      'captured, the way a test run records it',
      'settled in 1.4s over 6 frames',
      '1 views · --tree prints the view tree',
    ],
    ['screenfuls', 'loaded over the network', '<Button>'],
    0,
  ],
  [
    'captured in several screenfuls, with network images',
    { ...CAPTURED, parts: 3, hasNetworkImage: true },
    [
      'captured in 3 screenfuls - the story scrolls past the first',
      'has images loaded over the network - a cloud capture depends on them',
    ],
    [],
    0,
  ],
  [
    'never settled',
    { ...CAPTURED, settled: 'timed-out' },
    [
      'never stopped changing within 20s',
      'A test run of this story would stop at the same limit. What it read then:',
    ],
    [],
    0,
  ],
  [
    'never settled with no view read',
    { ...CAPTURED, settled: 'timed-out', tree: { primitive: '', components: [], children: [] } },
    ['never stopped changing within 20s'],
    ['< />', '1 views'],
    0,
  ],
  [
    'drew and threw',
    { ...CAPTURED, threw: { name: 'TypeError', message: "Cannot read property 'label'" } },
    ['captured, and it threw while rendering', "  TypeError: Cannot read property 'label'"],
    ['never stopped changing'],
    0,
  ],
  [
    'a mock that did not take effect',
    { ...CAPTURED, threw: { name: 'MockedModuleError', message: 'camera was never imported' } },
    ['failed - a module it mocks was not mocked', 'camera was never imported'],
    ['<Button>', '1 views'],
    0,
  ],
  [
    'a mock that was never used',
    { ...CAPTURED, threw: { name: 'UnusedMockError', message: 'noTeam() was never used' } },
    ['failed - a mock it declares was never used', 'noTeam() was never used'],
    ['a module it mocks', 'threw while rendering', '1 views'],
    0,
  ],
  [
    'crashed with an error',
    { kind: 'crashed', error: { name: 'RangeError', message: 'Maximum call stack size exceeded' } },
    [
      'captured to a crash - the app stopped answering',
      '  RangeError: Maximum call stack size exceeded',
    ],
    [],
    EXIT_BLOCK,
  ],
  [
    'crashed without a word',
    { kind: 'crashed' },
    ['The app said nothing before it died - a native crash, or the app was closed.'],
    [],
    EXIT_BLOCK,
  ],
];

it.each(ENDINGS)('%s has its own screen and exit code', async (_, answer, prints, silent, exit) => {
  answers = () => answer;

  const shown = await run({ story: STORY });

  for (const words of prints) expect(shown.output).toContain(words);
  for (const words of silent) expect(shown.output).not.toContain(words);
  expect(shown.exitCode).toBe(exit);
});

it('with no bundler on the port the capture says to start the app', async () => {
  await closeBundler();

  const shown = await run({ story: STORY });

  expect(shown.output).toContain('No bundler on port');
  expect(shown.output).toContain('Start your app with the bundler running, then try again.');
  expect(shown.exitCode).toBe(EXIT_BLOCK);
});

it('an app that asks for its bundler on another port is told how to point it at this one', async () => {
  phone({
    simulator: true,
    first: (line) => (line.endsWith('RCT_jsLocation') ? 'localhost:8089\n' : undefined),
  });
  answers = () => ({ kind: 'no-app' });

  const shown = await run({ story: STORY });

  expect(shown.output).toContain(`The app asks for its bundler on port 8089, not ${port}`);
  expect(shown.output).toContain(
    `xcrun simctl spawn SIM-1 defaults write ${APP} RCT_jsLocation localhost:${port}`
  );
  expect(shown.output).not.toContain('Open the app on a device or simulator');
});

it('options that do not go together are refused before the app or a phone is asked', async () => {
  const refusals: [Options, string][] = [
    [{ list: true, story: STORY }, '--list'],
    [{ allScenes: true, png: 'a.png' }, '--all-scenes'],
    [{ scene: SCENE, story: STORY }, '--scene'],
    [{ story: STORY, png: 'a.png' }, '`npx sherlo capture` takes `--png` only with `--scene`.'],
    [
      { story: STORY, discover: true },
      '`npx sherlo capture --discover` needs `--scene` and cannot be combined with `--png`.',
    ],
    [{ scene: SCENE, discover: true, png: 'a.png' }, 'cannot be combined with `--png`.'],
    [{}, '`npx sherlo capture` needs the story to capture: `--story <id>`.'],
    [{ story: STORY, port: 'soon' }, 'soon'],
  ];

  for (const [options, words] of refusals) {
    const refused = await run(options);

    expect(refused.error?.message).toContain(words);
    expect(refused.exitCode).toBe(1);
  }
  expect(asked).toEqual([]);
  expect(told).toEqual([]);
});

it('a story capture looks at the phone and never wipes, restores or restarts anything on it', async () => {
  phone({ serial: 'emulator-5554' });

  const shown = await run({ story: STORY });

  expect(shown.exitCode).toBe(0);
  expect(fs.readFileSync(kept(STORY, 'screen.png'), 'utf8')).toBe('bytes');
  expect(told.join('\n')).not.toMatch(/run-as|force-stop|settings put|am start|pm clear/);
});

it('--logs prints what the app logged, and nothing prints it unasked', async () => {
  logLines = ['mock for /chat answered'];

  const quiet = await run({ story: STORY });
  const logged = await run({ story: STORY, logs: true });
  logLines = [];
  const silent = await run({ story: STORY, logs: true });

  expect(quiet.output).not.toContain('mock for /chat answered');
  expect(logged.output).toContain("Sherlo's log from the app - 1 new line:");
  expect(logged.output).toContain('mock for /chat answered');
  expect(silent.output).toContain('Sherlo has logged nothing new from the app.');
});

it('a story lists unanswered requests, then real modules, then screenfuls, then the tree', async () => {
  answers = () => ({
    ...CAPTURED,
    parts: 3,
    hasNetworkImage: true,
    stillReal: ['src/format.ts', 'src/dates.ts'],
    unanswered: [{ method: 'GET', url: 'https://api.example.com/me' }],
  });

  const { output } = await run({ story: STORY, tree: true });

  const order = [
    '1 request had no mock',
    'GET https://api.example.com/me',
    "2 of the app's own modules ran as real code. The full list",
    'captured in 3 screenfuls',
    'has images loaded over the network',
    '<Button>',
  ].map((words) => output.indexOf(words));
  expect(order).not.toContain(-1);
  expect(order).toEqual([...order].sort((a, b) => a - b));
  expect(output).not.toContain('src/format.ts');
  expect(output).toContain('   1 views · --json prints the record');
  expect(output).not.toContain('--tree prints');
});

const view = (more: object) => ({ primitive: 'View', components: [], children: [], ...more });

it('--tree prints each view, its props, words, size and style as the inspector names them', async () => {
  const sides = ['Top', 'Right', 'Bottom', 'Left'].map((side) => [`padding${side}`, 8]);
  const corners = ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map((corner) => [
    `border${corner}Radius`,
    4,
  ]);
  const children = [
    view({ testID: 'button', props: { numberOfLines: 2 } }),
    view({ size: { width: 100, height: 40 } }),
    view({ style: { backgroundColor: '#f00' } }),
    view({ primitive: 'Text', text: 'Hello' }),
    view({ primitive: 'TextInput', props: { placeholder: 'Email' } }),
    view({ components: ['Outer', 'Inner'] }),
    view({ style: { shadowOpacity: 0.5, fontSize: 12, width: 100, position: 'absolute' } }),
    view({ style: Object.fromEntries([...sides, ...corners]) }),
  ];
  answers = () => ({ ...CAPTURED, tree: view({ children }) });

  const { output } = await run({ story: STORY, tree: true });

  for (const printed of [
    '<View\n       testID="button"\n       numberOfLines={2}\n     />',
    '<View /> (100 x 40)',
    'backgroundColor: "#FF0000"',
    '<Text>\n       Hello\n     </Text>',
    '<TextInput\n       placeholder="Email"\n     />',
    '<Outer>\n       <Inner>\n         <View />\n       </Inner>\n     </Outer>',
    'style={{\n         position: "absolute",\n         width: 100,\n         fontSize: 12,\n         shadowOpacity: 0.5\n       }}',
    'style={{\n         padding: 8,\n         borderRadius: 4\n       }}',
  ]) {
    expect(output).toContain(printed);
  }
});

it('--json prints the record unchanged and no screen, logs included', async () => {
  logLines = ['one line'];
  const size = { width: 100, height: 40 };
  answers = () => ({ ...CAPTURED, tree: view({ size, testID: 'card' }) });

  const shown = await run({ story: STORY, json: true, logs: true });

  expect(shown.json()).toEqual({
    ...CAPTURED,
    tree: view({ size, props: { testID: 'card' } }),
    logs: ['one line'],
  });
  expect(shown.output.trimStart().startsWith('{')).toBe(true);
});

it.each([
  ['an Android phone', { serial: 'emulator-5554' }, 'exec-out screencap -p', 'am force-stop'],
  ['a simulator', { simulator: true }, 'io SIM-1 screenshot', 'simctl terminate'],
])(
  'a scene with --png on %s saves the screen before the app is closed again',
  async (_, on, shot, stop) => {
    phone(on);
    answers = () => A_SCENE;

    const shown = await run({ scene: SCENE, png: at('chat.png') });

    expect(shown.output).toContain(`Picture saved to ${at('chat.png')}`);
    expect(fs.readFileSync(at('chat.png'), 'utf8')).toBe('bytes');
    expect(where(shot)).toBeGreaterThan(-1);
    expect(lastWhere(stop)).toBeGreaterThan(where(shot));
  }
);

it('a screen that cannot be saved is explained, and the scene stays captured', async () => {
  phone({ serial: 'emulator-5554', brokenScreenshot: true });
  answers = () => A_SCENE;

  const shown = await run({ scene: SCENE, png: at('chat.png') });

  expect(shown.output).toMatch(/No picture saved: .*screenshot failed/);
  expect(shown.output).toContain('captured, the way a test run records it');
  expect(fs.existsSync(at('chat.png'))).toBe(false);
});

it('--json names the picture only when it was saved', async () => {
  answers = () => A_SCENE;
  phone({ serial: 'emulator-5554' });
  const saved = await run({ scene: SCENE, png: at('chat.png'), json: true });
  phone({ serial: 'emulator-5554', brokenScreenshot: true });
  const failed = await run({ scene: SCENE, png: at('other.png'), json: true });

  expect(saved.json().png).toBe(at('chat.png'));
  expect(failed.json()).not.toHaveProperty('png');
});

it('a scene that was not captured saves no picture and keeps only the frame it ended on', async () => {
  phone({ serial: 'emulator-5554' });
  answers = () => NEVER_READY;

  const shown = await run({ scene: SCENE, png: at('chat.png') });

  expect(shown.output).toContain('No picture saved: the scene was not captured');
  expect(shown.exitCode).toBe(EXIT_BLOCK);
  expect(fs.existsSync(at('chat.png'))).toBe(false);
  expect(fs.existsSync(kept(SCENE, 'ended-on.png'))).toBe(true);
  expect(fs.existsSync(kept(SCENE, 'screen.png'))).toBe(false);
});

it('--discover lists what to mock for a scene that never got ready and exits with zero', async () => {
  phone({ serial: 'emulator-5554' });
  answers = () => NEVER_READY;

  const shown = await run({ scene: SCENE, discover: true });
  const data = await run({ scene: SCENE, discover: true, json: true });

  expect(shown.output).toContain("mockRequest({ method: 'POST', operationName: 'Chat' }");
  expect(shown.exitCode).toBe(0);
  expect(data.json()).toMatchObject({ ...NEVER_READY, discover: true });
});

it('a failed scene names the request no mock answered before anything else it read', async () => {
  phone({ serial: 'emulator-5554' });
  const stillReal = Array.from({ length: 278 }, (_, index) => `src/routes/route${index}.tsx`);
  const tree = view({ children: Array.from({ length: 449 }, () => view({})) });
  answers = () => ({
    kind: 'never-settled',
    sceneId: SCENE,
    seconds: 20,
    reached: { route: ['Chat'], ms: 300 },
    stillReal,
    unanswered: [{ method: 'GET', url: 'https://api.example.com/me' }],
    tree,
  });

  const { output, exitCode } = await run({ scene: SCENE });

  const order = [
    'never stopped changing',
    'api.example.com/me',
    "Not mocked - 278 of the app's own modules ran as real code. The full list is in the capture's record in .sherlo/captures.",
    '450 views',
  ].map((words) => output.indexOf(words));
  expect(order).not.toContain(-1);
  expect(order).toEqual([...order].sort((a, b) => a - b));
  expect(output).not.toContain('src/routes/route0.tsx');
  expect(record(SCENE)).toMatchObject({ stillReal, tree });
  expect(exitCode).toBe(EXIT_BLOCK);
});

/** A project whose one scene, `chat--open`, is given this device setup. */
function sceneGiven(device: string) {
  fs.writeFileSync(
    at('chat.scenes.tsx'),
    `export default scenes({ scenes: { Open: { given: [{ device: ${device} }], ready: { text: 'Chat' } } } });\n`
  );
}

it('the phone settings a scene asks for are set before it starts and put back after', async () => {
  phone({ simulator: true });
  sceneGiven(
    "{ permissions: { camera: 'denied' }, location: { latitude: 52.5, longitude: 13.4 } }"
  );
  let toldBeforeTheAnswer = 0;
  answers = () => {
    toldBeforeTheAnswer = told.length;
    return A_SCENE;
  };

  await run({ scene: SCENE });

  for (const call of ['privacy SIM-1 revoke camera', 'location SIM-1 set 52.5,13.4']) {
    expect(where(call)).toBeGreaterThan(-1);
    expect(where(call)).toBeLessThan(toldBeforeTheAnswer);
  }
  expect(lastWhere('location SIM-1 clear')).toBeGreaterThanOrEqual(toldBeforeTheAnswer);
  // Once all is put back, the app is started again with no scene.
  expect(lastWhere('simctl launch')).toBeGreaterThan(lastWhere('location SIM-1 clear'));
  expect(told[lastWhere('simctl launch')]).not.toContain('sherloCapture');
});

it('a setting a real phone cannot take is listed, even when the scene then crashed', async () => {
  phone({ serial: 'R58M123ABC' });
  sceneGiven('{ location: { latitude: 52.5, longitude: 13.4 } }');
  answers = () => ({ kind: 'crashed' });

  const shown = await run({ scene: SCENE, json: true });

  expect(shown.json().phoneNotApplied).toEqual([
    { setting: 'location', wanted: '52.5,13.4', why: 'phone-refused' },
  ]);
  expect(where('geo fix')).toBe(-1);
});

/** Send one request head to the proxy the emulator was pointed at. */
async function throughTheProxy(head: string) {
  const proxy = told.join('\n').match(/http_proxy 10\.0\.2\.2:(\d+)/)![1];
  await new Promise<void>((done) => {
    const socket = net.connect(Number(proxy), '127.0.0.1', () =>
      socket.write(`${head} HTTP/1.1\r\nHost: api.example.test\r\n\r\n`)
    );
    socket.once('data', () => socket.destroy());
    socket.once('close', () => done());
  });
}

it("a request the emulator's proxy refused makes the scene incomplete and the command fail", async () => {
  phone({ serial: 'emulator-5554' });
  answers = async () => {
    await throughTheProxy('GET http://api.example.test/chat');
    return A_SCENE;
  };

  const shown = await run({ scene: SCENE });

  expect(shown.output).toContain('1 request had no mock');
  expect(shown.output).toContain('api.example.test/chat');
  expect(shown.exitCode).toBe(EXIT_BLOCK);
});

it('a connection to a host the app already named is not listed twice', async () => {
  phone({ serial: 'emulator-5554' });
  answers = async () => {
    await throughTheProxy('CONNECT api.example.test:443');
    await throughTheProxy('CONNECT other.example.test:443');
    return { ...A_SCENE, unanswered: [{ method: 'GET', url: 'https://api.example.test/me' }] };
  };

  const { output } = await run({ scene: SCENE });

  expect(output).toContain('2 requests had no mock');
  expect(output).toContain('other.example.test');
  expect(output).not.toContain('CONNECT https://api.example.test');
});

it('after a scene that failed the app is started again with no scene', async () => {
  phone({ serial: 'emulator-5554' });
  let toldBeforeTheAnswer = 0;
  answers = () => {
    toldBeforeTheAnswer = told.length;
    return NEVER_READY;
  };

  await run({ scene: SCENE });

  expect(lastWhere('am start')).toBeGreaterThanOrEqual(toldBeforeTheAnswer);
});

it('an app that is not installed is neither cleaned nor started', async () => {
  phone({
    serial: 'emulator-5554',
    first: (line) => (line.includes('pm path') ? { code: 1 } : undefined),
  });

  const shown = await run({ scene: SCENE });

  expect(shown.exitCode).toBe(EXIT_BLOCK);
  expect(told.join('\n')).not.toMatch(/run-as|force-stop|settings put|am start/);
});
