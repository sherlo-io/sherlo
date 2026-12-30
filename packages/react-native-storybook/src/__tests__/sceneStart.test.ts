// How a launch that names a scene starts, as the bundler runs it: the early-boot module is
// imported before the app's first module. The phone is the React Native fake, the sealed core is
// the fake it hands out, and the scenes of the bundle are written into the generated list.
import * as fs from 'fs';
import * as http from 'http';
import type { AddressInfo } from 'net';
import * as path from 'path';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { version } from '../../package.json';
import {
  __emitMessageFromTheConnection,
  __getPhoneCalls,
  __getSentMessages,
  __resetConnection,
  __resetPhone,
  __setPhone,
} from './__mocks__/react-native';
import { writeSceneIntoBundle } from './writeSceneIntoBundle';

vi.mock('react-native-safe-area-context', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  initialWindowMetrics: { insets: { top: 47, bottom: 34, left: 0, right: 0 } },
}));

const SCENE_ID = 'chat--conversation';
const BUNDLER = 'http://localhost:8081';
const PREFIX = '@sherlo/react-native-storybook';
const realConsoleError = console.error;

const globals = globalThis as Record<string, any>;

afterEach(() => {
  __resetPhone();
  __resetConnection();
  console.error = realConsoleError;
  vi.useRealTimers();
  vi.restoreAllMocks();
  for (const name of [
    '__sherloLaunchedSceneSwitchedOn',
    '__sherloStorybookRendered',
    '__sherloDeclaredImports',
    '__SHERLO_CORE__',
    '__SHERLO_CODE_STAMP__',
    '__STORYBOOK_ADDONS_CHANNEL__',
    '__sherloTestLogBoxIgnored',
    'IS_REACT_ACT_ENVIRONMENT',
    '__DEV__',
  ]) {
    delete globals[name];
  }
});

type Launch = {
  mode?: string;
  /** The id the launch names; null for a launch that names none. */
  storyId?: string | null;
  /** The bundler the JavaScript came from; without one a runner drives the launch. */
  bundler?: boolean;
  absent?: boolean;
  methods?: Record<string, (...args: any[]) => unknown>;
  scene?: Record<string, unknown>;
};

/** A freshly started app: the phone, the bundle's scene list and the sealed core. */
async function theApp({
  mode = 'testing',
  storyId = SCENE_ID,
  bundler = false,
  absent,
  methods,
  scene = {},
}: Launch = {}) {
  // React Native's own flag, which the SDK reads.
  globals.__DEV__ = true;
  __resetPhone();
  __setPhone({
    absent,
    methods,
    constants: {
      mode,
      nativeVersion: version,
      lastState: JSON.stringify({
        requestId: 'r',
        nextSnapshot: storyId === null ? {} : { storyId },
      }),
    },
  });
  vi.resetModules();
  const { NativeModules } = (await import('react-native')) as any;
  if (bundler) NativeModules.SourceCode = { scriptURL: `${BUNDLER}/index.bundle` };
  else delete NativeModules.SourceCode;

  const loadFile = vi.fn(() => ({ default: { scenes: { Conversation: scene } } }));
  await writeSceneIntoBundle(SCENE_ID, {
    filePath: './src/chat.scenes.tsx',
    sceneName: 'Conversation',
    title: 'Chat',
    name: 'Conversation',
    loadFile,
  });
  const { getSealedCore } = await import('../coreLoading');
  const core = (absent ? null : getSealedCore()) as any;
  return {
    core,
    loadFile,
    /** How often the SDK asked the core for `method`. */
    asked: (method: string): number =>
      globals.__SHERLO_CORE__?.calls.filter((call: { method: string }) => call.method === method)
        .length ?? 0,
  };
}

/** The boot as the bundler runs it, and what it left for the next turns. */
async function boot(): Promise<void> {
  await import('../sceneBoot');
  for (let turn = 0; turn < 6; turn++) await Promise.resolve();
}

/** The app's line, started as the SDK's entry starts it: what waited for it goes out. */
async function startTheLine(): Promise<void> {
  (await import('../connection')).startTheLine();
}

const sentOf = (action: string) => __getSentMessages().filter((sent) => sent.action === action);

const phoneCallsOf = (name: string) => __getPhoneCalls().filter(([called]) => called === name);

