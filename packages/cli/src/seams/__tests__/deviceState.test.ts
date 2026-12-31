/**
 * A LOCAL SCENE RUNS ON A CLEAN PHONE, AND THE DEVELOPER'S OWN PHONE COMES BACK.
 *
 * `adb`, `xcrun`, `applesimutils` and `sqlite3` are answered in the test's own process: every call is
 * noted and answered as the test says. The app's container, the simulator's folder and the save
 * folder are real folders, so the copies the save and the restore make are real copies.
 */
import fs from 'fs';
import net from 'net';
import path from 'path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openOutsideWorld, type OutsideWorld } from '../../__tests__/outsideWorld';
import { fakePhoneTools, type ToolCall, type ToolSays } from '../../__tests__/phoneTools';
import { capture, open } from '../../commands';
import { SCENE_OPTION } from '../../constants';
import {
  appIdOf,
  applySceneDevice,
  captureLiveScene,
  captureTranscript,
  installCaptureSocket,
  installLetterbox,
  liveDeviceState,
  prepareCleanDevice,
  restoreDeviceState,
  saveDeviceState,
  saveScreenPicture,
  STABILIZATION_SETTINGS,
  type PhoneToSet,
  type SceneTarget,
  type DeviceTool,
} from '..';
import { launchBeforePutBack } from '../putBackOrder';

vi.mock('child_process', async (load) =>
  (await import('../../__tests__/phoneTools')).withPhoneTools(load)
);

const APP = 'com.example.app';
const IOS: SceneTarget = { device: { platform: 'ios', udid: 'SIM-1' }, app: { id: APP } };
const ANDROID: SceneTarget = {
  device: { platform: 'android', serial: 'emulator-5554' },
  app: { id: APP },
};
const ADB = 'adb -s emulator-5554';
const PORT = 61743;
const THE_DEVELOPERS_DATA = {
  'Documents/notes.txt': 'my notes',
  'Library/Preferences/com.example.app.plist': 'my settings',
  'tmp/draft.txt': 'my draft',
};
const KEYCHAIN = 'Library/Keychains/keychain-2.db';

/** What the tool says to a call whose line holds `part`. */
type Answer = [part: string, says: ToolSays | ((call: ToolCall) => ToolSays)];

const told: string[] = [];
let world: OutsideWorld;
let tools: string;
let container: string;
let simulator: string;
let temporary: string;
const platform = Object.getOwnPropertyDescriptor(process, 'platform')!;

beforeEach(async () => {
  world = await openOutsideWorld();
  // Simulators are only looked for on a Mac.
  Object.defineProperty(process, 'platform', { ...platform, value: 'darwin' });
  world.project({
    'app.json': { expo: { ios: { bundleIdentifier: APP }, android: { package: APP } } },
  });
  temporary = path.join(world.root, 'tmp');
  fs.mkdirSync(temporary);
  process.env.TMPDIR = temporary;
  tools = path.join(world.root, 'phone-tools');
  fs.mkdirSync(tools);
  forgetCommands();

  container = path.join(world.root, 'container');
  simulator = path.join(world.home, 'Library/Developer/CoreSimulator/Devices/SIM-1/data');
  writeFiles(container, THE_DEVELOPERS_DATA);
  writeFiles(simulator, {
    'Library/BulletinBoard/VersionedSectionInfo.plist': 'notifications as I left them',
    [KEYCHAIN]: 'my logins',
    'Library/TCC/TCC.db': 'camera as I left it',
  });
});

afterEach(async () => {
  Object.defineProperty(process, 'platform', platform);
  await world.close();
});

