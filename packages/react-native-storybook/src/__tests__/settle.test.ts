/**
 * How a scene settles: the native stability loops on iOS and Android, which end as soon as the
 * screen is still, and the clock the settle is timed on (../settleClock.ts). The native loops
 * cannot run here, so their rules are read from their sources; the device checks run them.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import React from 'react';
import { act, create } from 'react-test-renderer';
import { afterAll, describe, expect, it, vi } from 'vitest';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Before settleClock loads: the clock it takes at load is this one, moved only by the test.
const appClock = vi.hoisted(() => {
  const clock = { ms: 1_000, realNow: globalThis.performance.now };
  Object.defineProperty(globalThis.performance, 'now', {
    configurable: true,
    writable: true,
    value: () => clock.ms,
  });
  return clock;
});

// What the native side was asked, in order: the hold of every animation, and the stillness check.
const nativeAsked = vi.hoisted(() => [] as string[]);

vi.mock('../SherloModule', () => ({
  default: {
    holdAnimationsStill: async () => {
      nativeAsked.push('hold animations still');
      return true;
    },
    // A scene's mocks switch on only in testing mode.
    getMode: () => 'testing',
    getConfigOrDefault: () => ({}),
  },
}));

vi.mock('../helpers/RunnerBridge', () => ({
  default: { log: vi.fn(), send: vi.fn() },
}));

// The two looks a never-settled screen is read by: the second differs in one bubble's text.
const looks = vi.hoisted(() => ({ reads: [] as unknown[][] }));
vi.mock('../visibleViews', async (importActual) => ({
  ...(await importActual<typeof import('../visibleViews')>()),
  lookAtViews: async () => looks.reads.shift() ?? [],
}));

import { monotonicNow } from '../settleClock';
import { sceneCallsForTheCore } from '../coreLoading/sceneCalls';
import { installClock, restoreClock } from '../mocking/clock';
import { playSteps } from '../playSteps';
import { stabilizeOnceReady, storyAboutToRender } from '../storyReady';
import { currentAppFiber, rememberStoryOfTheApp } from '../componentNames';
import { keepNeverSettledUnlooked, neverSettledOf } from '../neverSettled';
import { hostViewsMatching } from '../tapReach';
import createMockable from '../mocking/createMockable';
import { mock } from '../mocking/mockDeclaration';
import { clearMocks } from '../mocking/registry';
import { activateSceneMocks } from '../storyMocks';
import { NO_NETWORK_MOCKS } from '../mocking/networkDeclaration';
import { answerFor, setNetworkMocks, unansweredRequests } from '../mocking/networkRules';
import type { WalkedFiber } from '../sealedCore/seam';

// The app's tree under its root: one component per entry, each rendering the host view it names.
function appRenders(...drawn: { component: string; host: string }[]): WalkedFiber {
  const root: WalkedFiber = { type: 'RCTView', memoizedProps: {}, pendingProps: {} };
  let last: WalkedFiber | undefined;
  for (const { component, host } of drawn) {
    const owner: WalkedFiber = {
      type: Object.defineProperty(() => null, 'name', { value: component }),
      memoizedProps: {},
      pendingProps: {},
      return: root,
    };
    owner.child = { type: host, memoizedProps: {}, pendingProps: {}, return: owner };
    if (last) last.sibling = owner;
    else root.child = owner;
    last = owner;
  }
  return root;
}

// packages/react-native-storybook root: this file is at src/__tests__/.
const SDK_ROOT = path.resolve(__dirname, '..', '..');
const IOS_SOURCE = fs.readFileSync(path.join(SDK_ROOT, 'ios', 'StabilityHelper.m'), 'utf8');
const ANDROID_SOURCE = fs.readFileSync(
  path.join(SDK_ROOT, 'android/src/main/java/io/sherlo/storybookreactnative/StabilityHelper.java'),
  'utf8'
);

// The core counts pairs of screenshots in a row with no differing pixel; the run's config counts
// matching screenshots. The rule each platform turns one into the other with, read from its source.
function stillPairsRule(source: string): (matchingScreenshots: number) => number {
  const rule = source.match(
    /stillPairsForMatchingScreenshots\((?:double|int) matchingScreenshots\)\s*\{\s*return (?:MAX|Math\.max)\((?:\(int32_t\))?matchingScreenshots - (\d+), (\d+)\);/
  );
  if (!rule) throw new Error('no stillPairsForMatchingScreenshots rule in the source');
  const [, less, floor] = rule;
  return (matchingScreenshots) => Math.max(matchingScreenshots - Number(less), Number(floor));
}

afterAll(() => {
  Object.defineProperty(globalThis.performance, 'now', {
    configurable: true,
    writable: true,
    value: appClock.realNow,
  });
});

describe('a scene settles faster and honestly', () => {
  it('stops once 3 samples in a row match instead of taking 6', () => {
    for (const [platform, source] of [
      ['ios', IOS_SOURCE],
      ['android', ANDROID_SOURCE],
    ] as const) {
      const stillPairs = stillPairsRule(source)(3);
      // Three screenshots in a row that match are two still pairs: the loop ends at the third.
      expect(stillPairs, platform).toBe(2);
      expect(stillPairs + 1, platform).toBeLessThan(6);
    }
    // The core is handed the rule's pairs, and the old minimum stays as the run sent it.
    expect(IOS_SOURCE).toContain(
      'params.required_still_pairs = stillPairsForMatchingScreenshots(requiredMatches);'
    );
    expect(IOS_SOURCE).toContain('params.minimum_screenshots = (int32_t)minScreenshotsCount;');
    expect(ANDROID_SOURCE).toMatch(
      /StillnessDecision\.begin\(\s*stillPairsForMatchingScreenshots\(requiredMatches\),\s*minScreenshotsCount,/
    );
  });

  it('settle time reads on a monotonic clock the clock mock does not freeze', () => {
    installClock('2020-01-02T03:04:05.000Z');
    try {
      // A clock mocked after load, of the date or of performance, is not the clock the settle reads.
      Object.defineProperty(globalThis.performance, 'now', {
        configurable: true,
        writable: true,
        value: () => 0,
      });
      const startedAt = monotonicNow();
      appClock.ms += 250;
      expect(Date.now()).toBe(Date.parse('2020-01-02T03:04:05.000Z'));
      expect(monotonicNow() - startedAt).toBe(250);
      // A clock that steps back never makes a settle shorter.
      appClock.ms -= 1_000;
      expect(monotonicNow() - startedAt).toBe(250);
    } finally {
      restoreClock();
    }
    // The native loops time the settle on clocks that never step back either.
    expect(IOS_SOURCE).toContain('CACurrentMediaTime()');
    expect(ANDROID_SOURCE).not.toContain('System.currentTimeMillis()');
    expect(ANDROID_SOURCE).toContain('SystemClock.uptimeMillis()');
  });

  it("the boot reading counts from the scene's JavaScript start, never from the phone's own start", async () => {
    const clock = { ms: 356_130_293.7 };
    const priorNow = globalThis.performance.now;
    Object.defineProperty(globalThis.performance, 'now', {
      configurable: true,
      writable: true,
      value: () => clock.ms,
    });
    try {
      vi.resetModules();
      // Booting a scene loads the clock before the app's first module (sceneBoot imports it first).
      await import('../settleClock');
      clock.ms += 1_500;
      const { monotonicNow: freshMonotonicNow } = await import('../settleClock');
      expect(freshMonotonicNow()).toBe(1_500);
    } finally {
      Object.defineProperty(globalThis.performance, 'now', {
        configurable: true,
        writable: true,
        value: priorNow,
      });
    }
    expect(fs.readFileSync(path.join(SDK_ROOT, 'src', 'sceneBoot.ts'), 'utf8')).toMatch(
      /^import '\.\/settleClock';$/m
    );
  });

  it('a settle that times out fails the capture', () => {
    // Every verdict but still resolves the native promise false, on both platforms.
    expect(IOS_SOURCE).toContain('resolve(verdict == SHERLO_STILL_STABLE ? @YES : @NO);');
    expect(ANDROID_SOURCE).toMatch(
      /STILL_UNSTABLE\) \{\s*Log\.d\(TAG, "UI is not stable - timeout with no matches"\);\s*finish\(false\);/
    );
    expect(ANDROID_SOURCE).toMatch(/!= CompiledCore\.STILL_CONTINUE\) \{[^}]*finish\(false\);/);
    // A first screenshot that fails ends the settle false, never leaving the promise open.
    expect(ANDROID_SOURCE).not.toContain('throw firstCaptureFailed;');
    expect(ANDROID_SOURCE).toMatch(
      /catch \(RuntimeException firstCaptureFailed\) \{[^}]*onResult\(false\);/
    );
  });

  it('a capture asks the native side to hold every animation still before the picture', async () => {
    nativeAsked.length = 0;
    const native = {
      stabilize: vi.fn(async () => {
        nativeAsked.push('stabilize');
        return true;
      }),
    };
    await stabilizeOnceReady(native, playSteps).stabilize(3, 3, 500, 5_000, false, 0, true);
    expect(nativeAsked).toEqual(['hold animations still', 'stabilize']);

    // iOS holds each Core Animation loop in the app's windows on its own start, never wherever the
    // loop happened to be, and leaves an animation that ends alone, so a screen with no loop
    // settles as before. Only where a Sherlo run can follow: a release app keeps its animations.
    const hold = fs.readFileSync(path.join(SDK_ROOT, 'ios', 'SherloAnimationHold.m'), 'utf8');
    expect(hold).toMatch(
      /if \(!SherloLoopsForever\(animation\) \|\| animation\.speed == 0\) continue;/
    );
    expect(hold).toContain('held.speed = 0;');
    expect(hold).toContain('held.timeOffset = animation.timeOffset;');
    const iosModule = fs.readFileSync(path.join(SDK_ROOT, 'ios', 'SherloModuleCore.m'), 'utf8');
    // One gate decides it for the hold and for the answering of requests alike (SherloLine).
    const gateCall = /\[SherloLine runCanFollowInDefaultMode:/;
    expect(iosModule).toMatch(
      /- \(BOOL\)holdAnimationsStill \{\s*if \(!\[SherloLine runCanFollowInDefaultMode:/
    );
    const answers = fs.readFileSync(path.join(SDK_ROOT, 'ios', 'SherloRequestAnswers.m'), 'utf8');
    expect(answers).toMatch(gateCall);
    const line = fs.readFileSync(path.join(SDK_ROOT, 'ios', 'SherloLine.m'), 'utf8');
    expect(line).toMatch(
      /runCanFollowInDefaultMode:\(BOOL\)defaultMode \{\s*#if DEBUG\s*return YES;\s*#else\s*return !defaultMode \|\| \[self addressHandedAtLaunch\] != nil;/
    );
    // Android's animator scale of 0, set by the runner and by a local capture's clean device,
    // already ends every Lottie and native loop on one frame: its hold changes nothing.
    for (const arch of ['newarch', 'oldarch']) {
      const androidModule = fs.readFileSync(
        path.join(
          SDK_ROOT,
          `android/src/${arch}/java/io/sherlo/storybookreactnative/SherloModule.java`
        ),
        'utf8'
      );
      expect(androidModule, arch).toMatch(/public void holdAnimationsStill\(Promise promise\)/);
    }
  });

  it('a ready screen still changing at the limit answers never settled with the changing views', async () => {
    vi.useFakeTimers();
    try {
      storyAboutToRender('chat--typing');
      const bubble = { key: 'tag 7', component: 'Bubble', testID: 'msg-3', frame: undefined };
      looks.reads = [[{ ...bubble, text: 'typing.' }], [{ ...bubble, text: 'typing..' }]];
      const native = { stabilize: vi.fn(async () => false) };
      const settling = stabilizeOnceReady(native, playSteps).stabilize(
        3,
        3,
        500,
        5_000,
        false,
        0,
        true
      );
      await vi.runAllTimersAsync();
      expect(await settling).toBe(false);
      expect(sceneCallsForTheCore().neverSettledOf?.('chat--typing')).toEqual({
        route: [],
        changing: ['Bubble "msg-3"'],
        unfocused: [],
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('a scene that never settles reports the requests no mock answered beside the views that changed', async () => {
    vi.useFakeTimers();
    try {
      storyAboutToRender('feed--home');
      setNetworkMocks(NO_NETWORK_MOCKS, () => {});
      answerFor({ method: 'GET', url: 'https://cdn.example.com/intro.mp4' });
      const spinner = { key: 'tag 4', component: 'LoadingSpinner', text: '' };
      looks.reads = [
        [{ ...spinner, frame: { x: 0, y: 0, width: 20, height: 20 } }],
        [{ ...spinner, frame: { x: 0, y: 0, width: 24, height: 24 } }],
      ];
      const native = { stabilize: vi.fn(async () => false) };
      const settling = stabilizeOnceReady(native, playSteps).stabilize(
        3,
        3,
        500,
        5_000,
        false,
        0,
        true
      );
      await vi.runAllTimersAsync();
      expect(await settling).toBe(false);
      // The core puts the requests the host answers beside the never-settled answer, as it does
      // for a settled scene: both are there when it asks.
      expect(sceneCallsForTheCore().neverSettledOf?.('feed--home')?.changing).toEqual([
        'LoadingSpinner',
      ]);
      expect(unansweredRequests()).toEqual([
        expect.objectContaining({ method: 'GET', url: 'https://cdn.example.com/intro.mp4' }),
      ]);
    } finally {
      vi.useRealTimers();
      setNetworkMocks(NO_NETWORK_MOCKS, () => {});
    }
  });

  it('a scene whose moving view is a native video surface names that view and the module that draws it', async () => {
    vi.useFakeTimers();
    try {
      storyAboutToRender('welcome--intro');
      // A video's frames change where its view does not: both looks read the same tree.
      const still = { key: 'tag 9', component: 'VideoView', text: '', frame: undefined };
      looks.reads = [[still], [still]];
      rememberStoryOfTheApp(
        appRenders(
          // An Expo view's class ends in a number of its build, which the name drops.
          {
            component: 'IntroVideo',
            host: 'ViewManagerAdapter_ExpoVideo_VideoView_7906577109235659898',
          },
          { component: 'Teaser', host: 'RCTVideo' },
          { component: 'Loop', host: 'SomePlayerVideoView' },
          { component: 'Title', host: 'RCTText' }
        )
      );
      const native = { stabilize: vi.fn(async () => false) };
      const settling = stabilizeOnceReady(native, playSteps).stabilize(
        3,
        3,
        500,
        5_000,
        false,
        0,
        true
      );
      await vi.runAllTimersAsync();
      expect(await settling).toBe(false);
      const named = [
        'ViewManagerAdapter_ExpoVideo_VideoView from expo-video',
        'RCTVideo from react-native-video',
        'SomePlayerVideoView',
      ];
      expect(neverSettledOf('welcome--intro')?.changing).toEqual(named);
      // A settle cut off at the scene's limit names them too: they are read from the tree alone.
      keepNeverSettledUnlooked('welcome--intro');
      expect(neverSettledOf('welcome--intro')?.changing).toEqual(named);
    } finally {
      vi.useRealTimers();
      rememberStoryOfTheApp(undefined);
    }
  });

  it('a scene whose mocks fake the video module settles and is captured', async () => {
    const sceneFile = './src/welcome.scenes.tsx';
    // The bundler's scan saw the scene file mock expo-video, so the mock is on with no import awaited.
    (globalThis as { __sherloDeclaredImports?: unknown }).__sherloDeclaredImports = {
      storyFiles: { [sceneFile]: [{ specifier: 'expo-video', moduleKey: 'expo-video' }] },
      mockedModules: ['expo-video'],
    };
    let renderer: ReturnType<typeof create> | undefined;
    try {
      // expo-video's VideoView as the package ships it: a class with statics, drawing the native
      // video surface. The bundler hands the app this stand-in in its place.
      class VideoView extends React.Component {
        static isPictureInPictureSupported = () => false;
        render() {
          return React.createElement('ViewManagerAdapter_ExpoVideo_VideoView_7906577109235659898');
        }
      }
      const expoVideo = createMockable('expo-video', { __esModule: true, VideoView });
      const declare = mock as (...args: unknown[]) => ReturnType<typeof mock>;
      // The scene's given, as a scene file writes it: an arrow drawing a plain view stands in.
      const faked = { VideoView: () => React.createElement('RCTView', { testID: 'intro-video' }) };
      activateSceneMocks(
        'welcome--intro',
        [
          {
            mocks: [declare(() => Promise.resolve(expoVideo), faked, 'expo-video')],
            origin: 'scene file',
          },
        ],
        sceneFile
      );
      // The app's first render, with nothing awaited, draws through the stand-in.
      const IntroVideo = () => React.createElement(expoVideo.VideoView);
      act(() => {
        renderer = create(React.createElement(IntroVideo));
      });
      rememberStoryOfTheApp((renderer!.root as unknown as { _fiber: WalkedFiber })._fiber);
      const videoSurfaces = () =>
        hostViewsMatching(currentAppFiber()!, (fiber) => /video/i.test(String(fiber.type)));
      expect(videoSurfaces()).toEqual([]);
      // The native check: a playing video's frames differ in every pair, a still view's never do.
      const native = { stabilize: vi.fn(async () => videoSurfaces().length === 0) };
      expect(
        await stabilizeOnceReady(native, playSteps).stabilize(3, 3, 500, 5_000, false, 0, true)
      ).toBe(true);
      expect(neverSettledOf('welcome--intro')).toBeUndefined();
    } finally {
      if (renderer) act(() => renderer!.unmount());
      clearMocks();
      delete (globalThis as { __sherloDeclaredImports?: unknown }).__sherloDeclaredImports;
      rememberStoryOfTheApp(undefined);
    }
  });
});
