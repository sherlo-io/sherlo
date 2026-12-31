// The scene cases every platform is held to, played on the phone's own screen: each case's views
// are the fibers React would hold and the native tree over them, and a touch reaches the view at
// its point.
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { CASE_SCENE_ID, mismatchesOf, SCENE_CASES } from '../../../scenes/src/cases';
import type { CaseView, PlayedCase, SceneCase } from '../../../scenes/src/cases';
import { __resetPhone, __setPhone } from './__mocks__/react-native';

const WINDOW = { x: 0, y: 0, width: 390, height: 844 };
const INSETS = { top: 47, right: 0, bottom: 84, left: 0 };
const UNDER_BARS_Y = 790;
const OFF_SCREEN_Y = 900;
const COVER_TAG = 900;
/** From how long a hold a recognizer takes a touch as a long press. */
const LONG_PRESS_FROM_MS = 500;
/** Past every limit a case's scene can meet. */
const LONGEST_CASE_MS = 30_000;

type Placed = { view: CaseView; tag: number; sinceMs: number; frame: typeof WINDOW };

/** The case on the phone now, its clock the test's fake one. */
let shown: { sceneCase: SceneCase; startMs: number; placed: Placed[]; acts: string[] };

const nowMs = (): number => Date.now() - shown.startMs;

const drawnNow = (): Placed[] =>
  shown.placed.filter(({ view: { showsAfterMs = 0, leavesAfterMs = Infinity }, sinceMs }) => {
    const age = nowMs() - sinceMs;
    return age >= showsAfterMs && age < leavesAfterMs;
  });

/** Lays the views under those already there, or where a case wants them out of reach. */
function bring(views: CaseView[] = []): void {
  for (const view of views) {
    const place = shown.placed.length;
    const inReachY = 60 + place * 70;
    const y = view.offScreen ? OFF_SCREEN_Y : view.underBars ? UNDER_BARS_Y : inReachY;
    const frame = { x: 0, y, width: 390, height: 50 };
    shown.placed.push({ view, tag: 10 + place, sinceMs: nowMs(), frame });
  }
}

function act(verb: string, view: CaseView): void {
  shown.acts.push(`${verb} ${view.is}`);
  bring(view.brings);
}

const typedInto = ({ testID }: CaseView): boolean =>
  (shown.sceneCase.scene.play ?? []).some((step) => 'type' in step && step.type.testID === testID);

/** The fiber of a host view, above it `parent`; a text field takes its text as the app's does. */
function fiberOf({ view, tag }: Placed, parent: object): any {
  const field = typedInto(view);
  const props = {
    testID: view.testID,
    accessibilityLabel: view.label,
    ...(field ? { onChange: () => act('type', view) } : {}),
  };
  const plainType = view.text === undefined ? 'RCTView' : 'RCTText';
  const type = field ? 'RCTSinglelineTextInputView' : plainType;
  const publicInstance = { setNativeProps: () => {} };
  const stateNode = { canonical: { nativeTag: tag, publicInstance } };
  const child =
    view.text === undefined
      ? undefined
      : { type: null, pendingProps: view.text, memoizedProps: view.text };
  return { type, pendingProps: props, memoizedProps: props, stateNode, return: parent, child };
}

/** The app's root: the safe area's provider over the views now drawn. */
function appRoot(safeArea: unknown): any {
  const props = { value: INSETS };
  const root = { type: safeArea, pendingProps: props, memoizedProps: props };
  return Object.defineProperty(root, 'child', {
    get() {
      if (nowMs() < (shown.sceneCase.screen.readableAfterMs ?? 0)) {
        throw new Error('the app is still loading');
      }
      const fibers = drawnNow().map((placed) => fiberOf(placed, root));
      fibers.forEach((fiber, index) => (fiber.sibling = fibers[index + 1]));
      return fibers[0];
    },
  });
}

/** The view the finger lands on; undefined where another lies over it. */
function touchedAt(x: number, y: number): { hitTag: number; view?: CaseView } {
  const hit = drawnNow().find(
    ({ frame, view }) =>
      !view.invisible &&
      x >= frame.x &&
      x < frame.x + frame.width &&
      y >= frame.y &&
      y < frame.y + frame.height
  );
  if (!hit) return { hitTag: -1 };
  return hit.view.covered ? { hitTag: COVER_TAG } : { hitTag: hit.tag, view: hit.view };
}

const answerOf = (hitTag: number) => ({
  reachedReact: true,
  hitTag,
  hitClass: 'RCTView',
  missing: [],
});

function press(view: CaseView, holdMs: number): void {
  if (holdMs < LONG_PRESS_FROM_MS) act('tap', view);
  else if (holdMs >= (view.takesHoldMs ?? LONG_PRESS_FROM_MS)) act('longPress', view);
}

