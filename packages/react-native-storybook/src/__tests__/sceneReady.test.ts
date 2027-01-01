// When a scene is ready to photograph and how its screen settles, asked as the sealed core asks it:
// the host's `awaitReady`, its `stabilize` and what it reads afterwards. The phone is the React
// Native fake, the app on screen is the fibers React would hold, and the scene is written into the
// generated list. The native stillness loops cannot run here, so their rules are read from their
// sources.
import * as fs from 'fs';
import * as path from 'path';
import { createElement, Component } from 'react';
import { act, create } from 'react-test-renderer';
import { afterEach, expect, it, vi } from 'vitest';
import { version } from '../../package.json';
import { __resetConnection, __resetPhone, __setPhone } from './__mocks__/react-native';
import { storyRunsOf } from './mocking/storyRuns';
import { writeSceneIntoBundle } from './writeSceneIntoBundle';

const keyboard = vi.hoisted(() => ({ focused: null as unknown }));
vi.mock('react-native', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  TextInput: { State: { currentlyFocusedInput: () => keyboard.focused } },
}));

const SCENE_ID = 'chat--conversation';
const SCENE_FILE = './src/chat.scenes.tsx';
const SETTINGS = [3, 6, 500, 20_000, false, 0.02, true] as const;
const SDK_ROOT = path.resolve(__dirname, '..', '..');
const priorNow = globalThis.performance.now;
const priorFetch = globalThis.fetch;

const globals = globalThis as Record<string, any>;

afterEach(() => {
  __resetPhone();
  __resetConnection();
  keyboard.focused = null;
  globalThis.fetch = priorFetch;
  Object.defineProperty(globalThis.performance, 'now', {
    configurable: true,
    writable: true,
    value: priorNow,
  });
  vi.useRealTimers();
  vi.restoreAllMocks();
  for (const name of [
    '__sherloDeclaredImports',
    '__SHERLO_CORE__',
    '__DEV__',
    'ErrorUtils',
    'IS_REACT_ACT_ENVIRONMENT',
  ]) {
    delete globals[name];
  }
});

const source = (file: string): string => fs.readFileSync(path.join(SDK_ROOT, file), 'utf8');
const ANDROID_PACKAGE = 'java/io/sherlo/storybookreactnative';
const iosStability = () => source('ios/StabilityHelper.m');
const androidStability = () => source(`android/src/main/${ANDROID_PACKAGE}/StabilityHelper.java`);

/**
 * A freshly started app in testing mode with one scene about to be photographed: what the SDK
 * handed the core, and the native stillness check it asks through it.
 */
async function theApp(
  scene: Record<string, unknown> = {},
  {
    methods = {},
    constants = {},
    fakeClock = true,
  }: {
    methods?: Record<string, (...args: any[]) => unknown>;
    constants?: Record<string, unknown>;
    fakeClock?: boolean;
  } = {}
) {
  if (fakeClock) vi.useFakeTimers();
  globals.__DEV__ = true;
  vi.spyOn(console, 'log').mockImplementation(() => {});
  /** What the native view tree says of each testID; a testID it lacks is absent. */
  const visibility: { now: Record<string, string>; asked: number } = { now: {}, asked: 0 };
  const stabilized = vi.fn(async (..._settings: unknown[]) => true);
  __resetPhone();
  __setPhone({
    constants: { mode: 'testing', nativeVersion: version, ...constants },
    methods: {
      getViewVisibility: async (ids: string) => {
        visibility.asked += 1;
        return JSON.stringify(
          Object.fromEntries(
            (JSON.parse(ids) as string[]).map((id) => [id, visibility.now[id] ?? 'absent'])
          )
        );
      },
      getInspectorData: async () => {
        throw new Error('no view tree');
      },
      stabilize: stabilized,
      ...methods,
    },
  });
  vi.resetModules();
  await writeSceneIntoBundle(SCENE_ID, {
    filePath: SCENE_FILE,
    sceneName: 'Conversation',
    title: 'Chat',
    name: 'Conversation',
    loadFile: () => ({ default: { scenes: { Conversation: scene } } }),
  });
  await import('../index');
  const { storyAboutToRender, awaitReady } = await import('../storyReady');
  storyAboutToRender(SCENE_ID);
  const host = globals.__SHERLO_CORE__.installedWith;
  const { rememberStoryOfTheApp } = await import('../componentNames');
  return {
    host,
    visibility,
    stabilized,
    /** A scene file's own wait for a view. */
    awaitReady,
    show: (root: any) => rememberStoryOfTheApp(root),
    stabilize: (): Promise<boolean> => host.native.stabilize(...SETTINGS),
  };
}