/** Plugs in one phone of this platform; `first` answers win over the usual ones. */
function phone(plugged: 'ios' | 'android', first: Answer[] = [], earlierProxy = 'null'): void {
  const simulators = plugged === 'ios' ? '[{"udid":"SIM-1","state":"Booted"}]' : '[]';
  const androids = plugged === 'android' ? 'emulator-5554\tdevice\n' : '';
  const usual: Answer[] = [
    ['simctl list devices booted', `{"devices":{"runtime":${simulators}}}\n`],
    ['adb devices', `List of devices attached\n${androids}`],
    ['get_app_container', `${container}\n`],
    ['pm path', 'package:/data/app/example/base.apk\n'],
    ['ReduceMotionEnabled', '0\n'],
    [`read ${APP} RCT_jsLocation`, { code: 1 }],
    [
      'applesimutils',
      () => {
        writeFiles(simulator, {
          'Library/BulletinBoard/VersionedSectionInfo.plist': 'granted by the scene',
        });
        return '';
      },
    ],
    ['tar -cf -', 'the app data as I left it'],
    [
      'tar -xf -',
      ({ stdinFrom }) => {
        fs.copyFileSync(stdinFrom!, path.join(tools, 'received'));
        return '';
      },
    ],
    ['get global http_proxy', `${earlierProxy}\n`],
    ['get global window_animation_scale', '1.0\n'],
    ['get global transition_animation_scale', '0.5\n'],
    ['get global animator_duration_scale', 'null\n'],
    ['dumpsys location', 'last location=Location[gps 40.5,-70.25 hAcc=5]\n'],
    [
      'dumpsys package',
      'android.permission.POST_NOTIFICATIONS: granted=false\nandroid.permission.CAMERA: granted=true\n',
    ],
    ['resolve-activity', `${APP}/.MainActivity\n`],
  ];
  const answers = [...first, ...usual];
  fakePhoneTools(told, (call) => {
    const says = answers.find(([part]) => call.line.includes(part))?.[1] ?? '';
    return typeof says === 'function' ? says(call) : says;
  });
}

/** Every tool call so far, in order. */
function commands(): string[] {
  return told;
}

function forgetCommands(): void {
  told.length = 0;
}

const saveFolders = () =>
  fs.readdirSync(temporary).filter((name) => name.startsWith('sherlo-clean-device-'));

const appThat = (captureScene: () => Promise<never>) =>
  installCaptureSocket({
    captureStory: async () => {
      throw new Error('a scene capture asked about a story');
    },
    captureScene,
  });

/** Whether anything listens on `port` of this machine. */
function listensOn(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect(port, '127.0.0.1');
    socket.on('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.on('error', () => resolve(false));
  });
}

it('app data is saved, wiped and put back around a capture that ends well', async () => {
  phone('ios');
  const restore = await prepareCleanDevice(IOS.device, IOS.app);
  expect(readFiles(container)).toEqual({});
  expect(commands()).toContain(
    'xcrun simctl spawn SIM-1 defaults write com.apple.Accessibility ReduceMotionEnabled -bool true'
  );
  expect(commands()).toContain(
    `applesimutils --byId SIM-1 --bundle ${APP} --setPermissions notifications=YES`
  );
  writeFiles(container, { 'Documents/scene.txt': 'written by the scene' });
  forgetCommands();
  await restore();

  expect(commands()[0]).toBe(`xcrun simctl terminate SIM-1 ${APP}`);
  expect(readFiles(container)).toEqual(THE_DEVELOPERS_DATA);
  expect(readFiles(simulator)['Library/BulletinBoard/VersionedSectionInfo.plist']).toBe(
    'notifications as I left them'
  );
  expect(commands()).toContain(
    'xcrun simctl spawn SIM-1 defaults write com.apple.Accessibility ReduceMotionEnabled -bool false'
  );
  expect(saveFolders()).toEqual([]);
});

it('app data and settings come back after a capture that fails', async () => {
  phone('android');
  const uninstall = appThat(async () => {
    throw new Error('the app went away');
  });
  const failed = await world.run(() => capture({ [SCENE_OPTION]: 'inbox--full' }));
  uninstall();

  expect(failed.error?.message).toBe('the app went away');
  expect(commands()).toContain(`${ADB} shell settings put global window_animation_scale 0`);
  expect(commands()).toContain(
    `${ADB} shell pm grant ${APP} android.permission.POST_NOTIFICATIONS`
  );
  const stopped = commands().lastIndexOf(`${ADB} shell am force-stop ${APP}`);
  expect(commands().slice(stopped)).toEqual(
    expect.arrayContaining([
      `${ADB} shell settings put global window_animation_scale 1.0`,
      `${ADB} shell settings put global transition_animation_scale 0.5`,
      `${ADB} shell settings delete global animator_duration_scale`,
      `${ADB} shell pm revoke ${APP} android.permission.POST_NOTIFICATIONS`,
      `${ADB} shell run-as ${APP} tar -xf -`,
    ])
  );
  expect(fs.readFileSync(path.join(tools, 'received'), 'utf8')).toBe('the app data as I left it');
  expect(saveFolders()).toEqual([]);

  // A phone that refuses one of the cleaning steps, before any scene is captured.
  phone('android', [['window_animation_scale 0', { code: 1 }]]);
  forgetCommands();
  await expect(prepareCleanDevice(ANDROID.device, ANDROID.app)).rejects.toThrow();
  expect(commands()).toContain(`${ADB} shell settings put global window_animation_scale 1.0`);
  expect(saveFolders()).toEqual([]);
});

