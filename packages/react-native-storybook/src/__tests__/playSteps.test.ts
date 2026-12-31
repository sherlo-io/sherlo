// A scene reaches a screen with no address the way a member does: its steps tap a tab, then a row,
// type, swipe, or open the app's own link. The steps are played as the sealed core asks for them:
// the host's `playSteps`, and `stabilize` in a test run. The phone is the React Native fake, the
// app on screen is the fibers React would hold, and the scene is written into the generated list.
import { afterEach, expect, it, vi } from 'vitest';
import { version } from '../../package.json';
import { __resetConnection, __resetPhone, __setPhone } from './__mocks__/react-native';
import { writeSceneIntoBundle } from './writeSceneIntoBundle';

const SCENE_ID = 'chat--conversation';
const SCENE_FILE = './src/chat.scenes.tsx';
const WINDOW = { x: 0, y: 0, width: 390, height: 844 };
const SETTINGS = [3, 6, 500, 20_000, false, 0.02, true] as const;
const INSETS = { top: 47, right: 0, bottom: 84, left: 0 };
/** React Native's own new-architecture input component, whose commands set a field's text. */
const INPUT_COMPONENT =
  'react-native/Libraries/Components/TextInput/RCTSingelineTextInputNativeComponent';

const globals = globalThis as Record<string, any>;

afterEach(() => {
  __resetPhone();
  __resetConnection();
  vi.useRealTimers();
  vi.restoreAllMocks();
  for (const name of [
    '__sherloDeclaredImports',
    '__SHERLO_CORE__',
    '__DEV__',
    'nativeFabricUIManager',
  ]) {
    delete globals[name];
  }
});

/** One view of the app: what React holds (props) and what native code draws (frame, visible). */
type View = {
  tag: number;
  type?: string;
  props?: Record<string, any>;
  text?: string;
  frame?: { x: number; y: number; width: number; height: number };
  visible?: boolean;
  children?: View[];
  /** A component between this view and its parent, with these props (a gesture-handler button). */
  composite?: Record<string, any>;
  /** What the view's public instance can do besides being a tag (a text field's setNativeProps). */
  instance?: Record<string, any>;
};

type Frame = NonNullable<View['frame']>;
const frameAt = (y: number, height = 60, x = 195, width = 97): Frame => ({ x, y, width, height });

/** The fibers React would hold for `view`: host fibers, with a composite where the view has one. */
function fiberOf(view: View, parent: any): any {
  const props = view.props ?? {};
  const host: any = {
    type: view.type ?? 'RCTView',
    pendingProps: props,
    memoizedProps: props,
    stateNode: {
      canonical: { nativeTag: view.tag, publicInstance: { tag: view.tag, ...view.instance } },
    },
    return: parent,
  };
  let top = host;
  if (view.composite) {
    top = { type: () => null, pendingProps: view.composite, memoizedProps: view.composite };
    top.return = parent;
    top.child = host;
    host.return = top;
  }
  let previous: any;
  for (const child of view.children ?? []) {
    const fiber = fiberOf(child, host);
    if (previous) previous.sibling = fiber;
    else host.child = fiber;
    previous = fiber;
  }
  if (view.text !== undefined) {
    host.child = { type: null, pendingProps: view.text, memoizedProps: view.text, return: host };
  }
  return top;
}

function nativeNodeOf(view: View, parentFrame: Frame = WINDOW): object {
  const frame = view.frame ?? parentFrame;
  return {
    id: view.tag,
    className: 'RCTViewComponentView',
    isVisible: view.visible !== false,
    ...frame,
    children: (view.children ?? []).map((child) => nativeNodeOf(child, frame)),
  };
}

/** What the app shows now, on which route, under which context providers (outermost first). */
type Screen = {
  route: string[];
  views: View[];
  providers?: { context: unknown; value: object }[];
  /** A fiber tree of its own in place of the one built from `views`. */
  fibers?: (views: (parent: any) => any) => any;
};

/** The app: a navigation container's provider over the views of the screen now on. */
function appRoot(screen: Screen): any {
  const stateOf = (route: string[]): any => ({
    index: 0,
    routes: [{ name: route[0], state: route.length > 1 ? stateOf(route.slice(1)) : undefined }],
  });
  const value = { getRootState: () => stateOf(screen.route) };
  const root: any = { type: () => null, pendingProps: { value }, memoizedProps: { value } };
  // The views are built when asked, so they are always those of the screen now on.
  const viewsUnder = (parent: any) => fiberOf({ tag: 1, children: screen.views }, parent);
  Object.defineProperty(root, 'child', {
    get: () => {
      let parent = root;
      let top: any;
      for (const { context, value: given } of screen.providers ?? []) {
        const provider: any = {
          type: context,
          pendingProps: { value: given },
          memoizedProps: { value: given },
          return: parent,
        };
        if (parent === root) top = provider;
        else parent.child = provider;
        parent = provider;
      }
      const built = screen.fibers?.(viewsUnder) ?? viewsUnder(parent);
      if (!top) return built;
      parent.child = built;
      return top;
    },
  });
  return root;
}

