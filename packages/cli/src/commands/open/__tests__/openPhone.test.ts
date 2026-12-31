/**
 * `sherlo open` on a phone project with scenes: what the page is told as scenes are clicked, what
 * the phone is told, and that it is always put back. The command's server, the page's socket and
 * the bundler are real; the phone tools are answered in this process.
 */
import * as fs from 'fs';
import * as http from 'http';
import type { AddressInfo } from 'net';
import path from 'path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';
import { LINE_PATH } from '../../../../../react-native-storybook/metro/sherloLine';
import { openOutsideWorld, type OutsideWorld } from '../../../__tests__/outsideWorld';
import { fakePhoneTools, type ToolCall, type ToolSays } from '../../../__tests__/phoneTools';
import {
  forgetScenesFlag,
  installBrowser,
  installLocalServer,
  liveLocalServer,
} from '../../../seams';
import { decideScenesBeforeCommands } from '../../shared/sceneOptions';
import open from '..';

vi.mock('child_process', async (load) =>
  (await import('../../../__tests__/phoneTools')).withPhoneTools(load)
);

const APP = 'com.example.chat';
const PATIENCE = { interval: 5, timeout: 4000 };
const STARTING = {
  type: 'state',
  state: 'loading',
  message: 'Starting on pixel_xl. This can take a minute.',
};
const LOADING = { type: 'state', state: 'loading' };
const SHOWN = { type: 'state', state: 'shown' };
const onPhone = (sceneId: string) => ({ type: 'scene', sceneId, device: 'pixel_xl' });
/** What a click on a scene that comes up is told, from the click on. */
const cameUp = (sceneId: string) => [
  { type: 'scene', sceneId },
  LOADING,
  onPhone(sceneId),
  STARTING,
  SHOWN,
];

let world: OutsideWorld;
let undo: (() => unknown)[];
let port: string;
let closeBundler: () => Promise<unknown>;
/** The scenes the bundler was asked for, and what the app answers about one. */
let asked: string[];
let answers: (sceneId: string) => unknown;
/** Every call of the phone's tools. */
let told: string[];

beforeEach(async () => {
  world = await openOutsideWorld();
  undo = [];
  asked = [];
  answers = (sceneId) => ({
    kind: 'scene',
    sceneId,
    bootMs: 900,
    reached: { route: ['Chat'], ms: 300 },
    settled: { ms: 1400, frames: 6 },
    tree: { primitive: 'View', components: [], children: [] },
  });

  const root = world.project({
    'package.json': { name: 'chat-app' },
    'sherlo.config.json': { projectId: 'k3j9x2ab/4' },
    'app.json': JSON.stringify({ expo: { android: { package: APP } } }),
    'chat.scenes.tsx': 'export default scenes({ scenes: { Open: {}, Menu: {} } });\n',
    'android-home/avd/Pixel_XL_API_31.avd/config.ini':
      'hw.device.name=pixel_xl\nimage.sysdir.1=system-images/android-31/google_apis/arm64-v8a/\n',
    'page/index.html': '<title>Review</title>',
  });
  process.env.ANDROID_USER_HOME = path.join(root, 'android-home');
  process.env.ANDROID_AVD_HOME = '';
  phone();

  forgetScenesFlag();
  world.savedLogins({ [world.service.url]: { token: 'token', email: 'team@sherlo.io' } });
  world.service.answer('listTeams', [{ id: 'k3j9x2ab', featureFlags: { scenes: true } }]);
  undo.push(
    forgetScenesFlag,
    installLocalServer({
      ...liveLocalServer,
      pageFolder: () => path.join(root, 'page'),
      watched: () => true,
    })
  );
  await bundler();
});

afterEach(async () => {
  for (const restore of undo) restore();
  await closeBundler();
  await world.close();
});

