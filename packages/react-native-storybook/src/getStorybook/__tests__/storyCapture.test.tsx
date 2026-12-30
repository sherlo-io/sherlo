/**
 * A story capture as an app runs it: getStorybook() over a small Storybook, rendered by React, on a
 * fake phone, with a fake bundler line and a fake sealed core in the walk's place.
 */
import React, { useState, useSyncExternalStore } from 'react';
import { create } from 'react-test-renderer';

import { version } from '../../../package.json';
import {
  __emitMessageFromTheConnection,
  __resetConnection,
  __resetPhone,
  __setPhone,
} from '../../__tests__/__mocks__/react-native';
import { storyRunsOf } from '../../__tests__/mocking/storyRuns';

vi.mock('react-native', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useColorScheme: () => 'light',
}));
// Storybook's theme package asks Node for React Native, which Node cannot read.
vi.mock('@storybook/react-native-theming', () => ({
  theme: { background: { content: 'white' } },
  darkTheme: { background: { content: 'black' } },
}));
vi.mock('react-native-safe-area-context', () => {
  const insets = { top: 47, right: 0, bottom: 34, left: 0 };
  return {
    SafeAreaProvider: ({ children }: { children: unknown }) => children,
    useSafeAreaInsets: () => insets,
  };
});

// The flag React Native gives every bundle.
(globalThis as { __DEV__?: boolean }).__DEV__ = true;

const STORY = 'chat--list';
const SAYING = { mode: 'testing', stories: [STORY], answer: null } as never;

const mounted: ReturnType<typeof create>[] = [];

/**
 * The SDK as an app starting in `mode` loads it, on a phone no runner handed any settings to.
 * With `bundler` the app's JavaScript came from one, and its line hands `captures` in turn.
 */
async function appStarting(
  mode: 'testing' | 'storybook',
  { bundler = false, captures = [] as Record<string, unknown>[] } = {}
) {
  __setPhone({
    constants: { mode, config: '', lastState: '', nativeVersion: version },
    methods: {
      sendMessage: (messageJson: string) => {
        if (JSON.parse(messageJson).action !== 'waitForACapture') return;
        const capture = captures.shift();
        queueMicrotask(() =>
          __emitMessageFromTheConnection({ action: 'captureInstruction', ...capture })
        );
      },
      awaitFrameCommit: () => new Promise((resolve) => setImmediate(() => resolve(true))),
    },
  });
  vi.resetModules();
  const { NativeModules } = await import('react-native');
  if (bundler) {
    NativeModules.SourceCode = { scriptURL: 'http://localhost:8081/index.bundle' };
  } else {
    delete NativeModules.SourceCode;
  }
  // The package's entry, which every app imports first: it opens the line.
  await import('../..');
  const mocking = await import('../../mocking');
  return {
    ...(await import('..')),
    ...mocking,
    ...storyRunsOf(mocking),
    ...(await import('../../runnerWalk')),
    ...(await import('../../componentNames')),
    ...(await import('../../coreLoading')),
  };
}

type App = Awaited<ReturnType<typeof appStarting>>;

/** The sealed core the app installed: what it was asked, and its walk, which a test may replace. */
function theCore() {
  return (globalThis as any).__SHERLO_CORE__ as {
    calls: { method: string; args: any[] }[];
    testStory: (story: unknown) => Promise<void>;
  };
}

function callsOfTheCore(method: string) {
  return theCore().calls.filter((call) => call.method === method);
}

/**
 * A Storybook view and channel that draw a story the way React Native Storybook does: the story
 * picked stays mounted, with what it drew since, until the view is handed none.
 */