/**
 * A freshly started app in testing mode with one scene about to be photographed, showing `screen`,
 * whose fields the test changes as the app would.
 */
async function theApp(
  scene: { play?: unknown[]; ready?: unknown },
  screen: Partial<Screen> = {},
  // The native methods this phone answers; a test may keep its own record beside them.
  methods: object = {},
  platform = 'ios'
) {
  vi.useFakeTimers();
  globals.__DEV__ = true;
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  log.mockClear();
  const shown: Screen = { route: ['Home'], views: [], ...screen };
  const stabilized = vi.fn(async (..._settings: unknown[]) => true);
  const tree = () => ({ tag: 1, frame: WINDOW, children: shown.views });
  __resetPhone();
  __setPhone({
    constants: { mode: 'testing', nativeVersion: version },
    methods: {
      getInspectorData: async () =>
        JSON.stringify({ viewHierarchy: nativeNodeOf(tree()), density: 1, fontScale: 1 }),
      getViewVisibility: async (ids: string) => {
        const drawn = new Set<string>();
        const collect = (view: View) => {
          if (view.visible === false) return;
          if (view.props?.testID) drawn.add(view.props.testID);
          view.children?.forEach(collect);
        };
        collect(tree());
        return JSON.stringify(
          Object.fromEntries(
            (JSON.parse(ids) as string[]).map((id) => [id, drawn.has(id) ? 'visible' : 'absent'])
          )
        );
      },
      stabilize: stabilized,
      ...methods,
    },
  });
  vi.resetModules();
  const phone = await import('./__mocks__/react-native');
  phone.Platform.OS = platform;
  // The same copy of the safe-area package the SDK now reads.
  const { SafeAreaInsetsContext } = await import('react-native-safe-area-context');
  await writeSceneIntoBundle(SCENE_ID, {
    filePath: SCENE_FILE,
    sceneName: 'Conversation',
    title: 'Chat',
    name: 'Conversation',
    loadFile: () => ({ default: { scenes: { Conversation: scene } } }),
  });
  await import('../index');
  (await import('../storyReady')).storyAboutToRender(SCENE_ID);
  (await import('../componentNames')).rememberStoryOfTheApp(appRoot(shown));
  const host = globals.__SHERLO_CORE__.installedWith;
  return {
    host,
    safeArea: SafeAreaInsetsContext as any,
    screen: shown,
    stabilized,
    openLinks: phone.__setOpenURL,
    stabilize: (): Promise<boolean> => host.native.stabilize(...SETTINGS),
    /** The lines Sherlo logged that hold `words`, without the package's prefix. */
    lines: (words: string): string[] =>
      log.mock.calls
        .map(([line]) => String(line))
        .filter((line) => line.includes(words))
        .map((line) => line.slice(line.indexOf('scene '))),
    logged: () => log.mock.calls.flat().join('\n'),
    /** Play the steps to their end, the stopped clock moved past every limit of the scene. */
    play: () => answered(host.playSteps(SCENE_ID) as Promise<any>),
    /** What the scene's record says it threw. */
    error: (): string | undefined => host.threwOf(SCENE_ID)?.message,
  };
}

async function answered<T>(call: Promise<T>, ms = 15_000): Promise<T> {
  await vi.advanceTimersByTimeAsync(ms);
  return call;
}

/** The line of the one step of a scene that could not be played. */
const couldNot = (step: string, reason: string) =>
  `Scene ${SCENE_ID} could not play step 1 of 1 (${step}): ${reason}`;

const coveredBy = (by: string, touch = 'tap') =>
  `the target is covered by ${by}, so the ${touch} never reached it. ` +
  'Wait for the cover to close, or close it with a tap step before this one';

/** What the native touch answers: React saw it on the view tagged `hitTag`. */
const hit = (hitTag: number, more: Record<string, unknown> = {}) => ({
  reachedReact: true,
  hitTag,
  hitClass: 'RCTView',
  missing: [] as string[],
  ...more,
});

/** A phone whose touch is recorded and answers as `answer` does. */
function touching(answer: () => unknown = () => hit(12)) {
  const touches: number[][] = [];
  return {
    touches,
    tap: async (x: number, y: number, holdMs: number) => {
      touches.push([x, y, holdMs]);
      return answer();
    },
  };
}

/** What Pressability does with a responder's grant and release: `onPress` after a grant. */
function pressable(onPress: (inTime: boolean) => void, delayPressInMs = 0): Record<string, any> {
  let grantedAt: number | undefined;
  return {
    onStartShouldSetResponder: () => true,
    onResponderGrant: (event: any) => {
      event.persist();
      if (event.currentTarget == null) throw new Error('no currentTarget to measure');
      grantedAt = Date.now();
    },
    onResponderRelease: () => {
      if (grantedAt === undefined) throw new Error('Pressability: release without a grant');
      const heldMs = Date.now() - grantedAt;
      grantedAt = undefined;
      onPress(heldMs >= delayPressInMs);
    },
  };
}