it.each([
  ['pressing Ctrl-C', 'SIGINT', 130],
  ['closing the terminal', 'SIGHUP', 129],
] as const)('app data comes back when `open` is stopped by %s', async (_how, signal, exitCode) => {
  phone('ios');
  let sceneAsked = false;
  const uninstallApp = installLetterbox({
    openStory: async () => ({ kind: 'no-app' }),
    openScene: async ({ sceneId }) => {
      sceneAsked = true;
      return { kind: 'scene-opened', sceneId, route: ['Inbox'] };
    },
  });
  const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
  const listeners = process.listenerCount(signal);
  await captureTranscript(async () => {
    const opened = open({ [SCENE_OPTION]: 'inbox--full' });
    // The developer stops the command once the scene is on the screen and the command waits.
    await vi.waitFor(() => expect(sceneAsked).toBe(true));
    expect(readFiles(container)).toEqual({});
    (process.emit as (event: string) => boolean)(signal);
    // A closed terminal refuses what is still printed; unheard, that would end the process here.
    if (signal === 'SIGHUP') process.stderr.emit('error', new Error('write EIO'));
    await opened;
  });
  await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(exitCode));
  uninstallApp();

  expect(readFiles(container)).toEqual(THE_DEVELOPERS_DATA);
  expect(process.listenerCount(signal)).toBe(listeners);
});

it('Ctrl-C while the phone is being set up leaves nothing of the scene on it', async () => {
  const field: PhoneToSet = {
    permissions: { camera: 'denied' },
    location: { latitude: 52.5, longitude: 13.4 },
  };
  phone('android', [
    [
      `pm revoke ${APP} android.permission.CAMERA`,
      () => {
        (process.emit as (event: string) => boolean)('SIGINT');
        return '';
      },
    ],
  ]);
  const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
  await prepareCleanDevice(ANDROID.device, ANDROID.app, field);
  await applySceneDevice(ANDROID, field);
  const launch = vi.fn(async () => undefined);
  void launchBeforePutBack(launch);
  await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(130));

  // The location was still to be set when the developer stopped, and the app still to be launched.
  expect(commands()).not.toContain(`${ADB} emu geo fix 13.4 52.5`);
  expect(launch).not.toHaveBeenCalled();
  expect(commands().filter((line) => line.includes('android.permission.CAMERA'))).toEqual([
    `${ADB} shell pm revoke ${APP} android.permission.CAMERA`,
    `${ADB} shell pm grant ${APP} android.permission.CAMERA`,
  ]);
});