/** One Android emulator with the app on it; `says` answers a call in its own way first. */
function phone(says: (call: ToolCall) => ToolSays | undefined = () => undefined) {
  told = [];
  fakePhoneTools(told, (call) => {
    const own = says(call);
    if (own !== undefined) return own;
    const { line } = call;
    if (line === 'adb devices') return 'List of devices attached\nemulator-5554\tdevice\n';
    if (line.includes('pm path')) return 'package:/data/app/base.apk\n';
    if (line.includes('resolve-activity')) {
      return `priority=0 match=0x108000\n${APP}/.ChatActivity\n`;
    }
    if (line.includes('screencap')) return 'picture';
    if (line.includes('emu avd name')) return 'Pixel_XL_API_31\nOK\n';
    if (line.includes('list devices')) return '{"devices":{}}\n';
    if (line.includes('dumpsys location')) {
      return 'last location=Location[gps 40.5,-70.25 hAcc=5]\n';
    }
    return '';
  });
}

/** The order the phone was used in: cleaned, booted on a scene, put back. */
function phoneSteps(): string[] {
  return told.flatMap((line) => {
    if (line.includes('settings put global animator_duration_scale 0')) return ['cleaned'];
    if (line.includes('settings delete global animator_duration_scale')) return ['put back'];
    const boot = /am start.*sherloCapture '?([\w-]+)/.exec(line);
    return boot ? [`booted ${boot[1]}`] : [];
  });
}