/** The one view `Connections`, 60 points high at `y`, counting its presses in `pressed`. */
const tab = (y: number, pressed: string[] = [], props: object = {}): View => ({
  tag: 12,
  props: { testID: 'Connections', ...pressable(() => pressed.push('Connections')), ...props },
  frame: frameAt(y),
});

it('a tap presses the target it names', async () => {
  const label = (tag: number, text: string, y: number): View => ({
    tag,
    type: 'RCTText',
    text,
    frame: { x: 80, y: y + 16, width: 200, height: 20 },
  });
  const row = (tag: number, name: string, y: number, visible?: boolean): View => ({
    tag,
    props: { testID: 'row' },
    frame: { x: 0, y, width: 390, height: 96 },
    visible,
    children: [label(tag + 100, name, y)],
  });
  const views: View[] = [
    row(20, 'Hidden', 100, false),
    row(21, 'Below the fold', 900),
    row(22, 'Cy', 300),
    row(23, 'Bo', 196),
    { tag: 24, props: { testID: 'tab', accessibilityLabel: 'Connections tab' } },
  ];
  // [the step's target, the point the touch lands on]
  const rows: [unknown, number[]][] = [
    ['row', [195, 244]],
    [{ testID: 'row', index: 1 }, [195, 348]],
    [{ text: 'Cy' }, [180, 326]],
    [{ label: 'Connections tab' }, [195, 422]],
  ];
  for (const platform of ['ios', 'android']) {
    for (const [target, point] of rows) {
      let hitTag = 0;
      const phone = touching(() => hit(hitTag));
      const app = await theApp({ play: [{ tap: target }] }, { views }, phone, platform);
      const byPoint: Record<string, number> = { '244': 23, '348': 22, '326': 122, '422': 24 };
      hitTag = byPoint[String(point[1])];
      expect((await app.play()).played, `${platform} ${JSON.stringify(target)}`).toHaveLength(1);
      expect(app.error()).toBeUndefined();
      // Held as a finger holds.
      expect(phone.touches, `${platform} ${JSON.stringify(target)}`).toEqual([[...point, 150]]);
    }
  }

  // With no native touch, the handlers a finger reaches: held past the row's press-in delay. A
  // step waits for its view, so a list still loading is tapped once its rows are there.
  const pressed: string[] = [];
  const app = await theApp(
    { play: [{ tap: 'Connections' }, { tap: 'connectionListItem' }] },
    { route: ['Discover'] }
  );
  app.screen.views = [
    {
      tag: 12,
      props: {
        testID: 'Connections',
        ...pressable(() => {
          pressed.push('Connections');
          app.screen.views = [];
        }),
      },
      frame: frameAt(600),
    },
  ];
  const played = app.host.playSteps(SCENE_ID);
  await vi.advanceTimersByTimeAsync(1_000);
  expect(pressed).toEqual(['Connections']);
  app.screen.views = [
    {
      tag: 100,
      props: {
        testID: 'connectionListItem',
        ...pressable((inTime) => pressed.push(`row ${inTime ? 'held' : 'released early'}`), 80),
      },
      frame: frameAt(100),
    },
  ];
  expect(await answered(played)).toEqual({
    played: [{ tap: 'Connections' }, { tap: 'connectionListItem' }],
  });
  expect(pressed).toEqual(['Connections', 'row held']);

  // A view no responder answers for (a gesture-handler button): the onPress above it.
  const onPress = vi.fn();
  const gesture = await theApp(
    { play: [{ tap: 'gh.button' }] },
    {
      views: [
        { tag: 5, props: { testID: 'gh.button' }, frame: frameAt(300), composite: { onPress } },
      ],
    }
  );
  await gesture.play();
  expect(onPress).toHaveBeenCalledTimes(1);
  const nothing = await theApp(
    { play: [{ tap: 'card' }] },
    { views: [{ tag: 2, props: { testID: 'card' } }] }
  );
  await nothing.play();
  expect(nothing.error()).toBe(
    couldNot(
      'tap testID "card"',
      'nothing at the view answers a tap (no responder and no onPress above it)'
    )
  );

  // A screen with a navigation container of its own: the same button on the tab behind is not it.
  const phone = touching(() => hit(31));
  const nested = await theApp({ play: [{ tap: 'send' }] }, {}, phone);
  const provider = (value: object, ...children: any[]) => {
    const fiber: any = {
      type: () => null,
      pendingProps: { value },
      memoizedProps: { value },
      child: children[0],
    };
    children.forEach((child, index) => {
      child.return = fiber;
      child.sibling = children[index + 1];
    });
    return fiber;
  };
  const send = (tag: number, y: number) =>
    fiberOf({ tag, props: { testID: 'send' }, frame: frameAt(y) }, null);
  const screenOf = (name: string, key: string, ...children: any[]) =>
    provider({ name, key }, ...children);
  const containerOf = (state: object, ...children: any[]) =>
    provider({ getRootState: () => state }, ...children);
  nested.screen.views = [
    { tag: 30, frame: frameAt(100) },
    { tag: 31, frame: frameAt(500) },
  ];
  nested.screen.fibers = () =>
    containerOf(
      { index: 0, routes: [{ name: 'index', key: 'index-1' }] },
      screenOf(
        'index',
        'index-1',
        containerOf(
          {
            type: 'tab',
            index: 1,
            routes: [
              { name: 'Home', key: 'Home-2' },
              { name: 'Chat', key: 'Chat-3' },
            ],
          },
          screenOf('Home', 'Home-2', send(30, 100)),
          screenOf('Chat', 'Chat-3', send(31, 500))
        )
      )
    );
  await nested.play();
  expect(nested.error()).toBeUndefined();
  expect(phone.touches).toEqual([[243.5, 530, 150]]);
});