it('permissions and location are set and restored', async () => {
  const field = {
    permissions: { camera: 'denied', notifications: 'denied' },
    location: { latitude: 52.5, longitude: 13.4 },
  } as const;

  phone('ios');
  const restoreIos = await prepareCleanDevice(IOS.device, IOS.app, field);
  expect(await applySceneDevice(IOS, field)).toEqual([]);
  expect(commands()).toContain(`xcrun simctl privacy SIM-1 revoke camera ${APP}`);
  expect(commands()).toContain(
    `applesimutils --byId SIM-1 --bundle ${APP} --setPermissions notifications=NO`
  );
  expect(commands()).toContain('xcrun simctl location SIM-1 set 52.5,13.4');
  writeFiles(simulator, { 'Library/TCC/TCC.db': 'camera revoked by the scene' });
  forgetCommands();
  await restoreIos();
  expect(readFiles(simulator)['Library/TCC/TCC.db']).toBe('camera as I left it');
  expect(commands()).toContain('xcrun simctl spawn SIM-1 launchctl stop com.apple.tccd');
  expect(commands()).toContain('xcrun simctl location SIM-1 clear');

  phone('android');
  const restoreAndroid = await prepareCleanDevice(ANDROID.device, ANDROID.app, field);
  expect(await applySceneDevice(ANDROID, field)).toEqual([]);
  expect(commands()).toContain(`${ADB} shell pm revoke ${APP} android.permission.CAMERA`);
  expect(commands()).toContain(`${ADB} emu geo fix 13.4 52.5`);
  forgetCommands();
  await restoreAndroid();
  expect(commands()).toContain(`${ADB} shell pm grant ${APP} android.permission.CAMERA`);
  expect(commands()).toContain(`${ADB} emu geo fix -70.25 40.5`);

  // A freshly started emulator has no last location yet: it is put back to its starting place.
  phone('android', [['dumpsys location', 'last location=null\n']]);
  forgetCommands();
  const location = { location: field.location };
  const restoreFresh = await prepareCleanDevice(ANDROID.device, ANDROID.app, location);
  expect(await applySceneDevice(ANDROID, location)).toEqual([]);
  expect(commands()).toContain(`${ADB} emu geo fix 13.4 52.5`);
  await restoreFresh();
  expect(commands()).toContain(`${ADB} emu geo fix -122.084 37.421998`);

  // A location that cannot be read first could not be put back, so the phone is not moved.
  phone('android', [['dumpsys location', 'no location providers\n']]);
  forgetCommands();
  expect(await applySceneDevice(ANDROID, { location: field.location })).toEqual([
    { setting: 'location', wanted: '52.5,13.4', why: 'phone-refused' },
  ]);
  expect(commands().filter((line) => line.includes('geo fix'))).toEqual([]);

  // A permission the app does not declare is skipped and listed; the rest is still set.
  forgetCommands();
  expect(
    await applySceneDevice(ANDROID, { permissions: { calendar: 'granted', camera: 'granted' } })
  ).toEqual([{ setting: 'calendar', wanted: 'granted', why: 'phone-refused' }]);
  expect(commands().filter((line) => line.includes('pm grant'))).toEqual([
    `${ADB} shell pm grant ${APP} android.permission.CAMERA`,
  ]);
});

it('an app id with shell characters is refused', () => {
  const projectRoot = world.project({
    'app.json': { expo: { ios: { bundleIdentifier: 'a b;c' }, android: { package: 'a;reboot' } } },
  });

  expect(appIdOf('ios', projectRoot)).toBeUndefined();
  expect(appIdOf('android', projectRoot)).toBeUndefined();
});

it('the Android proxy is set and restored', async () => {
  phone('android');
  const proxyPort = () =>
    Number(
      commands()
        .find((line) => line.includes('put global http_proxy 10.0.2.2:'))
        ?.split(':')
        .at(-1)
    );
  const uninstall = appThat(async () => {
    // The scene runs while the emulator sends everything through the proxy.
    expect(await listensOn(proxyPort())).toBe(true);
    throw new Error('the app went away');
  });
  const failed = await world.run(() => capture({ [SCENE_OPTION]: 'inbox--full' }));
  uninstall();

  expect(failed.error?.message).toBe('the app went away');
  // The emulator had no proxy, so the setting is put to none, then deleted.
  const none = commands().indexOf(`${ADB} shell settings put global http_proxy :0`);
  expect(none).toBeGreaterThan(
    commands().findIndex((line) => line.includes('http_proxy 10.0.2.2:'))
  );
  expect(commands()[none + 1]).toBe(`${ADB} shell settings delete global http_proxy`);
  expect(await listensOn(proxyPort())).toBe(false);

  phone('android', [], 'corporate.example:3128');
  forgetCommands();
  await (
    await prepareCleanDevice(ANDROID.device, ANDROID.app, undefined, 8081)
  )();
  expect(commands()).toContain(
    `${ADB} shell settings put global http_proxy corporate.example:3128`
  );

  // Never on a simulator, and never without a bundler port, as `open` runs.
  forgetCommands();
  await (
    await prepareCleanDevice(ANDROID.device, ANDROID.app)
  )();
  phone('ios');
  await (
    await prepareCleanDevice(IOS.device, IOS.app, undefined, 8081)
  )();
  expect(commands().filter((line) => line.includes('http_proxy'))).toEqual([]);
});