async function bundler() {
  const server = http.createServer((request, response) => {
    response.writeHead(request.url === LINE_PATH ? 200 : 404, {
      'Content-Type': 'application/json',
    });
    response.end(JSON.stringify({ protocolVersion: 1 }));
  });
  const sockets = new WebSocketServer({ server, path: LINE_PATH });
  sockets.on('connection', (socket) =>
    socket.on('message', async (data) => {
      const { askId, action, sceneId } = JSON.parse(data.toString());
      if (action === 'captureStory') asked.push(sceneId);
      const reply = action === 'captureStory' ? await answers(sceneId) : { lines: [] };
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
}

class Page {
  heard: any[] = [];
  private constructor(private socket: WebSocket) {
    socket.on('message', (data) => this.heard.push(JSON.parse(String(data))));
  }

  static async at(address: string): Promise<Page> {
    const { host, origin, hash } = new URL(address);
    const page = new Page(new WebSocket(`ws://${host}/live?${hash.slice(1)}`, { origin }));
    await expect.poll(() => page.heard[0], PATIENCE).toMatchObject({ type: 'scenes' });
    return page;
  }

  send(message: object) {
    this.socket.send(JSON.stringify(message));
  }

  click(sceneId: string) {
    this.send({ type: 'open', sceneId });
  }

  /** Waits until the last thing the page was told is this. */
  async hears(message: object) {
    await expect.poll(() => this.heard.at(-1), PATIENCE).toMatchObject(message);
  }

  /** Everything told since the last time this was asked. */
  news(): any[] {
    return this.heard.splice(0);
  }

  async leave() {
    const left = new Promise((closed) => this.socket.once('close', closed));
    this.socket.close();
    await left;
  }
}

/** Runs `sherlo open`; the person uses the page as `use` says and then presses Ctrl-C. */
async function openAndUse(use: (page: Page, address: string) => Promise<void>) {
  let used: Promise<unknown> | undefined;
  undo.push(
    installBrowser({
      open: async (address) => {
        used = Page.at(address)
          .then((page) => use(page, address))
          .catch((error) => error)
          .finally(() => process.emit('SIGINT', 'SIGINT'));
        return true;
      },
    })
  );
  const exits: unknown[] = [];
  const run = await world.run(async () => {
    // Both the command and the clean phone end the process; it is only noted, so the run can be read.
    vi.spyOn(process, 'exit').mockImplementation(((code: number) => exits.push(code)) as never);
    await decideScenesBeforeCommands(['open']);
    await open({ port });
  });
  const failure = run.error ?? (await used);
  if (failure) throw failure;
  expect([...new Set(exits)]).toEqual([130]);
  return run;
}

it('the page lists the scenes, and nothing touches the phone before a click', async () => {
  const run = await openAndUse(async (page) => {
    expect(page.news()).toEqual([
      {
        type: 'scenes',
        project: 'chat-app',
        runsOn: 'phone',
        list: [
          { id: 'chat--open', name: 'Open', screen: 'Chat' },
          { id: 'chat--menu', name: 'Menu', screen: 'Chat' },
        ],
      },
    ]);
  });

  expect(told).toEqual([]);
  expect(run.output).toContain('Your captures and scenes are open in the browser at http://');
});

it('a click runs the scene, a page that comes back hears of it, and the end restores', async () => {
  const run = await openAndUse(async (page, address) => {
    page.news();
    page.click('chat--open');
    await page.hears(SHOWN);
    expect(page.news()).toEqual(cameUp('chat--open'));
    expect(phoneSteps()).toEqual(['cleaned', 'booted chat--open']);

    // The scene on screen is not run again by a click, and no input of a web page does anything.
    page.click('chat--open');
    page.send({ type: 'pointer', x: 1, y: 1 });
    await page.leave();
    const reloaded = await Page.at(address);
    await reloaded.hears(SHOWN);
    expect(reloaded.news().slice(1)).toEqual([onPhone('chat--open'), SHOWN]);
    expect(asked).toEqual(['chat--open']);
  });

  expect(run.output.split('chat--open is on screen on pixel_xl')).toHaveLength(2);
  expect(phoneSteps()).toEqual(['cleaned', 'booted chat--open', 'put back']);
});

it('the next scene and a restart each put the phone back before they clean it', async () => {
  await openAndUse(async (page) => {
    page.send({ type: 'restart' });
    page.click('chat--open');
    await page.hears(SHOWN);
    page.news();
    page.click('chat--menu');
    await page.hears(SHOWN);
    expect(page.news()).toEqual(cameUp('chat--menu'));
    page.send({ type: 'restart' });
    await page.hears(SHOWN);
    expect(page.news()).toEqual(cameUp('chat--menu'));
  });

  expect(phoneSteps()).toEqual([
    ...['cleaned', 'booted chat--open', 'put back'],
    ...['cleaned', 'booted chat--menu', 'put back'],
    ...['cleaned', 'booted chat--menu', 'put back'],
  ]);
});

it('a click while a scene boots waits for it, and nothing more is told of the first', async () => {
  const answer = answers;
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  answers = async (sceneId) => {
    if (sceneId === 'chat--open') await held;
    return answer(sceneId);
  };

  await openAndUse(async (page) => {
    page.click('chat--open');
    await expect.poll(() => asked, PATIENCE).toEqual(['chat--open']);
    page.news();
    page.click('chat--menu');
    const waiting = {
      type: 'state',
      state: 'loading',
      message: 'Finishing the scene before this one first.',
    };
    await page.hears(waiting);
    release();
    await page.hears(SHOWN);
    expect(page.news()).toEqual([
      { type: 'scene', sceneId: 'chat--menu' },
      waiting,
      onPhone('chat--menu'),
      STARTING,
      SHOWN,
    ]);
  });
});

it('an id that is no scene is a problem and never reaches the phone', async () => {
  await openAndUse(async (page) => {
    page.news();
    page.click('chat--$(reboot)');
    await page.hears({ type: 'state', state: 'problem' });
    const [scene, problem, ...more] = page.news();
    expect(scene).toEqual({ type: 'scene', sceneId: 'chat--$(reboot)' });
    expect(problem.message).toMatch(/^No scene chat--\$\(reboot\)/);
    expect(problem.message).toContain('chat--menu');
    expect(more).toEqual([]);
  });

  expect(told).toEqual([]);
  expect(asked).toEqual([]);
});

it('whatever stops a scene is said on the page, which then runs the next one', async () => {
  const answer = answers;
  const adbDevices = (...serials: string[]) =>
    `List of devices attached\n${serials.map((serial) => `${serial}\tdevice\n`).join('')}`;
  const stops: [arrange: () => void, words: string][] = [
    [
      () => phone(({ line }) => (line === 'adb devices' ? adbDevices() : undefined)),
      'No simulator, emulator or phone is running. Start one, then press Start again.',
    ],
    [
      () =>
        phone(({ line }) =>
          line === 'adb devices' ? adbDevices('emulator-5554', 'emulator-5556') : undefined
        ),
      'Your app is on more than one running device: pixel_xl, pixel_xl. ' +
        'Leave one of them running, then press Start again.',
    ],
    [
      () =>
        phone(({ line }) => {
          if (line === 'adb devices') return adbDevices('emulator-5554', 'emulator-5556');
          return line.includes('pm path') ? { code: 1 } : undefined;
        }),
      'Your app is not installed on any running device: pixel_xl, pixel_xl. ' +
        'Install a development build on one of them, then press Start again.',
    ],
    [
      () => phone(({ line }) => (line.includes('pm path') ? { code: 1 } : undefined)),
      'Your app is not installed on pixel_xl. Install a development build, then press Start again.',
    ],
    [
      () =>
        phone(({ line }) =>
          line.includes('am start') ? { code: 1, stderr: 'the launch failed' } : undefined
        ),
      'the launch failed',
    ],
    [
      () => {
        phone();
        answers = (sceneId) => ({
          kind: 'never-reached',
          sceneId,
          ready: 'chat-ready',
          stayedOn: ['Home'],
        });
      },
      'chat-ready',
    ],
  ];

  await openAndUse(async (page) => {
    for (const [arrange, words] of stops) {
      arrange();
      page.news();
      page.click('chat--open');
      await page.hears({ type: 'state', state: 'problem' });
      const { message } = page.heard.at(-1);
      expect(message).toContain(words);
      expect(message).not.toMatch(/^[✖◦]|\u001b/);
      // A phone that was cleaned is put back at once: no scene is on it.
      if (phoneSteps().length > 0) {
        await expect.poll(() => phoneSteps().at(-1), PATIENCE).toBe('put back');
      }
    }

    phone();
    answers = answer;
    page.click('chat--open');
    await page.hears(SHOWN);
  });
});

it('a phone that could not be put back is said, and the next scene waits for a yes', async () => {
  const saveFolders: string[] = [];
  /** Waits for a problem of these words that also names where the phone's save is kept. */
  const hearsNotPutBack = async (page: Page, words: string) => {
    page.news();
    page.click('chat--menu');
    await page.hears({ type: 'state', state: 'problem' });
    const { message } = page.heard.at(-1);
    expect(message).toContain(words);
    expect(message).toContain('could not put the device back as it was');
    expect(message).toContain('the data did not go back');
    const [, folder] = /What it saved is in (\S+)$/.exec(message) ?? [];
    expect(fs.existsSync(folder)).toBe(true);
    saveFolders.push(folder);
  };
  const dataStaysOut = ({ line }: ToolCall) =>
    line.includes('tar -xf') ? { code: 1, stderr: 'the data did not go back' } : undefined;

  await openAndUse(async (page) => {
    phone(dataStaysOut);
    page.click('chat--open');
    await page.hears(SHOWN);
    await hearsNotPutBack(page, 'This scene was not started');
    expect(phoneSteps()).toEqual(['cleaned', 'booted chat--open', 'put back']);

    phone((call) =>
      call.line.includes('am start') ? { code: 1, stderr: 'no launch' } : dataStaysOut(call)
    );
    await hearsNotPutBack(page, 'no launch');

    // The phone is lost halfway through being made clean.
    phone((call) =>
      call.line.includes('settings put global animator_duration_scale 0')
        ? { code: 1, stderr: 'device offline' }
        : dataStaysOut(call)
    );
    await hearsNotPutBack(page, 'device offline');

    // Said once: with the phone back in order, the next press runs the scene.
    phone();
    page.click('chat--menu');
    await page.hears(SHOWN);
  });

  expect(new Set(saveFolders).size).toBe(3);
  for (const folder of saveFolders) fs.rmSync(folder, { recursive: true });
});

it('a missing bundler is a problem that names its port', async () => {
  await closeBundler();

  await openAndUse(async (page) => {
    page.click('chat--open');
    await page.hears({ type: 'state', state: 'problem' });
    const { message } = page.heard.at(-1);
    expect(message).toContain(`No bundler on port ${port}`);
    expect(message).toMatch(/bundler running, then press Start again\.$/);
  });
});

it('scenes that cannot be read are a problem about the whole list', async () => {
  // The same id from two files.
  fs.mkdirSync('settings');
  fs.copyFileSync('chat.scenes.tsx', 'settings/chat.scenes.tsx');

  await openAndUse(async (page) => {
    await page.hears({ type: 'state', state: 'problem' });
    const [scenes, problem] = page.news();
    expect(scenes).toMatchObject({ type: 'scenes', runsOn: 'phone', list: [] });
    expect(problem.message).toContain('settings/chat.scenes.tsx');
  });
});

it('Ctrl-C while the phone is being saved still puts it back, and boots nothing', async () => {
  let isStopped = false;
  phone(({ line }) => {
    if (!isStopped && line.includes('animator_duration_scale')) {
      isStopped = true;
      process.emit('SIGINT', 'SIGINT');
    }
    return undefined;
  });

  await openAndUse(async (page) => {
    page.click('chat--open');
    await expect.poll(() => isStopped, PATIENCE).toBe(true);
  });

  expect(phoneSteps()).toEqual(['cleaned', 'put back']);
});

it('Ctrl-C while the app is being launched closes that app before the data is back', async () => {
  let isStopped = false;
  phone(({ line }) => {
    if (!isStopped && line.includes(`reverse tcp:${port}`)) {
      isStopped = true;
      process.emit('SIGINT', 'SIGINT');
    }
    return undefined;
  });

  await openAndUse(async (page) => {
    page.click('chat--open');
    await expect.poll(() => isStopped, PATIENCE).toBe(true);
  });

  expect(phoneSteps()).toEqual(['cleaned', 'booted chat--open', 'put back']);
  const lastOf = (words: string) => told.map((line) => line.includes(words)).lastIndexOf(true);
  expect(lastOf('am force-stop')).toBeGreaterThan(lastOf('am start'));
});

it('a page with another token or from another site is refused', async () => {
  await openAndUse(async (_page, address) => {
    const { host, origin, hash } = new URL(address);
    const statusOf = (query: string, from: string) =>
      new Promise((answered) => {
        const socket = new WebSocket(`ws://${host}/live?${query}`, { origin: from });
        socket.on('error', () => {});
        socket.on('unexpected-response', (_request, response) => answered(response.statusCode));
        socket.on('open', () => answered('let in'));
      });

    expect(await statusOf(`token=${'0'.repeat(32)}`, origin)).toBe(403);
    expect(await statusOf(hash.slice(1), 'http://example.com')).toBe(403);
  });
});

/** The scene `chat--open`, asking for a phone of its own. */
function openAsksFor(device: string) {
  fs.writeFileSync(
    'chat.scenes.tsx',
    `export default scenes({ scenes: { Open: { given: [{ device: ${device} }] }, Menu: {} } });\n`
  );
}

it('a scene is opened on the phone its file asks for', async () => {
  openAsksFor('{ location: { latitude: 52.5, longitude: 13.4 } }');
  await openAndUse(async (page) => {
    page.click('chat--open');
    await page.hears(SHOWN);
  });

  const at = (words: string) => told.findIndex((line) => line.includes(words));
  expect(at('13.4 52.5')).toBeGreaterThan(-1);
  expect(at('13.4 52.5')).toBeLessThan(at('am start'));
  expect(at('-70.25 40.5')).toBeGreaterThan(at('am start'));
  expect(phoneSteps()).toEqual(['cleaned', 'booted chat--open', 'put back']);
});

it('a setting the phone refuses is said beside the scene', async () => {
  openAsksFor('{ location: { latitude: 52.5, longitude: 13.4 } }');
  phone(({ line }) => (line.includes('geo fix') ? { stderr: 'KO: refused', code: 1 } : undefined));

  await openAndUse(async (page) => {
    page.click('chat--open');
    await page.hears({
      ...SHOWN,
      message: expect.stringContaining('Set it by hand in the phone.'),
    });
  });
});

it('a scene file that cannot be read is told on the page, and the phone is left alone', async () => {
  openAsksFor('somewhere()');

  await openAndUse(async (page) => {
    page.click('chat--open');
    await page.hears({ type: 'state', message: expect.stringContaining('chat.scenes.tsx') });
  });

  expect(phoneSteps()).toEqual([]);
});