it('a covered or unlocatable target ends the step naming what was hit', async () => {
  const pressed: string[] = [];
  const views: View[] = [
    {
      ...tab(600, pressed),
      children: [{ tag: 13, type: 'RCTText', text: 'Connections', frame: frameAt(620, 20) }],
    },
    { tag: 99, props: { testID: 'modal.backdrop' }, frame: frameAt(0, 300, 0, 390) },
    { tag: 98, frame: frameAt(0, 10) },
  ];
  const iosCannot =
    'Sherlo cannot tap on iOS 26.2 yet. Update Sherlo, or report it to Sherlo if the newest Sherlo still says this';
  // [the platform, what the touch answered, the step's reason]
  const rows: [string, object, string][] = [
    ['ios', hit(99), coveredBy('testID "modal.backdrop"')],
    ['ios', hit(98), coveredBy('RCTView')],
    [
      'ios',
      hit(-1, { reachedReact: false, hitClass: 'UITransitionView' }),
      coveredBy('UITransitionView'),
    ],
    [
      'ios',
      hit(-1, { reachedReact: false, hitClass: '', missing: ['UIEvent._setHIDEvent:'] }),
      iosCannot,
    ],
    ['android', hit(99), coveredBy('testID "modal.backdrop"')],
    [
      'android',
      hit(-1, { reachedReact: false, hitClass: 'android.widget.PopupWindow$PopupDecorView' }),
      coveredBy('android.widget.PopupWindow$PopupDecorView'),
    ],
  ];
  for (const [platform, answer, reason] of rows) {
    const app = await theApp(
      { play: [{ tap: 'Connections' }] },
      { views },
      touching(() => answer),
      platform
    );
    expect(await app.play()).toEqual({ played: [] });
    expect(app.error(), reason).toBe(couldNot('tap testID "Connections"', reason));
  }
  expect(pressed).toEqual([]);

  // A touch on a view inside the target is a tap of the target, and the line says what it hit.
  const inside = await theApp(
    { play: [{ tap: 'Connections' }] },
    { views },
    touching(() => hit(13))
  );
  await inside.play();
  expect(inside.error()).toBeUndefined();
  expect(pressed).toEqual([]);
  expect(inside.lines(' tap by ')).toEqual([
    `scene ${SCENE_ID} step 1 of 1 tap by native touch at 243.5,630 target 12 hitClass RCTView hitTag 13 reachedReact true`,
  ]);

  // A touch no React recognizer took, inside the target, is no cover: the press handler is called.
  const untaken = await theApp(
    { play: [{ tap: 'Connections' }] },
    { views: [tab(600, pressed)] },
    touching(() => hit(12, { reachedReact: false }))
  );
  await untaken.play();
  expect(untaken.error()).toBeUndefined();
  expect(pressed).toEqual(['Connections']);
  expect(untaken.lines(' tap by ')).toEqual([
    `scene ${SCENE_ID} step 1 of 1 tap by synthetic press at 243.5,630 target 12 hitClass RCTView hitTag 12 reachedReact false`,
  ]);

  // A swipe is stopped the same way, and needs a place on screen it can read.
  const swipe = { swipe: { testID: 'Connections', direction: 'left' } };
  const covered = await theApp({ play: [swipe] }, { views }, { swipe: async () => hit(99) });
  await covered.play();
  expect(covered.error()).toBe(
    couldNot('swipe left testID "Connections"', coveredBy('testID "modal.backdrop"', 'swipe'))
  );
  const unreadable = await theApp(
    { play: [swipe] },
    { views },
    {
      swipe: async () => hit(12),
      getInspectorData: async () => {
        throw new Error('no view tree');
      },
    }
  );
  await unreadable.play();
  expect(unreadable.error()).toBe(
    couldNot(
      'swipe left testID "Connections"',
      'the view has no readable position on screen, so it could not be swiped. Point the step at a view that is on screen.'
    )
  );
});