it('the bundler port is told to the app and put back', async () => {
  const launch = (target: SceneTarget) =>
    captureLiveScene({
      sceneId: 'chat--conversation',
      port: PORT,
      settings: STABILIZATION_SETTINGS,
      target,
    });

  phone('ios');
  await launch(IOS);
  const write = commands().indexOf(
    `xcrun simctl spawn SIM-1 defaults write ${APP} RCT_jsLocation localhost:${PORT}`
  );
  expect(write).toBeGreaterThan(-1);
  expect(write).toBeLessThan(
    commands().findIndex((line) => line.startsWith('xcrun simctl launch'))
  );

  phone('android');
  forgetCommands();
  await launch(ANDROID);
  const preferences = commands().findIndex((line) => {
    const encoded = /echo (\S+) \| base64 -d > \S+_preferences\.xml/.exec(line)?.[1];
    return (
      !!encoded &&
      Buffer.from(encoded, 'base64').toString().includes(`debug_http_host">localhost:${PORT}<`)
    );
  });
  const reverse = commands().indexOf(`${ADB} reverse tcp:${PORT} tcp:${PORT}`);
  const start = commands().findIndex((line) => line.includes('shell am start'));
  expect(preferences).toBeGreaterThan(-1);
  expect(reverse).toBeGreaterThan(-1);
  expect(Math.max(preferences, reverse)).toBeLessThan(start);

  // Afterwards: the mapping the run added goes, the one it lost comes back.
  const list = '(reverse) tcp:9 tcp:9\n(reverse) tcp:7 tcp:7\n';
  phone('android', [['reverse --list', list]]);
  const saved = await saveDeviceState(ANDROID.device, ANDROID.app, temporary);
  phone('android', [
    ['reverse --list', `(reverse) tcp:${PORT} tcp:${PORT}\n(reverse) tcp:9 tcp:9\n`],
  ]);
  forgetCommands();
  await restoreDeviceState(ANDROID.device, ANDROID.app, saved);
  expect(commands().filter((line) => / reverse (?!--list)/.test(line))).toEqual([
    `${ADB} reverse --remove tcp:${PORT}`,
    `${ADB} reverse tcp:7 tcp:7`,
  ]);

  // A phone that would not list its mappings at the save has none removed or added.
  phone('android', [['reverse --list', { code: 1 }]]);
  const unlisted = await saveDeviceState(ANDROID.device, ANDROID.app, temporary);
  phone('android', [['reverse --list', list]]);
  forgetCommands();
  await restoreDeviceState(ANDROID.device, ANDROID.app, unlisted);
  expect(commands().filter((line) => / reverse (?!--list)/.test(line))).toEqual([]);

  // On iOS the address is deleted, or written back as it was.
  const readAddress: [had: ToolSays, restored: string][] = [
    [{ code: 1 }, `delete ${APP} RCT_jsLocation`],
    ['localhost:9000\n', `write ${APP} RCT_jsLocation localhost:9000`],
  ];
  for (const [had, restored] of readAddress) {
    phone('ios', [[`read ${APP} RCT_jsLocation`, had]]);
    const before = await saveDeviceState(IOS.device, IOS.app, temporary);
    forgetCommands();
    await restoreDeviceState(IOS.device, IOS.app, before);
    expect(commands()).toContain(`xcrun simctl spawn SIM-1 defaults ${restored}`);
  }
});

it('an app that is not installed touches nothing', async () => {
  phone('ios', [['get_app_container', { code: 2 }]]);
  let reachedTheApp = false;
  const uninstall = appThat(async () => {
    reachedTheApp = true;
    throw new Error('reached');
  });

  const run = await world.run(() => capture({ [SCENE_OPTION]: 'inbox--full' }));
  uninstall();

  expect(run.output).toContain('no Sherlo app is attached');
  expect(reachedTheApp).toBe(false);
  expect(
    commands().filter((line) => /terminate|defaults|applesimutils|privacy|launch/.test(line))
  ).toEqual([]);
  expect(readFiles(container)).toEqual(THE_DEVELOPERS_DATA);
});

it('a build that is not debuggable says what to install', async () => {
  const refusal = (said: string): Answer => ['run-as', { stderr: `${said}\n`, code: 1 }];
  const advice =
    'This build is not a debug build, so Sherlo cannot read its data on the device. ' +
    'Install a debug build of your app (the debug variant, not release) and run the command again.';
  phone('android', [refusal(`run-as: package not debuggable: ${APP}`)]);

  for (const command of [capture, open]) {
    const run = await world.run(() => command({ [SCENE_OPTION]: 'inbox--full' }));
    const said = run.output + (run.error?.message ?? '');

    expect(said).toContain(advice);
    expect(said).toContain('ERROR:');
    expect(said).not.toContain('run-as');
  }
  expect(saveFolders()).toEqual([]);

  // A lost phone or an unknown package is not called that.
  for (const said of ['adb: device offline', `run-as: unknown package: ${APP}`]) {
    phone('android', [refusal(said)]);
    const failure = await prepareCleanDevice(ANDROID.device, ANDROID.app).catch(
      (error: Error) => error
    );

    expect(failure).toMatchObject({ name: 'Error', message: expect.stringContaining(said) });
  }
});