/** The app's own module and the scene's fake of it, as the bundler's transform hands them over. */
async function appModuleAndItsMock() {
  globals.__sherloDeclaredImports = {
    storyFiles: { './src/chat.scenes.tsx': [{ specifier: '../api', moduleKey: 'src/api' }] },
    mockedModules: ['src/api'],
  };
  const { createLazyMockable, mock, startState } = await import('../mocking');
  const api = createLazyMockable('src/api', () => ({ whoAmI: () => 'real' }));
  const other = createLazyMockable('src/other', () => ({ whoAmI: () => 'real' }));
  const client = { token: null as string | null };
  // The import never settles, so only a mock installed with no import waited for can be in effect.
  const given = [
    (mock as (...args: unknown[]) => unknown)(
      () => new Promise(() => {}),
      { whoAmI: () => 'mocked' },
      '../api'
    ),
    startState(client, { token: 'ada' }),
  ];
  return { api, other, client, given };
}

/** A view tree of the app, drawn by react-test-renderer inside the wrapper the launch installed. */
async function renderTheRoot(provider: () => unknown) {
  const { act, create } = await import('react-test-renderer');
  globals.IS_REACT_ACT_ENVIRONMENT = true;
  const Wrapper = provider() as (props: { children: unknown }) => null;
  const root = createElement(Wrapper, null, createElement('div', null, 'the app'));
  let renderer: ReturnType<typeof create> | undefined;
  act(() => {
    renderer = create(root);
  });
  return {
    renderer: renderer!,
    renderAgain: () => act(() => renderer!.update(root)),
    unmount: () => act(() => renderer!.unmount()),
  };
}

const theViews = (renderer: { root: { findAllByType: (type: never) => any[] } }) =>
  renderer.root.findAllByType('View' as never);

async function wrapperProvider() {
  return (await import('./__mocks__/react-native')).__getWrapperComponentProvider();
}

it("the scene's mocks and start state are on before the app's first module, and undone after", async () => {
  const scene: { given?: unknown[] } = {};
  const { core } = await theApp({ scene });
  const { api, other, client, given } = await appModuleAndItsMock();
  scene.given = given;
  const atCapture: unknown[] = [];
  let finishTheCapture = () => {};
  core.testStory = () =>
    new Promise<void>((resolve) => {
      atCapture.push(api.whoAmI(), other.whoAmI(), client.token);
      finishTheCapture = resolve;
    });

  await boot();
  expect(atCapture).toEqual(['mocked', 'real', 'ada']);
  expect(api.whoAmI()).toBe('mocked');
  finishTheCapture();

  await vi.waitFor(() => expect(api.whoAmI()).toBe('real'));
  expect(client.token).toBeNull();
});

describe('where nothing has to start', () => {
  it('outside testing no scene file loads and nothing starts, and a second SDK copy switches nothing twice', async () => {
    const quiet: [string, Launch][] = [
      ['an ordinary app', { mode: 'default' }],
      ['a Storybook run', { mode: 'storybook' }],
      ['an app without Sherlo', { absent: true }],
    ];
    for (const [who, launch] of quiet) {
      delete globals.__sherloLaunchedSceneSwitchedOn;
      delete globals.__SHERLO_CORE__;
      __resetConnection();
      const { loadFile, asked } = await theApp(launch);
      const { api } = await appModuleAndItsMock();
      await boot();
      await startTheLine();

      expect(loadFile, who).not.toHaveBeenCalled();
      expect(api.whoAmI(), who).toBe('real');
      expect(asked('startTestSession') + asked('testStory'), who).toBe(0);
      expect(globals.__sherloTestLogBoxIgnored, who).toBeUndefined();
      expect(phoneCallsOf('notifyGetStorybookCalled'), who).toEqual([]);
      if (who === 'an ordinary app') {
        expect(__getSentMessages().map((sent) => sent.action)).toEqual(['hello']);
      }
    }

    delete globals.__sherloLaunchedSceneSwitchedOn;
    const noScene = await theApp({ storyId: 'button--primary', bundler: true });
    await boot();
    expect(noScene.loadFile).not.toHaveBeenCalled();

    delete globals.__sherloLaunchedSceneSwitchedOn;
    const first = await theApp({ bundler: true });
    await boot();
    expect(first.loadFile).toHaveBeenCalledTimes(1);
    const second = await theApp({ bundler: true });
    await boot();
    expect(second.loadFile).not.toHaveBeenCalled();
  });

  it('activating the same scene again keeps the mocks switched on at boot', async () => {
    const scene: { given?: unknown[] } = {};
    await theApp({ scene, bundler: true });
    const { api, given } = await appModuleAndItsMock();
    scene.given = given;
    await boot();

    const { activateMocksForStory } = await import('../storyMocks');
    activateMocksForStory(SCENE_ID);

    expect(api.whoAmI()).toBe('mocked');
  });
});