function aStorybook(annotation: () => App['sherloAnnotation']) {
  const listeners = new Map<string, Set<() => void>>();
  const redraws = new Set<() => void>();
  let drawn: string | null = null;
  let selected: string | null = null;
  let showBanner: (banner: string) => void = () => {};

  function setStory(story: { id: string } | null): void {
    drawn = story?.id ?? null;
    redraws.forEach((redraw) => redraw());
  }

  function ChatList() {
    const [banner, setBanner] = useState<string | null>(null);
    showBanner = setBanner;
    return React.createElement('Text', { testID: 'chats' }, banner ?? 'Chats');
  }

  function StoryView() {
    const storyId = useSyncExternalStore(
      (redraw) => {
        redraws.add(redraw);
        return () => redraws.delete(redraw);
      },
      () => drawn
    );
    return storyId ? annotation().decorators[0](ChatList, { id: storyId }) : null;
  }

  const channel = {
    on: (event: string, listener: () => void) => {
      listeners.set(event, (listeners.get(event) ?? new Set()).add(listener));
    },
    off: (event: string, listener: () => void) => {
      listeners.get(event)?.delete(listener);
    },
    emit: (event: string, { storyId }: { storyId: string }) => {
      if (event !== 'setCurrentStory' && event !== 'forceRemount') return;
      selected = storyId;
      setStory({ id: storyId });
      listeners.get('storyRendered')?.forEach((listener) => listener());
    },
  };

  const getStorybookUI = vi.fn(() => () => <StoryView />);

  return {
    getStorybookUI,
    channel,
    view: {
      getStorybookUI,
      _channel: channel,
      _setStory: setStory,
      _preview: {
        get currentSelection() {
          return selected === null ? undefined : { storyId: selected };
        },
      },
    } as never,
    showsABanner: (banner: string) => showBanner(banner),
  };
}

/** The app mounts what getStorybook() returned. */
function mount(Entry: () => React.ReactElement) {
  const screen = create(<Entry />);
  mounted.push(screen);
  return screen;
}

/** What the screen shows of the story, once it shows `text`. */
async function theStoryShowing(screen: ReturnType<typeof create>, text: string) {
  await vi.waitFor(() => expect(JSON.stringify(screen.toJSON())).toContain(`"${text}"`));
  return screen.toJSON();
}

/** The road the SDK handed the core to walk captures on. */
function theCaptureRoad() {
  return callsOfTheCore('startCaptureTransport')[0].args[0].capture as {
    waitForACapture: (saying: unknown) => Promise<{ storyId: string }>;
  };
}

afterEach(() => {
  mounted.splice(0).forEach((screen) => screen.unmount());
  vi.useRealTimers();
  __resetConnection();
  __resetPhone();
});

it('with no runner settings Storybook still shows and answers the capture', async () => {
  const app = await appStarting('testing', {
    bundler: true,
    captures: [{ storyId: STORY, settings: {} }],
  });
  const storybook = aStorybook(() => app.sherloAnnotation);

  const screen = mount(app.default(storybook.view));
  const capture = await theCaptureRoad().waitForACapture(SAYING);
  expect(capture).toEqual({ storyId: STORY, settings: {} });

  storybook.channel.emit('setCurrentStory', { storyId: capture.storyId });
  await theStoryShowing(screen, 'Chats');
});

it('each capture starts from fresh app state', async () => {
  const app = await appStarting('testing', {
    bundler: true,
    captures: [
      { storyId: STORY, settings: {} },
      { storyId: STORY, settings: {} },
      { storyId: STORY, settings: {}, startFresh: true },
    ],
  });
  const storybook = aStorybook(() => app.sherloAnnotation);
  const screen = mount(app.default(storybook.view));
  const walk = async (shows: string) => {
    const { storyId } = await theCaptureRoad().waitForACapture(SAYING);
    storybook.channel.emit('setCurrentStory', { storyId });
    return theStoryShowing(screen, shows);
  };

  const firstTree = await walk('Chats');
  storybook.showsABanner('Refreshing...');
  await theStoryShowing(screen, 'Refreshing...');

  // A capture the line does not ask to start fresh keeps what the story drew.
  await walk('Refreshing...');

  expect(await walk('Chats')).toEqual(firstTree);
});

it('leaving Storybook mode gives the real modules back', async () => {
  const app = await appStarting('storybook');
  const storybook = aStorybook(() => app.sherloAnnotation);
  const mockable = app.standIn('pkg/left-behind', { label: 'real' });
  app.activate({ 'pkg/left-behind': { label: 'mocked' } });

  const screen = mount(app.default(storybook.view));
  await vi.waitFor(() => expect(storybook.getStorybookUI).toHaveBeenCalled());
  // Passive effects run after the commit: give them their turn before the screen is left.
  await new Promise((resolve) => setImmediate(resolve));
  expect(mockable.label).toBe('mocked');

  mounted.splice(mounted.indexOf(screen), 1);
  screen.unmount();

  await vi.waitFor(() => expect(mockable.label).toBe('real'));
  expect(callsOfTheCore('stopOpenStoryChannel')).toHaveLength(1);
});

