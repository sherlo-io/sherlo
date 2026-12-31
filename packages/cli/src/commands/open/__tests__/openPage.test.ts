/**
 * `sherlo open` with nothing named to open: the review page over the captures kept in
 * `.sherlo/captures/`, or the same facts once, as plain data, with `--json`.
 */
import fs from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openOutsideWorld, type OutsideWorld } from '../../../__tests__/outsideWorld';
import { type ProjectFiles } from '../../../__tests__/outsideWorld/project';
import {
  forgetScenesFlag,
  installBrowser,
  installLocalServer,
  liveLocalServer,
} from '../../../seams';
import { decideScenesBeforeCommands } from '../../shared/sceneOptions';
import open from '..';

let world: OutsideWorld;
let undo: (() => void)[];

beforeEach(async () => {
  world = await openOutsideWorld();
  undo = [];
});

afterEach(async () => {
  for (const restore of undo) restore();
  await world.close();
});

type Kept = {
  record?: object;
  screen?: string;
  inspector?: object;
  ended?: string;
  device?: object;
  /** The id of a capture that is still running. */
  running?: string;
};

/** The project's folder of captures; the nth one was taken n minutes past nine. */
function captures(kept: Kept[]): ProjectFiles {
  const files: ProjectFiles = {};
  kept.forEach(({ record, screen, inspector, ended, device, running }, index) => {
    const folder = folderOf(index);
    if (record) files[`${folder}/record.json`] = record;
    if (screen) files[`${folder}/screen.png`] = screen;
    if (inspector) files[`${folder}/screen.inspector.json`] = inspector;
    if (ended) files[`${folder}/ended-on.png`] = ended;
    if (device) files[`${folder}/device.json`] = device;
    if (running) files[`${folder}/capturing`] = running;
  });
  return files;
}

function folderOf(index: number): string {
  return `.sherlo/captures/2026-11-01T09-${String(index).padStart(2, '0')}-00.000Z_capture`;
}

const scene = (sceneId: string) => ({
  kind: 'scene',
  sceneId,
  bootMs: 100.25,
  reached: { route: ['Inbox', 'Full'], ms: 200.45 },
  settled: { ms: 300.65 },
  play: [{ tap: 'send' }],
  tree: { size: { width: 390, height: 844 } },
});

const neverReached = (sceneId: string) => ({
  kind: 'never-reached',
  sceneId,
  stayedOn: ['Home'],
  ready: 'Inbox',
  waitedMs: 4200.89,
});

const story = (storyId: string, over: object) => ({
  kind: 'captured',
  storyId,
  settled: { ms: 40 },
  tree: { size: { width: 390, height: 844 } },
  ...over,
});

const webScene = (sceneId: string) => ({ kind: 'scene', web: true, sceneId });

const BROWSER = {
  browser: 'chromium',
  browserVersion: '140.0',
  screenWidth: 1280,
  screenHeight: 800,
  scale: 1,
};
const PHONE = { deviceId: 'iphone.15.pro', os: 'iOS 17' };
const EMULATOR = { local: true, model: 'pixel_xl', os: 'Android 12' };

async function printedReport() {
  const run = await world.run(() => open({ json: true }));
  return JSON.parse(run.output);
}