it('an unknown scene id answers with the known list instead of capturing Home', async () => {
  const { attach, BUNDLER_STAMP, LINE_PATH } = require('../../metro/sherloLine.js');
  const ws = require('ws');
  const server = http.createServer();
  const line = attach(server, ws.WebSocketServer || ws.Server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const heard = new Promise<void>((resolve) =>
    line.onApp((app: { onMessage: (listener: (m: { action: string }) => void) => void }) =>
      app.onMessage((m) => m.action === 'waitForACapture' && resolve())
    )
  );
  const socket = new ws(`ws://127.0.0.1:${(server.address() as AddressInfo).port}${LINE_PATH}`);
  try {
    await new Promise((resolve) => socket.once('open', resolve));
    socket.on('message', (data: unknown) =>
      __emitMessageFromTheConnection(JSON.parse(String(data)))
    );

    const { loadFile } = await theApp({
      storyId: 'chat--menu-open',
      bundler: true,
      methods: { sendMessage: (json: string) => socket.send(json) },
    });
    // The app's code is the code this bundler serves: its launch entry set the stamp.
    globals.__SHERLO_CODE_STAMP__ = BUNDLER_STAMP;
    await boot();
    await startTheLine();
    const { bundlerCapture } = await import('../captureTransport');
    const instruction = bundlerCapture()!.waitForACapture({
      mode: 'testing',
      stories: null,
      answer: null,
    });
    await heard;

    await expect(line.ask({ action: 'captureStory', sceneId: 'chat--menu-open' })).resolves.toEqual(
      {
        kind: 'no-such-story',
        known: [SCENE_ID],
      }
    );
    await expect(instruction).resolves.toEqual({});
    expect(loadFile).not.toHaveBeenCalled();
  } finally {
    socket.terminate();
    server.close();
  }
});

it("a runner's scene is shown and answered with insets and metadata, then its mocks are cleared", async () => {
  const scene: { given?: unknown[] } = {};
  const { core } = await theApp({ scene });
  const { api, given } = await appModuleAndItsMock();
  scene.given = given;
  const stories: any[] = [];
  const mockAtStory: string[] = [];
  core.testStory = async (story: unknown) => {
    stories.push(story);
    mockAtStory.push(api.whoAmI());
  };

  await boot();
  await vi.waitFor(() => expect(api.whoAmI()).toBe('real'));

  expect(mockAtStory).toEqual(['mocked']);
  expect(stories).toHaveLength(1);
  expect(stories[0].insets).toEqual({ top: 47, bottom: 34 });
  expect(typeof stories[0].collectMetadata).toBe('function');
});

it('whoever asks for the capture, the session starts once, and a missing line says so once', async () => {
  const channel = { on: () => {}, off: () => {}, emit: () => {} };
  const noCapture = `${PREFIX}: the bundler line could not start waiting for a capture`;
  const none = { startTestSession: 0, testStory: 0, startCaptureTransport: 0 };
  const rows: [string, Launch & { storybook?: boolean; channel?: boolean }, object][] = [
    ['a runner', {}, { testStory: 1 }],
    ['a bundler, scenes only', { bundler: true }, {}],
    ['a bundler, own Storybook', { bundler: true, storybook: true }, { startCaptureTransport: 1 }],
    ['a story batch, scenes only', { storyId: null }, { startTestSession: 1 }],
    ['a story batch with Storybook', { storyId: null, storybook: true }, {}],
    ['no line to wait on', { bundler: true, storybook: true, channel: false }, {}],
  ];
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});

  for (const [who, launch, expected] of rows) {
    delete globals.__sherloLaunchedSceneSwitchedOn;
    delete globals.__SHERLO_CORE__;
    delete globals.__STORYBOOK_ADDONS_CHANNEL__;
    log.mockClear();
    const { asked } = await theApp(launch);
    if (launch.storybook) {
      if (launch.channel !== false) globals.__STORYBOOK_ADDONS_CHANNEL__ = channel;
      const { recordStorybookFacts } = await import('../storybook');
      recordStorybookFacts({ storyIndex: {}, storyFiles: {}, previewAnnotations: [] });
    }
    await boot();

    expect(
      {
        startTestSession: asked('startTestSession'),
        testStory: asked('testStory'),
        startCaptureTransport: asked('startCaptureTransport'),
      },
      who
    ).toEqual({ ...none, ...expected });
    expect(
      log.mock.calls.filter(([printed]) => String(printed).startsWith(noCapture)),
      who
    ).toHaveLength(who === 'no line to wait on' ? 1 : 0);
  }
});