const nativeMethods = {
  getInspectorData: async () => {
    const children = drawnNow().map(({ view, tag, frame }) => ({
      id: tag,
      className: 'RCTViewComponentView',
      isVisible: !view.invisible,
      ...frame,
      children: [],
    }));
    const viewHierarchy = { id: 1, className: 'RCTView', isVisible: true, ...WINDOW, children };
    return JSON.stringify({ viewHierarchy, density: 1, fontScale: 1 });
  },
  getViewVisibility: async (testIDs: string) => {
    const stateOf = (testID: string): string => {
      const named = drawnNow().filter(({ view }) => view.testID === testID);
      if (named.length === 0) return 'absent';
      return named.some(({ view }) => !view.invisible) ? 'visible' : 'invisible';
    };
    const names = JSON.parse(testIDs) as string[];
    return JSON.stringify(Object.fromEntries(names.map((name) => [name, stateOf(name)])));
  },
  tap: async (x: number, y: number, holdMs: number) => {
    const { hitTag, view } = touchedAt(x, y);
    if (view) press(view, holdMs);
    return answerOf(hitTag);
  },
  swipe: async (fromX: number, fromY: number, toX: number, toY: number) => {
    const { hitTag, view } = touchedAt(fromX, fromY);
    const across = toX < fromX ? 'left' : 'right';
    const down = toY < fromY ? 'up' : 'down';
    if (view) act(`swipe ${toX === fromX ? down : across}`, view);
    return answerOf(hitTag);
  },
  getWindowViews: async () => {
    const { popUps } = shown.sceneCase.screen;
    const views = popUps?.map(({ text, label }) => ({ label: label ?? text, frame: WINDOW }));
    return JSON.stringify(views ? [{ name: 'UIAlertWindow', views }] : []);
  },
  tapInWindow: async (_x: number, _y: number, holdMs: number) => {
    const [popUp] = shown.sceneCase.screen.popUps ?? [];
    press(popUp, holdMs);
    return { ...answerOf(-1), reachedReact: false };
  },
};

vi.mock('../mocking', async (original) => ({
  ...(await original<typeof import('../mocking')>()),
  requestsInFlight: () =>
    (shown.sceneCase.screen.requests ?? [])
      .filter(({ endsAfterMs = Infinity }) => nowMs() < endsAfterMs)
      .map(({ name }) => ({ method: name.split(' ')[0], url: name.split(' ')[1] })),
}));

let playCase: (sceneCase: SceneCase) => Promise<PlayedCase>;

beforeAll(async () => {
  __setPhone({ constants: { mode: 'testing' }, methods: nativeMethods });
  vi.spyOn(console, 'log').mockImplementation(() => {});
  const { __setOpenURL } = await import('./__mocks__/react-native');
  const { SafeAreaInsetsContext } = await import('react-native-safe-area-context');
  const { playScene } = await import('../builtIn/scenes');
  const { rememberStoryOfTheApp } = await import('../componentNames');
  const { phoneScreen } = await import('../phoneScreen');
  const { default: SherloModule } = await import('../SherloModule');
  const { clearStoryError, recordStoryError } = await import('../storyErrors');

  vi.useFakeTimers();
  rememberStoryOfTheApp(appRoot(SafeAreaInsetsContext));
  __setOpenURL(async (address) => {
    shown.acts.push(`open ${address}`);
    bring(shown.sceneCase.screen.links?.[address]);
  });

  playCase = async (sceneCase) => {
    const { screen, scene, sceneMs } = sceneCase;
    const acts: string[] = [];
    shown = { sceneCase, startMs: Date.now(), placed: [], acts };
    bring(screen.views);
    clearStoryError(CASE_SCENE_ID);
    if (screen.fault) {
      const { afterMs, name, message } = screen.fault;
      const thrown = { name, message, stack: '', componentStack: '' };
      setTimeout(() => recordStoryError(CASE_SCENE_ID, thrown), afterMs);
    }
    const phone = phoneScreen({
      sceneId: CASE_SCENE_ID,
      readVisibility: SherloModule.getViewVisibility,
    });
    const played = playScene(phone, { id: CASE_SCENE_ID, ...scene }, { endBy: sceneMs }).then(
      (result) => ({ result, acts, tookMs: nowMs() })
    );
    await vi.advanceTimersByTimeAsync(LONGEST_CASE_MS);
    return played;
  };
});

afterAll(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  __resetPhone();
});

/** The phone keeps one record of what ended a scene, so a refused request is told as an error. */
const onThePhone = (sceneCase: SceneCase): SceneCase =>
  sceneCase.ending === 'unmocked-request' ? { ...sceneCase, ending: 'page-failed' } : sceneCase;

it.each(SCENE_CASES.map((each) => [each.name, each] as const))('%s', async (_name, each) => {
  expect(mismatchesOf(onThePhone(each), 'mobile', await playCase(each))).toEqual([]);
});