/** The scene's requests go out to the real network, each of them watched. */
async function letRequestsThrough(): Promise<void> {
  const mocking = await import('../mocking');
  storyRunsOf(mocking).activate([mocking.mockRequest.passthrough()], { storyId: SCENE_ID });
}

/** The answer of a call, the stopped clock moved by `ms`. */
async function answered<T>(call: Promise<T>, ms = 15_000): Promise<T> {
  await vi.advanceTimersByTimeAsync(ms);
  return call;
}

/** A call's failure, as its message. */
const failureOf = (call: Promise<unknown>): Promise<unknown> =>
  call.then(
    () => undefined,
    (error: Error) => error.message
  );

/** A fiber of `type` with its children under it, each linked back up to it as React links them. */
function tree(type: unknown, props: any, ...children: any[]): any {
  const parent: any = { type, pendingProps: props, memoizedProps: props, child: children[0] };
  children.forEach((child, index) => {
    child.return = parent;
    child.sibling = children[index + 1];
  });
  return parent;
}

const textView = (text: string) =>
  tree('RCTText', {}, { memoizedProps: text, child: null, sibling: null });
const labelled = (accessibilityLabel: string) => tree('RCTView', { accessibilityLabel });
const container = (state: unknown, ...children: any[]) =>
  tree(() => null, { value: { getRootState: () => state } }, ...children);
const screen = (key: string, ...children: any[]) =>
  tree(() => null, { value: { name: key.split('-')[0], key } }, ...children);