it('a save never touches the simulator keychain', async () => {
  phone('ios');
  for (const target of [IOS, ANDROID]) {
    const saved = await saveDeviceState(target.device, target.app, temporary);
    await restoreDeviceState(target.device, target.app, saved);
    await (
      await prepareCleanDevice(target.device, target.app)
    )();
  }
  expect(commands().filter((line) => /keychain|sqlite3/i.test(line))).toEqual([]);
  expect(readFiles(simulator)[KEYCHAIN]).toBe('my logins');

  // Only a signed-out scene wipes it: the debug keychain when there is one, else the classic one.
  const debug = ['keychain-2-debug.db', 'keychain-2-debug.db-wal', 'keychain-2-debug.db-shm'].map(
    (name) => `Library/Keychains/${name}`
  );
  for (const keychains of [[KEYCHAIN], debug]) {
    writeFiles(simulator, Object.fromEntries(keychains.map((file) => [file, 'my logins'])));
    forgetCommands();
    const restore = await prepareCleanDevice(IOS.device, IOS.app, { member: 'signed-out' });
    await applySceneDevice(IOS, { member: 'signed-out' });
    const wiped = commands().find((line) => line.startsWith('sqlite3'));
    expect(wiped).toContain(`${path.join(simulator, keychains[0])} DELETE FROM genp`);
    writeFiles(simulator, Object.fromEntries(keychains.map((file) => [file, 'wiped'])));
    await restore();

    for (const file of keychains) expect(readFiles(simulator)[file]).toBe('my logins');
  }
});

it('a failed picture save keeps the old picture', async () => {
  const folder = path.join(world.root, 'pictures');
  fs.mkdirSync(folder);
  const file = path.join(folder, 'screen.png');
  // Both tools leave half a picture behind: adb on its output, simctl in the file it is given.
  phone('android', [
    ['screencap', { stdout: 'half', code: 1 }],
    [
      'screenshot',
      ({ args }) => {
        fs.writeFileSync(args[args.length - 1], 'half');
        return { code: 1 };
      },
    ],
  ]);

  for (const { device } of [IOS, ANDROID]) {
    await expect(saveScreenPicture(device, file)).rejects.toThrow('failed');
    expect(fs.readdirSync(folder)).toEqual([]);

    fs.writeFileSync(file, 'the picture I had');
    await expect(saveScreenPicture(device, file)).rejects.toThrow('failed');
    expect(fs.readdirSync(folder)).toEqual(['screen.png']);
    expect(fs.readFileSync(file, 'utf8')).toBe('the picture I had');
    fs.rmSync(file);
  }

  // A missing folder fails the save.
  phone('android', [['screencap', 'picture']]);
  await expect(
    saveScreenPicture(ANDROID.device, path.join(folder, 'no-such-folder', 'screen.png'))
  ).rejects.toThrow('ENOENT');
});

// The other tests answer the tools in their own process; this one starts real programs.
it('a tool is fed from a file, saves to a file, and fails with what it said', async () => {
  const fed = path.join(world.root, 'fed');
  const saved = path.join(world.root, 'saved');
  fs.writeFileSync(fed, 'the app data');
  // Programs every computer has stand in for the phone tools.
  const cat = '/bin/cat' as DeviceTool;

  await liveDeviceState.run(cat, [], { stdinFrom: fed, stdoutTo: saved });
  expect(fs.readFileSync(saved, 'utf8')).toBe('the app data');
  await expect(
    liveDeviceState.run('/bin/sh' as DeviceTool, ['-c', 'echo package not debuggable >&2; exit 1'])
  ).rejects.toThrow('package not debuggable');
  // A missing folder fails the run; it does not crash the process.
  await expect(
    liveDeviceState.run(cat, [fed], { stdoutTo: path.join(world.root, 'none', 'saved') })
  ).rejects.toThrow('ENOENT');
});