it('Storybook is built once per boot, and not at all with no stories', async () => {
  const app = await appStarting('testing', { bundler: true });
  const storybook = aStorybook(() => app.sherloAnnotation);
  const Entry = app.default(storybook.view);

  const screen = mount(Entry);
  await vi.waitFor(() => expect(storybook.getStorybookUI).toHaveBeenCalled());
  screen.update(<Entry />);
  screen.update(<Entry />);
  await new Promise((resolve) => setImmediate(resolve));
  expect(storybook.getStorybookUI).toHaveBeenCalledTimes(1);

  const empty = await appStarting('testing', { bundler: true });
  const emptyStorybook = aStorybook(() => empty.sherloAnnotation);
  empty.recordWhatStartWasHanded({ storyEntries: [] }, () => ({ index: { entries: {} } }));

  const emptyScreen = mount(empty.default(emptyStorybook.view));
  await vi.waitFor(() => expect(emptyScreen.toJSON()).not.toBeNull());
  expect(emptyStorybook.getStorybookUI).not.toHaveBeenCalled();
});

it('a runner drives only without a bundler, and mocks are cleared even when capture throws', async () => {
  for (const bundler of [false, true]) {
    const app = await appStarting('testing', { bundler });
    const storybook = aStorybook(() => app.sherloAnnotation);
    const Entry = app.default(storybook.view);
    const mockable = app.standIn('pkg/walked', { label: 'real' });
    app.activate({ 'pkg/walked': { label: 'mocked' } });
    const seenByTheWalk: string[] = [];
    theCore().testStory = vi.fn(async (story: any) => {
      seenByTheWalk.push(mockable.label);
      expect(story).toEqual({
        insets: { top: 47, right: 0, bottom: 34, left: 0 },
        collectMetadata: expect.any(Function),
      });
    });

    mount(Entry);
    await vi.waitFor(() => expect(storybook.getStorybookUI).toHaveBeenCalled());
    await new Promise((resolve) => setImmediate(resolve));

    // A capture's boot (a bundler beside it) keeps the story's mocks on: nothing walks it here.
    expect(seenByTheWalk, `bundler ${bundler}`).toEqual(bundler ? [] : ['mocked']);
    // Only a runner's launch starts a test session: there is none to answer a capture's.
    expect(callsOfTheCore('startTestSession'), `bundler ${bundler}`).toHaveLength(bundler ? 0 : 1);
    expect(mockable.label, `bundler ${bundler}`).toBe(bundler ? 'mocked' : 'real');
    app.clearMocks();
  }

  const app = await appStarting('testing');
  const mockable = app.standIn('pkg/thrown', { label: 'real' });
  app.activate({ 'pkg/thrown': { label: 'mocked' } });
  app.getSealedCore()!.testStory = async () => {
    throw new Error('the walk failed');
  };

  await expect(
    app.walkTheStoryForTheRunner({
      insets: { top: 0, bottom: 0 } as never,
      collectMetadata: () => undefined,
    })
  ).rejects.toThrow('the walk failed');
  expect(mockable.label).toBe('real');
});

it('route changes during a capture are recorded in order', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });
  const app = await appStarting('testing');
  let routes = ['Home'];
  app.rememberStoryOfTheApp({
    memoizedProps: {
      value: {
        getRootState: () => ({
          index: routes.length - 1,
          routes: routes.map((name) => ({ name })),
        }),
      },
    },
  } as never);
  const startedAt = performance.now();
  app.getSealedCore()!.testStory = async () => {
    await vi.advanceTimersByTimeAsync(200);
    routes = ['Home', 'Chat'];
    await vi.advanceTimersByTimeAsync(300);
    routes = ['Home', 'Chat', 'Modal'];
    await vi.advanceTimersByTimeAsync(150);
  };

  await app.walkTheStoryForTheRunner({
    insets: { top: 0, bottom: 0 } as never,
    collectMetadata: () => undefined,
  });

  expect(
    app.routeChangesSoFar().map(({ route, atMs }) => [route, Math.round(atMs - startedAt)])
  ).toEqual([
    [['Home'], 0],
    [['Chat'], 300],
    [['Modal'], 600],
  ]);
});