it('a tap on an alert or pop-up button reaches the window that holds it', async () => {
  const allow = { label: 'Allow', frame: { x: 100, y: 400, width: 190, height: 44 } };
  const alert = { name: '_UIAlertControllerShimPresenterWindow', views: [allow] };
  const app = {
    name: 'UIWindow',
    views: [{ label: 'Allow', frame: { x: 100, y: 100, width: 190, height: 44 } }],
  };
  // [the windows, topmost first; the place of the one touched]
  const rows: [object[], number][] = [
    // The app has an "Allow" of its own under the alert, which covers it.
    [[alert, app], 0],
    // A higher window of the alert's own class covers its point: the touch names its place.
    [[{ name: alert.name, views: [] }, alert, app], 1],
  ];
  for (const [windows, place] of rows) {
    const touches: unknown[][] = [];
    const popup = await theApp(
      { play: [{ tap: { label: 'Allow' } }] },
      {},
      {
        getWindowViews: async () => JSON.stringify(windows),
        tapInWindow: async (x: number, y: number, _holdMs: number, windowIndex: number) => {
          touches.push([x, y, windowIndex]);
          return hit(-1, { reachedReact: false, hitClass: 'UIAlertActionView' });
        },
      }
    );
    expect(await popup.play()).toEqual({ played: [{ tap: 'Allow' }] });
    expect(touches).toEqual([[195, 422, place]]);
  }

  const windows = {
    getWindowViews: async () => JSON.stringify([alert, { name: 'UIWindow', views: [] }]),
  };
  const absent = await theApp({ play: [{ tap: { label: 'Delete' } }] }, {}, windows);
  const failure = absent.stabilize().then(
    () => undefined,
    (error: Error) => error.message
  );
  expect(await answered(failure)).toBe(
    couldNot(
      'tap label "Delete"',
      'no visible view with label "Delete" after 5 s. no view labeled "Delete" is on screen. ' +
        'Windows looked in, topmost first: _UIAlertControllerShimPresenterWindow, UIWindow'
    )
  );
  // A testID or an index names a view of the app, never a pop-up's button.
  for (const target of [
    { label: 'Allow', index: 1 },
    { testID: 'allow', label: 'Allow' },
  ]) {
    const named = await theApp({ play: [{ tap: target }] }, {}, windows);
    expect(await named.play()).toMatchObject({ played: [], limitMs: 5_000 });
  }
});

it("a target under the phone's bars or off screen fails with that reason", async () => {
  const reason = couldNot(
    'tap testID "Connections"',
    "the view is there but under the phone's bars or off screen, so a tap cannot reach it; keep it inside the safe area"
  );
  /** Stands for the context of the safe-area package, the copy the SDK reads. */
  const SAFE_AREA = 'the safe area';
  /** Stands for its `Provider`, which React 18 renders. */
  const SAFE_AREA_PROVIDER = 'the safe area provider';
  const real = { context: SAFE_AREA, value: INSETS };
  const none = { top: 0, right: 0, bottom: 0, left: 0 };
  // [what is there, the view's top, the providers above it, whether the tap reaches it]
  const rows: [string, number, { context: unknown; value: object }[], boolean][] = [
    ['under the status bar', -10, [real], false],
    ['under the home indicator', 780, [real], false],
    ['off screen', 900, [], false],
    ['inside the safe area', 676, [real], true],
    ['with no provider', 780, [], true],
    ['under a React 18 provider', 780, [{ context: SAFE_AREA_PROVIDER, value: INSETS }], false],
    [
      'under a second copy of the package',
      780,
      [{ context: { Provider: {}, displayName: 'SafeAreaInsetsContext' }, value: INSETS }],
      false,
    ],
    [
      'under a context of the same shape that is not the safe area',
      780,
      [{ context: { Provider: {}, displayName: 'SpacingContext' }, value: INSETS }],
      true,
    ],
    [
      'under a nearer provider with no bars',
      780,
      [real, { context: SAFE_AREA, value: none }],
      true,
    ],
  ];
  for (const [there, y, providers, reached] of rows) {
    const pressed: string[] = [];
    const app = await theApp({ play: [{ tap: 'Connections' }] }, { views: [tab(y, pressed)] });
    const stand: Record<string, unknown> = {
      [SAFE_AREA]: app.safeArea,
      [SAFE_AREA_PROVIDER]: app.safeArea.Provider,
    };
    app.screen.providers = providers.map(({ context, value }) => ({
      context: stand[context as string] ?? context,
      value,
    }));
    await app.play();
    expect(app.error(), there).toBe(reached ? undefined : reason);
    expect(pressed, there).toEqual(reached ? ['Connections'] : []);
  }

  // The view may still move into reach: it is given the whole 5 seconds.
  const late = await theApp({ play: [{ tap: 'Connections' }] }, { views: [tab(900)] });
  const played = late.host.playSteps(SCENE_ID);
  await vi.advanceTimersByTimeAsync(4_800);
  expect(late.error()).toBeUndefined();
  await answered(played, 400);
  expect(late.error()).toBe(reason);
});