it('a scenes-only app reports loaded once', async () => {
  for (const storyId of [null, SCENE_ID]) {
    delete globals.__sherloLaunchedSceneSwitchedOn;
    delete globals.__sherloStorybookRendered;
    __resetConnection();
    await theApp({ storyId });
    await boot();
    await startTheLine();

    // The JavaScript watchdog reads the flag, the native one hears the call.
    expect(globals.__sherloStorybookRendered, String(storyId)).toBe(true);
    expect(phoneCallsOf('notifyGetStorybookCalled'), String(storyId)).toHaveLength(1);
    expect(sentOf('STORYBOOK_LOADED'), String(storyId)).toHaveLength(1);
  }
});

it('a scene in an own-Storybook app is wrapped once under its id, and a story launch is untouched', async () => {
  const withStorybook = async (launch: Launch) => {
    delete globals.__sherloLaunchedSceneSwitchedOn;
    const app = await theApp({ bundler: true, ...launch });
    const { recordStorybookFacts } = await import('../storybook');
    recordStorybookFacts({ storyIndex: {}, storyFiles: {}, previewAnnotations: [] });
    return app;
  };

  for (const bundler of [true, false]) {
    const { core } = await withStorybook({ bundler });
    const metadata = { viewProps: {}, texts: ['the app'], generations: [] };
    core.mergeGenerations = () => metadata;
    await boot();
    const { renderer, renderAgain, unmount } = await renderTheRoot((await wrapperProvider())!);
    renderAgain();

    expect(theViews(renderer).map((view) => view.props.testID)).toEqual([SCENE_ID]);
    expect(theViews(renderer)[0].props.collapsable).toBe(false);
    const { collectAppMetadata } = await import('../appMetadata');
    expect(collectAppMetadata()).toBe(metadata);
    unmount();
    expect(collectAppMetadata()).toBeUndefined();
  }

  await withStorybook({ storyId: 'button--primary' });
  await boot();
  const story = await renderTheRoot((await wrapperProvider())!);
  expect(theViews(story.renderer)).toEqual([]);
  story.unmount();

  // An entry that sets its own wrapper after the boot keeps it.
  await withStorybook({});
  await import('../sceneBoot');
  const { AppRegistry } = await import('./__mocks__/react-native');
  const own = () => 'the app’s own wrapper';
  AppRegistry.setWrapperComponentProvider(own);
  for (let turn = 0; turn < 6; turn++) await Promise.resolve();
  expect(await wrapperProvider()).toBe(own);

  // The scenes-only launch entry wraps the root the same way, under the scene's id.
  await theApp();
  const { wrapTheAppInStoryOfTheApp } = await import('../storyOfTheApp');
  wrapTheAppInStoryOfTheApp();
  const scenesOnly = await renderTheRoot((await wrapperProvider())!);
  expect(theViews(scenesOnly.renderer).map((view) => view.props.testID)).toEqual([SCENE_ID]);
  scenesOnly.unmount();
});

it('a scene hides the error overlay and errors are still logged', async () => {
  const sink = vi.fn();
  console.error = sink;
  const { core } = await theApp();
  await boot();

  expect(globals.__sherloTestLogBoxIgnored).toEqual([true]);
  console.error('still logged');
  expect(sink).toHaveBeenCalledWith('still logged');
  expect(core.installedWith.loggedErrors().messages).toEqual([
    { message: 'still logged', times: 1 },
  ]);
});