describe('the page of `sherlo open`', () => {
  it('the report shows what each story and scene did', async () => {
    const root = world.project(
      captures([
        /* 0 */ { record: scene('same'), screen: 'a' },
        /* 1 */ { record: scene('same'), screen: 'a', device: PHONE },
        /* 2 */ { record: scene('same'), screen: 'a', device: PHONE },
        /* 3 */ { record: scene('moved'), screen: 'a' },
        /* 4 */ { record: scene('moved'), screen: 'b' },
        /* 5 */ { record: scene('stopped'), screen: 'a' },
        /* 6 */ { record: neverReached('stopped'), ended: 'frame' },
        /* 7 */ { record: scene('again'), screen: 'a' },
        /* 8 */ { record: neverReached('again') },
        /* 9 */ { record: scene('again'), screen: 'b' },
        /* 10 */ { record: neverReached('first'), screen: 'a' },
        /* 11 */ { record: scene('first'), screen: 'b' },
        /* 12 */ {
          record: {
            kind: 'play-target-missing',
            sceneId: 'tap',
            route: ['Chat'],
            done: [{ tap: 'send' }],
            missing: { longPress: 'row' },
          },
        },
        /* 13 */ {
          record: {
            kind: 'crashed-at-boot',
            sceneId: 'boot',
            error: { name: 'TypeError', message: 'no x', file: 'App.tsx', line: 3 },
          },
        },
        /* 14 */ { record: { kind: 'crashed-mid-capture', sceneId: 'mid' } },
        /* 15 */ { record: { ...scene('half'), kind: 'incomplete' }, screen: 'a' },
        /* 16 */ {
          record: story('moving--story', { settled: 'timed-out', changing: ['Spinner'] }),
          screen: 'a',
        },
        /* 17 */ {
          record: story('threw--story', { threw: { name: 'Error', message: 'boom' } }),
          screen: 'a',
        },
        /* 18 */ { record: { kind: 'no-bundler' } },
        /* 19 */ { screen: 'half written', running: 'same' },
      ])
    );
    process.env.TZ = 'UTC';
    const picture = (index: number, file = 'screen.png') => path.join(root, folderOf(index), file);

    const report = await printedReport();

    expect(report.summary).toEqual({
      capturedCount: 6,
      notCapturedCount: 6,
      changedCount: 2,
      isLive: false,
      lastCaptureAt: '09:17',
    });
    const shown = report.captures.map(
      (capture: any) =>
        `${capture.id} ${capture.kind} ${capture.record.ending.kind}${
          capture.changed ? ' changed' : ''
        }`
    );
    // Those that were not captured come first. The same screen on another device is its own entry,
    // and a capture that never reached the app, or is still being written, is not listed.
    expect(shown).toEqual([
      'boot scene crashed-at-boot',
      'mid scene crashed-mid-capture',
      'moving--story story never-settled',
      'stopped scene never-reached',
      'tap scene play-target-missing',
      'threw--story story crashed-mid-capture',
      'again scene captured changed',
      'first scene captured',
      'half scene captured',
      'moved scene captured changed',
      'same scene captured',
      'same scene captured',
    ]);

    const by = (id: string) => report.captures.filter((capture: any) => capture.id === id);
    // A changed picture is set against the last one kept by a capture that worked.
    expect(by('moved')[0]).toMatchObject({ picture: picture(4), previousPicture: picture(3) });
    expect(by('again')[0]).toMatchObject({ picture: picture(9), previousPicture: picture(7) });
    for (const capture of [...by('first'), ...by('stopped'), ...by('same')]) {
      expect(capture).not.toHaveProperty('previousPicture');
    }
    expect(by('same')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          picture: picture(2),
          capturing: true,
          device: { sherloDeviceId: 'iphone.15.pro' },
        }),
        expect.objectContaining({
          picture: picture(0),
          device: {
            model: 'Unknown device',
            osVersion: '',
            screenWidth: 390,
            screenHeight: 844,
            screenSizeInInches: 0,
          },
        }),
      ])
    );
    expect(by('half')[0].record).toEqual({
      sceneId: 'half',
      ending: { kind: 'captured' },
      fakes: [],
      play: [{ ok: true, step: 'Tap send' }],
      ready: { ok: true, reached: 'Inbox › Full', rule: '' },
      start: { params: [], route: 'Inbox › Full', storedData: [] },
      timings: { totalMs: 601, toReadyMs: 200, toStillMs: 301 },
    });
    expect(by('stopped')[0].record).toMatchObject({
      ending: { kind: 'never-reached', stayedOn: 'Home' },
      ready: { ok: false, reached: 'Home', rule: 'Inbox' },
      timings: { totalMs: 4201 },
    });
    expect(by('tap')[0].record.play).toEqual([
      { ok: true, step: 'Tap send' },
      { ok: false, step: 'Long-press row' },
    ]);
    expect(by('boot')[0].record.ending).toMatchObject({
      at: 'App.tsx:3',
      error: 'TypeError: no x',
    });
    expect(by('mid')[0].record.ending.error).toBe('The app crashed');
    expect(by('moving--story')[0].record.ending.stillMoving).toEqual(['Spinner']);
    expect(by('threw--story')[0].record.ending.error).toBe('Error: boom');
  });

  it('--json prints absolute paths and needs no server', async () => {
    const root = world.project(
      captures([
        { record: scene('inbox'), screen: 'a', device: EMULATOR },
        { record: neverReached('stopped'), ended: 'frame' },
      ])
    );
    // `TZ` may hold a rule that names no zone; the time is then this computer's own.
    process.env.TZ = 'CET-1';

    const report = await printedReport();

    expect(report.captures.map((capture: any) => capture.picture)).toEqual([
      path.join(root, folderOf(1), 'ended-on.png'),
      path.join(root, folderOf(0), 'screen.png'),
    ]);
    expect(report.captures[1].device).toMatchObject({
      model: 'pixel_xl',
      platform: 'android',
      osVersion: '12',
    });
    expect(report.summary.lastCaptureAt).toMatch(/^\d\d:\d\d$/);
    expect(world.service.requests()).toEqual([]);
  });

  it('a web capture names its elements and says when its screen kept moving', async () => {
    const root = world.project(
      captures([
        { record: webScene('still'), screen: 'a', inspector: { density: 1 }, device: BROWSER },
        {
          record: {
            ...webScene('moving'),
            hasMovingElement: true,
            movingArea: { x: 40, y: 30, width: 20, height: 10 },
          },
          screen: 'a',
          inspector: { density: 1 },
          device: BROWSER,
        },
        { record: webScene('unread'), screen: 'a', device: BROWSER },
      ])
    );

    const [moving, still, unread] = (await printedReport()).captures;

    expect(moving).toMatchObject({
      id: 'moving',
      hasMovingElement: true,
      inspectorData: path.join(root, folderOf(1), 'screen.inspector.json'),
    });
    expect(still.inspectorData).toBe(path.join(root, folderOf(0), 'screen.inspector.json'));
    expect(still).not.toHaveProperty('hasMovingElement');
    expect(unread).not.toHaveProperty('inspectorData');
  });

  it('a web capture tells how its scene is set up, and what no mock answered', async () => {
    const said = {
      description: { id: 'inbox', name: 'Inbox/Full', play: ['Tap "Send"'] },
      fileText: 'export default {};',
      unmocked: [{ method: 'GET', address: '/cart' }],
    };
    world.project(
      captures([{ record: { ...webScene('inbox'), ...said }, screen: 'a', device: BROWSER }])
    );

    const [capture] = (await printedReport()).captures;

    expect(capture.record).toMatchObject(said);
  });

  it('a flag that needs a scene or story is refused, and so is --json beside one', async () => {
    world.project({});

    for (const options of [{ wait: true }, { port: '8081' }, { timeout: '5' }]) {
      const run = await world.run(() => open(options));
      expect(run.error?.message).toContain('needs a story or a scene to open');
    }
    const named = await world.run(() => open({ json: true, story: 'a--b' }));
    expect(named.error?.message).toContain('with no story or scene');
  });

  it('a missing page is refused, naming --json', async () => {
    world.project(captures([{ record: scene('inbox'), screen: 'a' }]));

    // Run from its sources, this install holds no built review page.
    const run = await world.run(() => open({}));

    expect(run.error?.message).toContain('--json');
    expect(run.output).not.toContain('http://');
  });

  it('the review page is served and opened, and with no terminal ends once it has opened', async () => {
    const root = world.project({
      ...captures([
        {
          record: webScene('inbox'),
          screen: 'the picture',
          inspector: { density: 1 },
          device: BROWSER,
        },
        { record: neverReached('stopped'), ended: 'the frame' },
      ]),
      'page/index.html': '<title>Review</title>',
    });
    // The server is the real one; only the page it serves is a stand-in.
    undo.push(
      installLocalServer({ ...liveLocalServer, pageFolder: () => path.join(root, 'page') })
    );
    const seen: any[] = [];
    let browserOpens = true;
    undo.push(
      installBrowser({
        open: async (address) => {
          const get = async (route: string) => (await fetch(`${address}${route}`)).text();
          const report = JSON.parse(await get('/data/report.json'));
          const pictures = [];
          for (const capture of report.captures) pictures.push(await get(`/${capture.picture}`));
          const inspected = report.captures.find((capture: any) => capture.inspectorData);
          const elements = JSON.parse(await get(`/${inspected.inspectorData}`));
          // The page reads its report again and again: the second read says it has been drawn.
          fs.rmSync(path.join(root, folderOf(1)), { recursive: true, force: true });
          const later = JSON.parse(await get('/data/report.json'));
          fs.cpSync(path.join(root, folderOf(0)), path.join(root, folderOf(1)), {
            recursive: true,
          });
          seen.push({ address, report, pictures, elements, later });
          return browserOpens;
        },
      })
    );

    const run = await world.run(() => open({}));

    const [{ address, report, pictures, elements, later }] = seen;
    expect(report.summary.isLive).toBe(true);
    expect(pictures).toEqual(['the frame', 'the picture']);
    expect(elements).toEqual({ density: 1 });
    expect(later.captures).toHaveLength(1);
    expect(run.output).toContain(address);
    expect(run.output).toContain('1 captured, 1 not captured, 0 changed');
    expect(run.output).toContain('No terminal is attached, so this stops once the page has opened');
    expect(run.output).not.toContain('Ctrl+C');
    await expect(fetch(address)).rejects.toThrow();

    browserOpens = false;
    const unopened = await world.run(() => open({}));

    expect(unopened.output).toContain(seen[1].address);
    expect(unopened.output).toContain('The browser did not open');
  });
});