it('a long press holds the touch, or calls the nearest long-press handler', async () => {
  const phone = touching();
  const pressed: string[] = [];
  const touched = await theApp(
    { play: [{ longPress: 'Connections' }] },
    { views: [tab(600, pressed)] },
    phone
  );
  expect(await touched.play()).toEqual({ played: [{ longPress: 'Connections' }] });
  expect(phone.touches).toEqual([[243.5, 630, 800]]);
  expect(pressed).toEqual([]);

  const longPressed: string[] = [];
  const handled = await theApp(
    { play: [{ longPress: 'Row' }] },
    {
      views: [
        {
          tag: 12,
          props: { testID: 'Row', onLongPress: () => longPressed.push('Row') },
          frame: frameAt(600),
        },
      ],
    }
  );
  expect(await handled.play()).toEqual({ played: [{ longPress: 'Row' }] });
  expect(longPressed).toEqual(['Row']);
});

it('a swipe drags from the middle toward the edge in its direction', async () => {
  const row = (tag: number, frame: Frame): View => ({ tag, props: { testID: 'row' }, frame });
  const views = [
    row(50, { x: 0, y: 200, width: 390, height: 100 }),
    row(51, { x: 100, y: 400, width: 200, height: 40 }),
  ];
  const swipes: number[][] = [];
  const app = await theApp(
    {
      play: ['left', 'right', 'up', 'down'].flatMap((direction) => [
        { swipe: { testID: 'row', direction } },
        { swipe: { testID: 'row', direction, index: 1 } },
      ]),
    },
    { views },
    {
      swipe: async (...line: number[]) => {
        swipes.push(line);
        return hit(line[1] < 350 ? 50 : 51);
      },
    }
  );
  await app.play();
  expect(app.error()).toBeUndefined();
  // Nine tenths of the way to the view's own edge, never past it, at a finger's pace.
  expect(swipes).toEqual([
    [195, 250, 19.5, 250, 300],
    [200, 420, 110, 420, 300],
    [195, 250, 370.5, 250, 300],
    [200, 420, 290, 420, 300],
    [195, 250, 195, 205, 300],
    [200, 420, 200, 402, 300],
    [195, 250, 195, 295, 300],
    [200, 420, 200, 438, 300],
  ]);

  const play = [{ swipe: { testID: 'row', direction: 'left' } }];
  // [the phone, the step's reason]
  const rows: [Record<string, () => unknown>, string][] = [
    [{}, 'this app was built before swipes existed. Rebuild it with the newest Sherlo.'],
    [
      {
        swipe: async () => hit(-1, { reachedReact: false, missing: ['UITouch.setPhase:'] }),
      },
      'Sherlo cannot swipe on iOS 26.2 yet. Update Sherlo, or report it to Sherlo if the newest Sherlo still says this',
    ],
  ];
  for (const [methods, reason] of rows) {
    const without = await theApp({ play }, { views }, methods);
    await without.play();
    expect(without.error()).toBe(couldNot('swipe left testID "row"', reason));
  }
});

it('typed text reaches the field, and a failure never prints it', async () => {
  const changed: unknown[] = [];
  const set: unknown[] = [];
  const commands: unknown[][] = [];
  const field = (instance: Record<string, any>): View => ({
    tag: 30,
    type: 'RCTSinglelineTextInputView',
    props: {
      testID: 'chat.input',
      mostRecentEventCount: 4,
      onChange: (event: any) => changed.push(event.nativeEvent),
    },
    instance,
    frame: { x: 0, y: 700, width: 390, height: 44 },
  });
  const takesProps = { setNativeProps: (props: unknown) => set.push(props) };
  const play = [{ type: { testID: 'chat.input', text: 'secret words' } }];
  const typed = { text: 'secret words', eventCount: 4, target: 30 };

  const old = await theApp({ play }, { views: [field(takesProps)] });
  expect(await old.play()).toEqual({ played: [{ type: 'chat.input' }] });
  expect(set).toEqual([{ text: 'secret words' }]);
  expect(changed).toEqual([typed]);
  expect(old.logged()).not.toContain('secret words');

  // A new-architecture app whose React Native ships no such command: the field takes the props.
  globals.nativeFabricUIManager = {};
  set.length = 0;
  const bare = await theApp({ play }, { views: [field(takesProps)] });
  await bare.play();
  expect(bare.error()).toBeUndefined();
  expect(set).toEqual([{ text: 'secret words' }]);

  // The new architecture: the text input's own command, read with Node's require.
  const path = require.resolve(INPUT_COMPONENT);
  require.cache[path] = {
    id: path,
    filename: path,
    loaded: true,
    exports: {
      Commands: { setTextAndSelection: (...call: unknown[]) => commands.push(call) },
    },
  } as unknown as NodeJS.Module;
  try {
    globals.nativeFabricUIManager = {};
    set.length = 0;
    changed.length = 0;
    const fabric = await theApp({ play }, { views: [field(takesProps)] });
    await fabric.play();
    expect(commands.map((call) => call.slice(1))).toEqual([[4, 'secret words', -1, -1]]);
    expect(commands[0][0]).toMatchObject({ tag: 30 });
    expect(set).toEqual([]);
    expect(changed).toEqual([typed]);
  } finally {
    delete require.cache[path];
  }

  // [what the step is aimed at, the step's reason]
  const rows: [View, string][] = [
    [
      field({}),
      'this text field takes no native text, so nothing could be typed. Update React Native or point the step at another field.',
    ],
    [
      { tag: 31, props: { testID: 'chat.input' }, frame: frameAt(600) },
      "not a text field, so nothing could be typed. Point the step at the text field's testID.",
    ],
  ];
  for (const [view, reason] of rows) {
    const failed = await theApp({ play }, { views: [view] });
    await failed.play();
    expect(failed.error()).toBe(couldNot('type testID "chat.input"', reason));
    expect(failed.logged()).not.toContain('secret words');
  }
});