it('a scene that never shows leaves stage lines in order, with no typed words', async () => {
  vi.useFakeTimers();
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  const frame = { x: 0, y: 0, width: 390, height: 844 };
  const typed: unknown[] = [];
  const { core } = await theApp({
    scene: {
      play: [{ type: { testID: 'chat.name', text: 'secret-word' } }],
      ready: 'chat.name',
    },
    methods: {
      getInspectorData: async () =>
        JSON.stringify({
          viewHierarchy: {
            id: 1,
            className: 'View',
            isVisible: true,
            ...frame,
            children: [{ id: 2, className: 'TextInput', isVisible: true, ...frame, children: [] }],
          },
          density: 1,
          fontScale: 1,
        }),
      getViewVisibility: async (ids: string) =>
        JSON.stringify(
          Object.fromEntries((JSON.parse(ids) as string[]).map((id) => [id, 'visible']))
        ),
    },
  });
  // The app's one screen: a text field, as React holds it.
  const field = {
    type: 'RCTSinglelineTextInputView',
    memoizedProps: {
      testID: 'chat.name',
      onChange: (event: { nativeEvent: { text: string } }) => typed.push(event.nativeEvent.text),
    },
    stateNode: {
      canonical: { nativeTag: 2, publicInstance: { setNativeProps: () => {} } },
    },
  };
  const screen = {
    type: 'RCTView',
    memoizedProps: {},
    stateNode: { canonical: { nativeTag: 1, publicInstance: {} } },
    child: field,
  };
  const { rememberStoryOfTheApp } = await import('../componentNames');
  rememberStoryOfTheApp(screen as never);
  core.testStory = async () => {
    await core.installedWith.playSteps(SCENE_ID);
    await core.installedWith.awaitReady(SCENE_ID);
  };

  await boot();
  await startTheLine();
  await vi.advanceTimersByTimeAsync(10_000);

  const printed = log.mock.calls
    .map(([line]) => String(line))
    .filter((line) => line.startsWith(PREFIX));
  const stages = [
    'found in the bundle',
    'mocks applied',
    'capture asked for',
    'step 1 of 1 started',
    'step 1 of 1 done',
    'ready rule waited',
    'ready rule met',
  ];
  const places = stages.map((stage) =>
    printed.findIndex((line) => line.includes(`scene ${SCENE_ID} ${stage}`))
  );
  expect(places).not.toContain(-1);
  expect(places).toEqual([...places].sort((a, b) => a - b));
  const fed = sentOf('log').map((sent) => sent.line);
  expect(fed).toEqual(expect.arrayContaining(printed));
  expect([...printed, ...fed].join('\n')).not.toContain('secret-word');
  expect(typed).toEqual(['secret-word']);
});

it('the developer menu offers Toggle Storybook once, and picking it toggles', async () => {
  await theApp({ mode: 'default' });
  const { DevSettings } = await import('react-native');
  const added = vi.spyOn(DevSettings, 'addMenuItem');
  const { default: addStorybookToDevMenu } = await import('../addStorybookToDevMenu');

  addStorybookToDevMenu();
  addStorybookToDevMenu();

  expect(added.mock.calls.map(([label]) => label)).toEqual(['Toggle Storybook']);
  added.mock.calls[0][1]();
  expect(phoneCallsOf('toggleStorybook')).toHaveLength(1);
});

it('the main entry exports no scene types or preconditions, and the scenes entry does', async () => {
  const mainEntry = await import('../index');
  const scenesEntry = await import('../scenes');
  const mainEntrySource = fs.readFileSync(path.join(__dirname, '../index.ts'), 'utf8');
  const sceneTypeNames = [
    'Given',
    'Precondition',
    'PreconditionParts',
    'LongPressStep',
    'OpenStep',
    'PlayStep',
    'ReadyStep',
    'SceneDevice',
    'SceneMember',
    'ScenePermission',
    'SwipeStep',
    'TapStep',
    'TapTarget',
    'TypeStep',
  ];

  for (const name of ['freshInstall', 'given', 'signedOut']) {
    expect(Object.keys(mainEntry), name).not.toContain(name);
    expect(Object.keys(scenesEntry), name).toContain(name);
  }
  for (const name of sceneTypeNames) {
    expect(mainEntrySource, name).not.toMatch(new RegExp('\\b' + name + '\\b'));
  }
});