describe('a phone project whose scenes are not offered gets the page of its captures', () => {
  const SCENES = {
    'app.json': JSON.stringify({ expo: { android: { package: 'com.example.chat' } } }),
    'chat.scenes.tsx': 'export default scenes({ scenes: { Open: {} } });\n',
  };

  it.each([
    { why: 'the team has no scenes', flag: false, files: SCENES },
    { why: 'nobody could tell', flag: undefined, files: SCENES },
    { why: 'no scene file is there', flag: true, files: {} },
    { why: 'nobody is at the terminal', flag: true, files: SCENES, watched: false },
    { why: 'the captures are asked for as data', flag: true, files: SCENES, json: true },
  ])('$why', async ({ flag, files, watched = true, json }) => {
    const root = world.project({
      ...captures([{ record: webScene('inbox'), screen: 'the picture', device: BROWSER }]),
      'sherlo.config.json': { projectId: 'k3j9x2ab/4' },
      'page/index.html': '<title>Review</title>',
      ...files,
    });
    forgetScenesFlag();
    if (flag !== undefined) {
      world.savedLogins({ [world.service.url]: { token: 'token', email: 'team@sherlo.io' } });
      world.service.answer('listTeams', [{ id: 'k3j9x2ab', featureFlags: { scenes: flag } }]);
    }
    let opened = 0;
    undo.push(
      forgetScenesFlag,
      installLocalServer({
        ...liveLocalServer,
        pageFolder: () => path.join(root, 'page'),
        watched: () => watched,
      }),
      installBrowser({
        open: async (address) => {
          opened += 1;
          // With nobody at the terminal the command ends once the page has read its report twice.
          await fetch(`${address}/data/report.json`);
          await fetch(`${address}/data/report.json`);
          if (watched) setTimeout(() => process.emit('SIGINT', 'SIGINT'));
          return true;
        },
      })
    );

    const run = await world.run(async () => {
      await decideScenesBeforeCommands(['open']);
      await open({ json });
    });

    expect(run.output).not.toContain('Your captures and scenes are open');
    expect(opened).toBe(json ? 0 : 1);
    if (json) expect(JSON.parse(run.output).captures).toHaveLength(1);
    else expect(run.output).toContain('1 captured, 0 not captured, 0 changed');
  });
});