it('a missing target fails after 5 seconds with the step, the route and the ids on screen', async () => {
  const pressed: string[] = [];
  const app = await theApp(
    { play: [{ tap: 'Connections' }, { tap: 'connectionListItem' }] },
    { route: ['Chats', 'List'], views: [tab(600, pressed)] }
  );
  let outcome: unknown;
  void app.host.playSteps(SCENE_ID).then((answer: unknown) => (outcome = answer));
  // The first tap ends within a second; the second one looks for 5 seconds.
  await vi.advanceTimersByTimeAsync(4_900);
  expect(pressed).toEqual(['Connections']);
  expect(outcome).toBeUndefined();
  await vi.advanceTimersByTimeAsync(1_000);
  expect(outcome).toEqual({
    played: [{ tap: 'Connections' }],
    missing: { tap: 'connectionListItem' },
    limitMs: 5_000,
  });
  expect(app.lines('found no view')).toEqual([
    `scene ${SCENE_ID} step 2 of 2 (tap testID "connectionListItem") found no view, on Chats > List`,
  ]);

  // The other steps that name a view, each as the record names it.
  for (const [step, missing] of [
    [{ tap: { text: 'Row' } }, { tap: 'text "Row"' }],
    [{ longPress: 'gone' }, { longPress: 'gone' }],
    [{ type: { testID: 'gone', text: 'hi' } }, { type: 'gone' }],
    [{ swipe: { testID: 'gone', direction: 'up' } }, { swipe: 'gone', direction: 'up' }],
  ]) {
    const other = await theApp({ play: [step] });
    expect(await other.play()).toEqual({ played: [], missing, limitMs: 5_000 });
  }

  // A first step that finds nothing, and a ready view that never shows either: the app never got
  // there, and the record lists what was on screen instead, each id once, the first 50.
  const row = (tag: number, id: string, y = 100): View => ({
    tag,
    props: { testID: id },
    frame: { x: 0, y, width: 390, height: 20 },
  });
  const ids = Array.from({ length: 52 }, (_, index) => `row-${index}`);
  const never = await theApp(
    { play: [{ tap: 'Connections' }], ready: { testID: 'chat.input', timeoutMs: 1_000 } },
    {
      route: ['SignIn'],
      views: [
        ...ids.slice(0, 10).map((id, index) => row(10 + index, id)),
        row(80, 'row-0'),
        row(81, 'below-the-fold', 900),
        ...ids.slice(10).map((id, index) => row(100 + index, id)),
      ],
    }
  );
  expect(await never.play()).toEqual({ played: [] });
  expect(await answered(never.host.awaitReady(SCENE_ID))).toEqual({
    outcome: 'timed-out',
    ready: 'chat.input',
    stayedOn: ['SignIn'],
    seen: { testIDs: ids.slice(0, 50), more: 2 },
  });
});

it('a step that plays but may prove nothing is told in the log', async () => {
  const pressed: string[] = [];
  const views = [tab(600, pressed), { ...tab(300), tag: 13 }];
  const app = await theApp({ play: [{ tap: 'Connections' }], ready: 'Connections' }, { views });
  await app.play();
  expect(app.error()).toBeUndefined();
  expect(app.logged()).toContain(
    `Scene ${SCENE_ID} was already ready before step 1 of 1 (tap testID "Connections"), ` +
      'so its picture does not prove that step worked.'
  );
  expect(app.logged()).toContain(
    '2 views match testID "Connections" and the topmost was taken. Add an index to say which.'
  );
});

it('a scene that froze the clock still stops looking for a view after 5 seconds', async () => {
  const app = await theApp({ play: [{ tap: 'gone' }] });
  const frozen = vi.spyOn(Date, 'now').mockReturnValue(0);
  try {
    let outcome: unknown;
    void app.host.playSteps(SCENE_ID).then((answer: unknown) => (outcome = answer));
    await vi.advanceTimersByTimeAsync(6_000);
    expect(outcome).toEqual({ played: [], missing: { tap: 'gone' }, limitMs: 5_000 });
  } finally {
    frozen.mockRestore();
  }
});