it('ready waits for the named view and the gone views, then stillness, before every capture', async () => {
  const app = await theApp({
    ready: { testID: 'chat.list', gone: 'splash', requestsIdle: false },
  });
  app.visibility.now = { splash: 'visible' };
  const settled = app.stabilize();
  await vi.advanceTimersByTimeAsync(2_000);
  expect(app.stabilized).not.toHaveBeenCalled();

  app.visibility.now = { splash: 'visible', 'chat.list': 'visible' };
  await vi.advanceTimersByTimeAsync(2_000);
  expect(app.stabilized).not.toHaveBeenCalled();

  // Still mounted but faded out counts as gone, just as a view no longer in the tree does.
  app.visibility.now = { splash: 'invisible', 'chat.list': 'visible' };
  expect(await answered(settled, 200)).toBe(true);
  expect(app.stabilized.mock.calls).toEqual([[...SETTINGS]]);

  // The parts of one capture share one proof; the next capture proves it again.
  const asked = app.visibility.asked;
  await answered(app.stabilize(), 200);
  expect(app.visibility.asked).toBe(asked);
  app.host.clearMocks();
  app.visibility.now = {};
  const next = app.stabilize();
  await vi.advanceTimersByTimeAsync(1_000);
  expect(app.stabilized).toHaveBeenCalledTimes(2);
  app.visibility.now = { 'chat.list': 'visible' };
  expect(await answered(next, 200)).toBe(true);
  expect(app.stabilized).toHaveBeenCalledTimes(3);
  expect(await answered(app.host.awaitReady(SCENE_ID))).toEqual({
    outcome: 'shown',
    ready: 'chat.list',
  });

  // A rule of views that must leave, and a scene with no rule at all.
  const leaving = await theApp({ ready: { gone: 'splash', requestsIdle: false } });
  expect(await answered(leaving.host.awaitReady(SCENE_ID))).toEqual({
    outcome: 'gone',
    gone: ['splash'],
  });
  const bare = await theApp();
  expect(await answered(bare.stabilize())).toBe(true);
  expect(bare.visibility.asked).toBe(0);
  expect(bare.stabilized).toHaveBeenCalledTimes(1);

  // Stillness ends at three matching screenshots, the first included: two still pairs, on both
  // platforms.
  for (const native of [iosStability(), androidStability()]) {
    expect(native).toMatch(
      /stillPairsForMatchingScreenshots\((?:double|int) matchingScreenshots\)\s*\{\s*return (?:MAX|Math\.max)\((?:\(int32_t\))?matchingScreenshots - 1, 1\);/
    );
  }
  expect(iosStability()).toContain(
    'params.required_still_pairs = stillPairsForMatchingScreenshots(requiredMatches);'
  );
  expect(androidStability()).toMatch(
    /StillnessDecision\.begin\(\s*stillPairsForMatchingScreenshots\(requiredMatches\),\s*minScreenshotsCount,/
  );
});

it('the ready rule matches a whole view text or label', async () => {
  const app = await theApp();
  app.show(
    tree(
      'RCTView',
      {},
      textView('It’s “ready”'),
      textView('  Nearby: 5 km '),
      textView('first line\nsecond line'),
      labelled('Back')
    )
  );
  const outcomeOf = async (rule: Record<string, unknown>) =>
    (
      await answered(
        app.awaitReady({ ...rule, timeoutMs: 300, requestsIdle: false }) as Promise<{
          outcome: string;
        }>
      )
    ).outcome;

  // [the rule, whether the screen shows it]
  const rows: [Record<string, unknown>, string][] = [
    [{ text: 'It\'s "ready"' }, 'shown'],
    [{ text: 'It’s “ready”' }, 'shown'],
    [{ text: 'Nearby: 5 km' }, 'shown'],
    [{ text: 'first line second line' }, 'shown'],
    [{ label: 'Back' }, 'shown'],
    [{ text: ['Nearby: 5 km'], label: 'Back' }, 'shown'],
    [{ text: 'Nearby' }, 'timed-out'],
    [{ text: 'first line second lime' }, 'timed-out'],
    [{ label: 'back' }, 'timed-out'],
    [{ text: 'Back' }, 'timed-out'],
  ];
  for (const [rule, outcome] of rows) {
    expect(await outcomeOf(rule), JSON.stringify(rule)).toBe(outcome);
  }
});

it('a scene that is not ready says in one line what was missing', async () => {
  const limit = { timeoutMs: 1_000, requestsIdle: false };
  const NOT_READY = `Story ${SCENE_ID} was not ready after 1 s: `;
  // [the ready rule, what the native view tree says, what the line names]
  const rows: [Record<string, unknown>, Record<string, string>, string][] = [
    [{ testID: 'chat.list', ...limit }, {}, 'no view on screen has testID "chat.list".'],
    [
      { testID: 'chat.list', ...limit },
      { 'chat.list': 'invisible' },
      'view "chat.list" is on screen but not drawn.',
    ],
    [
      { testID: 'chat.list', ...limit },
      { 'chat.list': 'unreached' },
      'view "chat.list" is past the inspector\'s depth limit, so it cannot be seen.',
    ],
    [
      { testID: 'chat.list', gone: 'splash', ...limit },
      { splash: 'unreached' },
      'no view on screen has testID "chat.list"; view "splash" is past the inspector\'s depth limit and was read as gone.',
    ],
    [{ gone: 'splash', ...limit }, { splash: 'visible' }, 'view "splash" is still showing.'],
    [
      { text: 'Discover', label: 'Back', ...limit },
      {},
      'no view on screen shows the text "Discover"; no view on screen has the accessibility label "Back".',
    ],
  ];
  for (const [ready, views, named] of rows) {
    const app = await theApp({ ready });
    app.visibility.now = views;
    expect(await answered(failureOf(app.stabilize())), named).toBe(NOT_READY + named);
    expect(app.stabilized).not.toHaveBeenCalled();
  }

  const unreadable = await theApp(
    { ready: { testID: 'chat.list', ...limit } },
    {
      methods: {
        getViewVisibility: async () => {
          throw new Error('no view tree');
        },
      },
    }
  );
  expect(await answered(failureOf(unreadable.stabilize()))).toBe(
    `${NOT_READY}the native view tree could not be read.`
  );

  // A request the screen made and no answer yet.
  globalThis.fetch = (() => new Promise(() => {})) as typeof fetch;
  const busy = await theApp({ ready: { testID: 'chat.list', timeoutMs: 1_000 } });
  await letRequestsThrough();
  busy.visibility.now = { 'chat.list': 'visible' };
  void fetch('https://api.example/chats');
  expect(await answered(failureOf(busy.stabilize()))).toBe(
    `${NOT_READY}1 request still in flight: GET https://api.example/chats.`
  );
});

it('a ready view on another route is not reached', async () => {
  const app = await theApp({ ready: { text: 'Hello', timeoutMs: 300, requestsIdle: false } });
  const tabs = {
    index: 1,
    routes: [
      { name: 'List', key: 'List-1' },
      { name: 'Chat', key: 'Chat-2' },
    ],
  };
  const stayedOn = async () =>
    (await answered<{ stayedOn?: string[] }>(app.host.awaitReady(SCENE_ID))).stayedOn;

  app.show(container(tabs, screen('List-1', textView('Hello')), screen('Chat-2')));
  expect(await answered(app.host.awaitReady(SCENE_ID))).toMatchObject({
    outcome: 'timed-out',
    stayedOn: ['Chat'],
  });
  app.show(container(tabs, screen('List-1'), screen('Chat-2', textView('Hello'))));
  expect(await answered(app.host.awaitReady(SCENE_ID))).toMatchObject({ outcome: 'shown' });

  // Nested stack, tab and modal navigators, and a deep link still waiting in a route's params.
  app.show(
    container({
      index: 1,
      routes: [
        { name: 'Main' },
        { name: 'Modal', state: { type: 'tab', routes: [{ name: 'First' }, { name: 'Second' }] } },
      ],
    })
  );
  expect(await stayedOn()).toEqual(['Modal', 'First']);
  app.show(
    container({
      index: 0,
      routes: [{ name: 'Modal', params: { screen: 'Tabs', params: { screen: 'Chat' } } }],
    })
  );
  expect(await stayedOn()).toEqual(['Modal', 'Tabs', 'Chat']);

  // An app's own container inside an outer one's screen; a container in a screen left behind.
  app.show(
    container(
      { index: 0, routes: [{ name: 'index', key: 'index-1' }] },
      screen('index-1', container(tabs, screen('List-1'), screen('Chat-2')))
    )
  );
  expect(await stayedOn()).toEqual(['index', 'Chat']);
  // Each container judges the screens drawn in it by its own state.
  for (const [drawnOn, outcome] of [
    ['Chat-2', 'shown'],
    ['List-1', 'timed-out'],
  ]) {
    app.show(
      container(
        { index: 0, routes: [{ name: 'index', key: 'index-1' }] },
        screen(
          'index-1',
          container(
            tabs,
            screen('List-1', ...(drawnOn === 'List-1' ? [textView('Hello')] : [])),
            screen('Chat-2', ...(drawnOn === 'Chat-2' ? [textView('Hello')] : []))
          )
        )
      )
    );
    const answer = await answered<{ outcome: string }>(app.host.awaitReady(SCENE_ID));
    expect(answer.outcome, drawnOn).toBe(outcome);
  }
  // The inner container is on the view's own screen, but the outer screen around it was left.
  app.show(
    container(
      tabs,
      screen(
        'List-1',
        container(
          { routes: [{ name: 'Elsewhere', key: 'Elsewhere-9' }] },
          screen('Elsewhere-9', textView('Hello'))
        )
      ),
      screen('Chat-2')
    )
  );
  expect(await answered(app.host.awaitReady(SCENE_ID))).toMatchObject({
    outcome: 'timed-out',
    stayedOn: ['Chat'],
  });

  app.show(
    tree(() => null, {
      value: {
        getRootState: () => {
          throw new Error('no state');
        },
      },
    })
  );
  expect(await stayedOn()).toEqual([]);
});

it('an error during the wait wins over the timeout, and a mock failure is judged after settling', async () => {
  const thrown = { name: 'TypeError', message: 'boom', stack: '', componentStack: '' };
  const ready = { testID: 'chat.list', timeoutMs: 1_000, requestsIdle: false };

  const threw = await theApp({ ready });
  const settled = threw.stabilize();
  await vi.advanceTimersByTimeAsync(300);
  (await import('../storyErrors')).recordStoryError(SCENE_ID, thrown);
  expect(await answered(settled, 300)).toBe(true);
  expect(threw.host.threwOf(SCENE_ID)).toMatchObject({ name: 'TypeError', message: 'boom' });
  // A scene file's own wait throws the scene's error.
  const own = threw.awaitReady(ready).then(
    () => undefined,
    (error: Error) => `${error.name}: ${error.message}`
  );
  expect(await answered(own, 200)).toBe('TypeError: boom');

  // A fatal error (React Native's red screen) ends the wait too; the app's own handler runs on.
  const crashed = await theApp({ ready });
  const earlier = vi.fn();
  let handler: (error: unknown, isFatal?: boolean) => void = earlier;
  globals.ErrorUtils = {
    getGlobalHandler: () => earlier,
    setGlobalHandler: (next: typeof handler) => {
      handler = next;
    },
  };
  const waiting = crashed.stabilize();
  await vi.advanceTimersByTimeAsync(300);
  const error = new Error('undefined is not a function');
  error.stack = 'Error: undefined is not a function\n    at Chat (chat.tsx:12:3)';
  handler(error, false);
  expect(crashed.host.threwOf(SCENE_ID)).toBeUndefined();
  handler(error, true);
  expect(await answered(waiting, 300)).toBe(true);
  expect(crashed.host.threwOf(SCENE_ID)).toEqual({
    name: 'Error',
    message: 'undefined is not a function',
    topFrames: ['at Chat (chat.tsx:12:3)'],
  });
  expect(earlier).toHaveBeenCalledTimes(2);

  // The app imports its mocked modules as it renders, after the first look at the scene.
  const appWithAnUnreadMock = async () => {
    const app = await theApp({ ready });
    globals.__sherloDeclaredImports = {
      storyFiles: { [SCENE_FILE]: [{ specifier: '../own', moduleKey: 'own' }] },
      mockedModules: ['own'],
    };
    (await import('../mocking')).createLazyMockable('own', () => ({ label: 'real' }));
    (await import('../storyMocks')).activateSceneMocks(
      SCENE_ID,
      [{ mocks: { own: { label: 'scene' } } }],
      SCENE_FILE
    );
    return app;
  };

  // A screen that never came used no mock: only what the wait missed is told.
  const neverCame = await appWithAnUnreadMock();
  const timedOut = await answered(failureOf(neverCame.stabilize()), 1_500);
  expect(timedOut).toMatch(/^Story chat--conversation was not ready after 1 s: .*chat\.list/);
  expect(neverCame.host.threwOf(SCENE_ID)).toBeUndefined();

  const mocked = await appWithAnUnreadMock();
  const judged = mocked.stabilize();
  await vi.advanceTimersByTimeAsync(500);
  expect(mocked.host.threwOf(SCENE_ID)).toBeUndefined();
  expect(mocked.stabilized).not.toHaveBeenCalled();
  mocked.visibility.now = { 'chat.list': 'visible' };
  await answered(judged, 200);
  expect(mocked.host.causeOfCrash(SCENE_ID).message).toContain('nothing in the story read it');
});

it('an auto-focused field is waited for, and one that cannot take focus is not', async () => {
  const publicInstance = { name: 'the field' };
  const field = () =>
    tree(
      'RCTView',
      {},
      Object.assign(
        tree('RCTSinglelineTextInputView', { autoFocus: true, testID: 'message-input' }),
        { stateNode: { canonical: { publicInstance } } }
      )
    );
  const settle = (app: Awaited<ReturnType<typeof theApp>>) =>
    app.host.native.stabilize(3, 3, 500, 5_000, false, 0, true) as Promise<boolean>;

  // A run whose native side lets fields take focus.
  const focusable = { constants: { fieldsTakeFocus: true } };
  const late = await theApp({}, focusable);
  late.show(field());
  const settling = settle(late);
  await vi.advanceTimersByTimeAsync(350);
  keyboard.focused = publicInstance;
  expect(await answered(settling)).toBe(true);
  // The field took focus on the poll at 400 ms: the settle has 5000 - 400 ms left.
  expect(late.stabilized.mock.calls[0][3]).toBe(4_600);

  // Already focused, with no keyboard on screen: nothing to wait for.
  const already = await theApp({}, focusable);
  already.show(field());
  expect(await answered(settle(already))).toBe(true);
  expect(already.stabilized.mock.calls[0][3]).toBe(5_000);

  keyboard.focused = null;
  const never = await theApp({}, focusable);
  never.show(field());
  expect(await answered(settle(never))).toBe(false);
  expect(never.host.neverSettledOf(SCENE_ID).unfocused).toEqual(['message-input']);

  const locked = await theApp({}, { constants: { fieldsTakeFocus: false } });
  locked.show(field());
  expect(await answered(settle(locked))).toBe(true);
  expect(locked.stabilized.mock.calls[0][3]).toBe(5_000);
  expect(locked.host.neverSettledOf(SCENE_ID)).toBeUndefined();
});

it('a screen that never stops changing names what kept changing', async () => {
  const named = (name: string) => Object.defineProperty(() => null, 'name', { value: name });
  const host = (type: string, tag: number, props: object = {}, ...children: any[]) =>
    Object.assign(tree(type, props, ...children), { stateNode: { canonical: { nativeTag: tag } } });
  // Two looks at the native tree: the second has the tags in `moved` sitting lower.
  const node = (id: number, y: number, children: object[] = []) => ({
    id,
    isVisible: true,
    x: 0,
    y,
    width: 100,
    height: 20,
    children,
  });
  const looks = [[], [1, 4, 5]].map((moved: number[]) =>
    JSON.stringify({
      density: 1,
      viewHierarchy: node(
        0,
        0,
        [1, 2, 3, 4, 5].map((id) => node(id, moved.includes(id) ? 40 : 0))
      ),
    })
  );
  const words = { memoizedProps: 'Hello', child: null, sibling: null };
  let look = 0;
  globalThis.fetch = (async () => ({ ok: true })) as unknown as typeof fetch;
  const changing = await theApp(
    {},
    {
      methods: {
        getInspectorData: async () => {
          if (look === 1) words.memoizedProps = 'Hello again';
          return looks[look++ % 2];
        },
        stabilize: async () => false,
      },
    }
  );
  changing.show(
    tree(
      'RCTView',
      {},
      tree(
        named('LoadingSpinner'),
        {},
        tree(named('ActivityIndicator'), {}, host('RCTActivityIndicatorView', 1))
      ),
      tree(
        named('Greeting'),
        {},
        host('RCTView', 2, {}, tree(named('Text'), {}, host('RCTText', 3, {}, words)))
      ),
      tree(named('View'), {}, host('RCTView', 4, { testID: 'banner' })),
      host('RCTView', 5)
    )
  );
  await letRequestsThrough();
  await fetch('https://cdn.example.com/intro.mp4');

  expect(await answered(changing.stabilize())).toBe(false);
  // A view drawn by no component of the app is named by its test id, or left out.
  expect(changing.host.neverSettledOf(SCENE_ID)).toEqual({
    route: [],
    changing: ['LoadingSpinner', 'Greeting', 'testID "banner"'],
    unfocused: [],
  });
  expect(changing.host.unansweredRequestsOfStory(SCENE_ID)).toEqual([
    expect.objectContaining({ method: 'GET', url: 'https://cdn.example.com/intro.mp4' }),
  ]);

  // A video's frames change where its view does not: the module that draws the surface is named.
  const video = await theApp({}, { methods: { stabilize: async () => false } });
  video.show(
    tree(
      'RCTView',
      {},
      // An Expo view's class ends in a number of its build, which the name drops.
      tree(
        named('IntroVideo'),
        {},
        tree('ViewManagerAdapter_ExpoVideo_VideoView_7906577109235659898', {})
      ),
      tree(named('Teaser'), {}, tree('RCTVideo', {})),
      tree(named('Loop'), {}, tree('SomePlayerVideoView', {})),
      tree(named('Title'), {}, tree('RCTText', {}))
    )
  );
  expect(await answered(video.stabilize())).toBe(false);
  expect(video.host.neverSettledOf(SCENE_ID).changing).toEqual([
    'ViewManagerAdapter_ExpoVideo_VideoView from expo-video',
    'RCTVideo from react-native-video',
    'SomePlayerVideoView',
  ]);
});

it('animations are held still before the picture, and a faked video settles', async () => {
  const asked: string[] = [];
  const drawsVideo = (fiber: any): boolean =>
    !!fiber &&
    ((typeof fiber.type === 'string' && /video/i.test(fiber.type)) ||
      drawsVideo(fiber.child) ||
      drawsVideo(fiber.sibling));
  let root: any;
  const app = await theApp(
    {},
    {
      methods: {
        holdAnimationsStill: async () => {
          asked.push('hold animations still');
          return true;
        },
        // A playing video's frames differ in every pair; a still view's never do.
        stabilize: async () => {
          asked.push('stabilize');
          return !drawsVideo(root);
        },
      },
    }
  );
  globals.IS_REACT_ACT_ENVIRONMENT = true;
  globals.__sherloDeclaredImports = {
    storyFiles: { [SCENE_FILE]: [{ specifier: 'expo-video', moduleKey: 'expo-video' }] },
    mockedModules: ['expo-video'],
  };
  const { createLazyMockable, mock } = await import('../mocking');
  // expo-video's VideoView as the package ships it: a class with statics, drawing the native
  // video surface. The bundler hands the app this stand-in in its place.
  class VideoView extends Component {
    static isPictureInPictureSupported = () => false;
    render() {
      return createElement('ViewManagerAdapter_ExpoVideo_VideoView_7906577109235659898');
    }
  }
  const expoVideo = createLazyMockable('expo-video', () => ({ __esModule: true, VideoView }));
  const declare = mock as (...args: unknown[]) => ReturnType<typeof mock>;
  const faked = { VideoView: () => createElement('RCTView', { testID: 'intro-video' }) };
  (await import('../storyMocks')).activateSceneMocks(
    SCENE_ID,
    [{ mocks: [declare(() => Promise.resolve(expoVideo), faked, 'expo-video')] }],
    SCENE_FILE
  );
  let renderer!: ReturnType<typeof create>;
  act(() => {
    renderer = create(createElement(() => createElement(expoVideo.VideoView)));
  });
  root = (renderer.root as unknown as { _fiber: any })._fiber;
  app.show(root);

  expect(await answered(app.stabilize())).toBe(true);
  expect(asked).toEqual(['hold animations still', 'stabilize']);
  act(() => renderer.unmount());

  // iOS holds each Core Animation loop on its own start and leaves an animation that ends alone,
  // only where a Sherlo run can follow: a release app keeps its animations.
  const hold = source('ios/SherloAnimationHold.m');
  expect(hold).toMatch(
    /if \(!SherloLoopsForever\(animation\) \|\| animation\.speed == 0\) continue;/
  );
  expect(hold).toContain('held.speed = 0;');
  expect(hold).toContain('held.timeOffset = animation.timeOffset;');
  expect(source('ios/SherloModuleCore.m')).toMatch(
    /- \(BOOL\)holdAnimationsStill \{\s*if \(!\[SherloLine runCanFollowInDefaultMode:/
  );
  expect(source('ios/SherloModule.mm')).toMatch(
    /\+ \(void\)load \{\s*\[SherloRequestAnswers installWhereARunCanFollow:\[SherloLine runCanFollowInDefaultMode:YES\]\];/
  );
  expect(source('ios/SherloLine.m')).toMatch(
    /runCanFollowInDefaultMode:\(BOOL\)defaultMode \{\s*#if DEBUG\s*return YES;\s*#else\s*return !defaultMode \|\| \[self addressHandedAtLaunch\] != nil;/
  );
  // Android's animator scale of 0 already ends every loop on one frame: its hold changes nothing.
  for (const arch of ['newarch', 'oldarch']) {
    expect(source(`android/src/${arch}/${ANDROID_PACKAGE}/SherloModule.java`), arch).toMatch(
      /public void holdAnimationsStill\(Promise promise\)/
    );
  }
});

it('settle and boot times ignore a mocked clock', async () => {
  // The phone has been up for days: times are counted from JavaScript start, never from that.
  const clock = { ms: 356_130_293.7 };
  const setNow = (now: () => number) =>
    Object.defineProperty(globalThis.performance, 'now', {
      configurable: true,
      writable: true,
      value: now,
    });
  setNow(() => clock.ms);
  const app = await theApp({}, { fakeClock: false });
  const { mockClock } = await import('../mocking');
  (await import('../storyMocks')).activateSceneMocks(
    SCENE_ID,
    [{ mocks: [mockClock('2020-01-02T03:04:05.000Z')] }],
    SCENE_FILE
  );
  try {
    expect(Date.now()).toBe(Date.parse('2020-01-02T03:04:05.000Z'));
    // A clock mocked after load, of the date or of performance, is not the one the settle reads.
    setNow(() => 0);
    const startedAt = app.host.monotonicNow();
    clock.ms += 250;
    expect(app.host.monotonicNow() - startedAt).toBe(250);
    expect(app.host.monotonicNow()).toBeLessThan(60_000);
    // A clock that steps back never makes a settle shorter.
    clock.ms -= 1_000;
    expect(app.host.monotonicNow() - startedAt).toBe(250);
  } finally {
    app.host.clearMocks();
  }
  // Booting a scene loads this clock before the app's first module.
  expect(source('src/sceneBoot.ts')).toMatch(/^import '\.\/settleClock';$/m);
  // The native loops time the settle on clocks that never step back either.
  expect(iosStability()).toContain('CACurrentMediaTime()');
  expect(androidStability()).not.toContain('System.currentTimeMillis()');
  expect(androidStability()).toContain('SystemClock.uptimeMillis()');
});

it('a settle that times out fails the capture, and one that never answers is bounded', async () => {
  const unstable = await theApp({}, { methods: { stabilize: async () => false } });
  expect(await answered(unstable.stabilize())).toBe(false);

  // A screen that keeps redrawing: the snapshot request still goes out, in a bounded time.
  const hung = await theApp({}, { methods: { stabilize: () => new Promise(() => {}) } });
  let answer: boolean | undefined;
  void hung.stabilize().then((settled) => (answer = settled));
  await vi.advanceTimersByTimeAsync(34_000);
  expect(answer).toBeUndefined();
  await vi.advanceTimersByTimeAsync(2_000);
  expect(answer).toBe(false);
  expect(hung.host.neverSettledOf(SCENE_ID)).toEqual({ route: [], changing: [], unfocused: [] });

  // Every native verdict but still resolves false, on both platforms, a failed screenshot included.
  expect(iosStability()).toContain('resolve(verdict == SHERLO_STILL_STABLE ? @YES : @NO);');
  expect(androidStability()).toMatch(
    /STILL_UNSTABLE\) \{\s*Log\.d\(TAG, "UI is not stable - timeout with no matches"\);\s*finish\(false\);/
  );
  expect(androidStability()).toMatch(/!= CompiledCore\.STILL_CONTINUE\) \{[^}]*finish\(false\);/);
  expect(androidStability()).not.toContain('throw firstCaptureFailed;');
  expect(androidStability()).toMatch(
    /catch \(RuntimeException firstCaptureFailed\) \{[^}]*onResult\(false\);/
  );
});