it('a scene sets up the phone and lists what it could not set', async () => {
  /** Cleans the phone and sets it for one scene: what was not applied, and the restore. */
  async function setPhone(target: SceneTarget, field: PhoneToSet) {
    const restore = await prepareCleanDevice(target.device, target.app, field);
    return { restore, notApplied: await applySceneDevice(target, field) };
  }
  const declared = { permissions: ['camera', 'photos'], tracking: true } as const;
  const scene: PhoneToSet = {
    declared: { permissions: [...declared.permissions], tracking: true },
    permissions: { camera: 'denied' },
  };

  // Every declared permission is granted unless the scene denies it; tracking is written first.
  phone('ios');
  const granted = await setPhone(IOS, scene);
  expect(granted.notApplied).toEqual([]);
  expect(commands()).toContain(`xcrun simctl privacy SIM-1 revoke camera ${APP}`);
  expect(commands()).toContain(`xcrun simctl privacy SIM-1 grant photos ${APP}`);
  expect(commands().find((line) => line.startsWith('sqlite3'))).toContain(
    `${path.join(simulator, 'Library/TCC/TCC.db')} INSERT OR REPLACE INTO access`
  );
  expect(commands().find((line) => line.startsWith('sqlite3'))).toContain(
    `'kTCCServiceUserTracking', '${APP}'`
  );
  writeFiles(simulator, { 'Library/TCC/TCC.db': 'tracking row written' });
  await granted.restore();
  expect(readFiles(simulator)['Library/TCC/TCC.db']).toBe('camera as I left it');

  // A fresh install: dialogs ask again, data and stored logins are wiped.
  forgetCommands();
  const fresh = await setPhone(IOS, { ...scene, member: 'fresh-install' });
  expect(readFiles(container)).toEqual({});
  expect(commands()).toContain(`xcrun simctl privacy SIM-1 reset all ${APP}`);
  expect(commands()).toContain(`xcrun simctl privacy SIM-1 revoke camera ${APP}`);
  expect(commands()).toContain(`xcrun simctl privacy SIM-1 reset photos ${APP}`);
  expect(commands()).toContain('xcrun simctl spawn SIM-1 launchctl stop com.apple.SpringBoard');
  expect(commands().filter((line) => /privacy SIM-1 grant|INSERT/.test(line))).toEqual([]);
  expect(commands().find((line) => line.startsWith('sqlite3'))).toContain(
    `DELETE FROM genp WHERE agrp = '${APP}'`
  );
  await fresh.restore();
  expect(readFiles(container)).toEqual(THE_DEVELOPERS_DATA);

  // Signed out: the logins go, the other data stays.
  forgetCommands();
  const signedOut = await setPhone(IOS, { member: 'signed-out' });
  expect(readFiles(container)).toEqual(THE_DEVELOPERS_DATA);
  expect(commands().filter((line) => line.includes('reset all'))).toEqual([]);
  expect(commands().filter((line) => line.startsWith('sqlite3'))).toHaveLength(1);
  await signedOut.restore();

  phone('android');
  const android = await setPhone(ANDROID, {
    member: 'fresh-install',
    declared: { permissions: ['camera', 'notifications'], tracking: false },
    permissions: { notifications: 'denied' },
  });
  expect(commands()).toContain(`${ADB} shell pm clear ${APP}`);
  expect(commands()).toContain(
    `${ADB} shell pm revoke ${APP} android.permission.POST_NOTIFICATIONS`
  );
  await android.restore();

  // What the phone refuses, or cannot be read, comes back listed with why.
  phone('ios', [
    ['grant photos', { code: 1 }],
    ['sqlite3', { code: 1 }],
  ]);
  const refused = await setPhone(IOS, {
    member: 'signed-out',
    declared: { ...scene.declared!, unreadable: true },
  });
  expect(refused.notApplied).toEqual([
    { setting: 'member', wanted: 'signed-out', why: 'phone-refused' },
    { setting: 'permissions', wanted: 'every permission the app declares', why: 'phone-refused' },
    { setting: 'photos', wanted: 'granted', why: 'phone-refused' },
    { setting: 'tracking', wanted: 'granted', why: 'phone-refused' },
  ]);
  await refused.restore();
});

function writeFiles(root: string, files: Record<string, string>): void {
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), text);
  }
}

function readFiles(root: string, under = ''): Record<string, string> {
  const files: Record<string, string> = {};
  for (const entry of fs.readdirSync(path.join(root, under), { withFileTypes: true })) {
    const name = path.join(under, entry.name);
    if (entry.isDirectory()) Object.assign(files, readFiles(root, name));
    else files[name] = fs.readFileSync(path.join(root, name), 'utf8');
  }
  return files;
}