it('an open step needs a ready after it, and a refused or dead link fails', async () => {
  const opened: string[] = [];
  const open = async (play: unknown[], ready?: unknown) => {
    const app = await theApp({ play, ready });
    app.openLinks(async (url) => {
      opened.push(url);
      if (url === 'slow://chat') return new Promise(() => {});
      if (!url.startsWith('myapp://')) throw new Error(`Unable to open URL: ${url}`);
      // The app's navigation routes one of its links, and nothing else.
      if (url === 'myapp://chat') {
        app.screen.views = [{ tag: 4, props: { testID: 'chat.input' } }];
      }
    });
    return app;
  };
  const ready = { testID: 'chat.input', requestsIdle: false, timeoutMs: 1_000 };

  const unguarded = await open([{ open: 'myapp://chat' }]);
  await unguarded.play();
  expect(unguarded.error()).toBe(
    couldNot('open myapp://chat', "needs a ready after it (a ready step, or the scene's ready)")
  );
  expect(opened).toEqual([]);

  // [the link, the step's reason]
  const rows = [
    ['nobody://chat', 'no app takes nobody://chat: Unable to open URL: nobody://chat'],
    ['chat', '"chat" is not a link (expected scheme://path)'],
    ['slow://chat', 'no app takes slow://chat: the system did not take the link after 10 s'],
  ];
  for (const [link, reason] of rows) {
    const refused = await open([{ open: link }], ready);
    await refused.play();
    expect(refused.error()).toBe(couldNot(`open ${link}`, reason));
  }

  // A link the app takes and routes nowhere: only the ready view after it can tell.
  const dead = await open([{ open: 'myapp://no-such-screen' }, { ready }]);
  await dead.play();
  expect(dead.error()).toBe(
    `Scene ${SCENE_ID} could not play step 2 of 2 (ready): Story ${SCENE_ID} was not ready ` +
      'after 1 s: no view on screen has testID "chat.input".'
  );

  const taken = await open([{ open: 'myapp://chat' }], ready);
  expect(await taken.play()).toEqual({ played: [{ open: 'myapp://chat' }] });
  expect(taken.error()).toBeUndefined();
});

it('an error the app threw while the steps played stays as the app threw it', async () => {
  const thrown = {
    name: 'TypeError',
    message: 'boom',
    stack: 'TypeError: boom\n    at Row (Chat.tsx:4:2)',
    componentStack: '\n    at Row',
  };
  const taken = await theApp({ play: [{ tap: 'Connections' }, { tap: 'Row' }] });
  const { readStoryError, recordStoryError } = await import('../storyErrors');
  taken.screen.views = [
    tab(
      600,
      [],
      pressable(() => recordStoryError(SCENE_ID, thrown))
    ),
  ];
  await taken.play();
  expect(readStoryError(SCENE_ID)).toEqual(thrown);
});

it('a target is recorded by the name it is found by', async () => {
  const views = [tab(600, [], { accessibilityLabel: 'All' })];
  const taken = await theApp({ play: [{ tap: { text: 'Everyone', label: 'All' } }] }, { views });
  expect(await taken.play()).toEqual({ played: [{ tap: 'All' }] });
});

it('steps play once per capture, after the mocks, and a failed step beats the ready timeout', async () => {
  const pressed: string[] = [];
  const views = [tab(600, pressed)];
  const play = [{ tap: 'Connections' }];

  // A mock declared by an import that resolves only later: nothing is tapped or photographed yet.
  const installing = await theApp({ play }, { views });
  const { createLazyMockable, mock } = await import('../mocking');
  const late = createLazyMockable('pkg/late-install', () => ({ label: 'real' }));
  let finishImport: (module: unknown) => void = () => {};
  const lateImport = new Promise((resolve) => (finishImport = resolve));
  const declare = mock as (...args: unknown[]) => ReturnType<typeof mock>;
  (await import('../storyMocks')).activateSceneMocks(
    SCENE_ID,
    [{ mocks: [declare(() => lateImport, { label: 'fake' }, 'pkg/late-install')] }],
    SCENE_FILE
  );
  const steps = installing.host.playSteps(SCENE_ID);
  const settled = installing.stabilize();
  await vi.advanceTimersByTimeAsync(5_000);
  expect(pressed).toEqual([]);
  expect(installing.stabilized).not.toHaveBeenCalled();
  finishImport(late);
  // The capture's core played the steps: the stillness check does not play them again.
  expect(await answered(steps)).toEqual({ played: [{ tap: 'Connections' }] });
  expect(await settled).toBe(true);
  expect(pressed).toEqual(['Connections']);

  // A test run's core only asks for stillness: the steps are played first, and only once.
  pressed.length = 0;
  const run = await theApp({ play }, { views });
  expect(await answered(run.stabilize())).toBe(true);
  expect(await answered(run.stabilize())).toBe(true);
  expect(pressed).toEqual(['Connections']);

  const missed = await theApp({ play, ready: { testID: 'chat.input' } });
  const failure = missed.stabilize().then(
    () => undefined,
    (error: Error) => error.message
  );
  expect(await answered(failure, 40_000)).toBe(
    couldNot('tap testID "Connections"', 'no visible view with testID "Connections" after 5 s')
  );
  expect(missed.stabilized).not.toHaveBeenCalled();
});
