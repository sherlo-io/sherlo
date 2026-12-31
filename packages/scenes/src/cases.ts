// Small screens and how a scene on each must end: the one list every platform's screen is held to.
//
// A platform draws a case's screen its own way, plays the case's scene with playScene and notes
// each act that reached a view. `mismatchesOf` then says what came out otherwise. A case may end
// differently on one platform only where it names the difference that allows it.
import type { DifferenceName, Platform } from './platformDifferences.js';
import type { PlayResult } from './player.js';
import type { ScreenFault } from './screen.js';
import type { PlayStep, Ready, SceneEnding } from './types.js';

/** A view of a case's screen, the views written from the top down. */
export interface CaseView {
  /** What an act on it is noted by, as in `tap first row`. */
  is: string;
  testID?: string;
  text?: string;
  label?: string;
  /** Shows this long after its screen, or after the act that brought it. */
  showsAfterMs?: number;
  leavesAfterMs?: number;
  /** In the tree and not drawn. */
  invisible?: boolean;
  offScreen?: boolean;
  /** Another view lies over it and takes the touch. */
  covered?: boolean;
  /** Under the bars a phone's system draws over the app; nothing special on a page. */
  underBars?: boolean;
  /** How long a long press must hold for the view to take it. */
  takesHoldMs?: number;
  /** The views an act on it brings. */
  brings?: CaseView[];
}

export interface CaseScreen {
  views: CaseView[];
  /** No look at the screen works before this, as at a page still loading. */
  readableAfterMs?: number;
  requests?: { name: string; endsAfterMs?: number }[];
  fault?: ScreenFault & { afterMs: number };
  /** The views each address brings. */
  links?: Record<string, CaseView[]>;
  /** The buttons of a system pop-up over the app, where the platform has any. */
  popUps?: CaseView[];
}

export interface SceneCaseEnd {
  ending: SceneEnding;
  /** The acts that reached a view, in order. */
  acts?: string[];
  warnings?: string[];
  /** Left out where the platform words the reason itself. */
  line?: string;
  /** How long the scene took, from the moment its screen showed. */
  tookAtLeastMs?: number;
  tookUnderMs?: number;
}

export interface SceneCase extends SceneCaseEnd {
  name: string;
  screen: CaseScreen;
  scene: { play?: PlayStep[]; ready?: Ready };
  /** How long the whole scene may take, from its first step. */
  sceneMs?: number;
  /** The platform this case ends otherwise on, and the difference that says why. */
  differs?: SceneCaseEnd & { on: Platform; because: DifferenceName };
}

/** The id every case's scene is played under. */
export const CASE_SCENE_ID = 'case--scene';

export interface PlayedCase {
  result: PlayResult;
  acts: string[];
  /** From the moment the screen showed to the end of playScene. */
  tookMs: number;
}

/** What a case did other than it must on `platform`, one line each; none when it ended right. */
export function mismatchesOf(
  sceneCase: SceneCase,
  platform: Platform,
  { result, acts, tookMs }: PlayedCase
): string[] {
  const must: SceneCaseEnd = sceneCase.differs?.on === platform ? sceneCase.differs : sceneCase;
  const pairs: [what: string, wanted: unknown, got: unknown][] = [
    ['ending', must.ending, result.ending],
    ['acts', must.acts ?? [], acts],
    ['warnings', must.warnings ?? [], result.warnings],
  ];
  if (must.line !== undefined || must.ending === 'drawn') {
    pairs.push(['line', must.line, result.line]);
  }
  const wrong = pairs
    .map(([what, wanted, got]) => [what, JSON.stringify(wanted), JSON.stringify(got)])
    .filter(([, wanted, got]) => wanted !== got)
    .map(([what, wanted, got]) => `${what} is ${got}, not ${wanted}`);
  const { tookAtLeastMs = 0, tookUnderMs = Infinity } = must;
  if (tookMs < tookAtLeastMs) wrong.push(`took ${tookMs} ms, not at least ${tookAtLeastMs} ms`);
  if (tookMs >= tookUnderMs) wrong.push(`took ${tookMs} ms, not under ${tookUnderMs} ms`);
  return wrong.map((what) => `${sceneCase.name} (${platform}): ${what}`);
}

const row: CaseView = { is: 'row', testID: 'Row' };
const home: CaseView = { is: 'home', testID: 'Home' };
const chat: CaseView = { is: 'chat', testID: 'Chat' };
const field: CaseView = { is: 'field', testID: 'Field' };

const couldNotPlay = (step: string, reason: string) =>
  `Scene ${CASE_SCENE_ID} could not play ${step}: ${reason}`;
const wasNotReady = (after: string, reason: string) =>
  `Scene ${CASE_SCENE_ID} was not ready after ${after}: ${reason}.`;
const NO_ROW = 'no visible view with testID "Row" after 5 s';

/** Waits for the view alone, so a case takes no longer than it must. */
const shows = (testID: string, timeoutMs = 1_000): Ready => ({
  testID,
  timeoutMs,
  requestsIdle: false,
});

export const SCENE_CASES: readonly SceneCase[] = [
  {
    name: 'a scene with no steps is drawn once its ready shows',
    screen: { views: [{ ...home, showsAfterMs: 500 }] },
    scene: { ready: shows('Home') },
    ending: 'drawn',
    tookAtLeastMs: 500,
  },
  {
    name: 'a tap finds its view by testID, text and label',
    screen: {
      views: [row, { is: 'text', text: 'Next' }, { is: 'label', label: 'Close' }],
    },
    scene: { play: [{ tap: 'Row' }, { tap: { text: 'Next' } }, { tap: { label: 'Close' } }] },
    ending: 'drawn',
    acts: ['tap row', 'tap text', 'tap label'],
  },
  {
    name: 'a text and a label match whatever their quotes and spaces, and only as a whole',
    screen: {
      views: [
        { is: 'longer text', text: 'Don’t stop now' },
        { is: 'text', text: ' Don’t\u00a0 stop ' },
        { is: 'longer label', label: 'Say “hi” now' },
        { is: 'label', label: 'Say  “hi”' },
      ],
    },
    scene: { play: [{ tap: { text: "Don't stop" } }, { tap: { label: 'Say "hi"' } }] },
    ending: 'drawn',
    acts: ['tap text', 'tap label'],
  },
  {
    name: 'a ready matches texts and labels as a tap does',
    screen: {
      views: [
        { is: 'text', text: ' Don’t\u00a0 stop ' },
        { is: 'label', label: 'Say  “hi”' },
      ],
    },
    scene: {
      ready: { text: "Don't stop", label: 'Say "hi"', requestsIdle: false, timeoutMs: 1_000 },
    },
    ending: 'drawn',
  },
  {
    name: 'a target with a label and a text goes by its label',
    screen: {
      views: [
        { is: 'by text', text: 'Send' },
        { is: 'by label', label: 'Submit' },
      ],
    },
    scene: { play: [{ tap: { label: 'Submit', text: 'Send' } }] },
    ending: 'drawn',
    acts: ['tap by label'],
  },
  {
    name: 'a missed target with a label and a text is named by its label',
    screen: { views: [{ is: 'by text', text: 'Send' }] },
    scene: { play: [{ tap: { label: 'Submit', text: 'Send' } }] },
    ending: 'play-failed',
    line: couldNotPlay(
      'step 1 of 1 (tap label "Submit")',
      'no visible view with label "Submit" after 5 s'
    ),
  },
  {
    name: 'every act reaches its view',
    screen: { views: [row, field] },
    scene: {
      play: [
        { longPress: 'Row' },
        { swipe: { testID: 'Row', direction: 'left' } },
        { type: { testID: 'Field', text: 'hello' } },
      ],
    },
    ending: 'drawn',
    acts: ['longPress row', 'swipe left row', 'type field'],
  },
  {
    name: 'a step waits for a view that comes late',
    screen: { views: [{ ...row, showsAfterMs: 1_000 }] },
    scene: { play: [{ tap: 'Row' }] },
    ending: 'drawn',
    acts: ['tap row'],
    tookAtLeastMs: 1_000,
  },
  {
    name: 'of several matches the topmost is taken, with a warning',
    screen: {
      views: [
        { ...row, is: 'first row' },
        { ...row, is: 'second row' },
      ],
    },
    scene: { play: [{ tap: 'Row' }] },
    ending: 'drawn',
    acts: ['tap first row'],
    warnings: [
      `Scene ${CASE_SCENE_ID} step 1 of 1 (tap testID "Row"): 2 views match testID "Row" and the topmost was taken. Add an index to say which.`,
    ],
  },
  {
    name: 'an index says which match, with no warning',
    screen: {
      views: [
        { ...row, is: 'first row' },
        { ...row, is: 'second row' },
      ],
    },
    scene: { play: [{ tap: { testID: 'Row', index: 1 } }, { tap: { testID: 'Row', index: 0 } }] },
    ending: 'drawn',
    acts: ['tap second row', 'tap first row'],
  },
  {
    name: 'an index past the matches says how many there are',
    screen: { views: [row] },
    scene: { play: [{ tap: { testID: 'Row', index: 2 } }] },
    ending: 'play-failed',
    line: couldNotPlay('step 1 of 1 (tap testID "Row" #2)', `${NO_ROW} (wanted #2, 1 visible)`),
  },
  {
    name: 'a view in the tree and not drawn is no match',
    screen: { views: [{ ...row, invisible: true }] },
    scene: { play: [{ tap: 'Row' }] },
    ending: 'play-failed',
    line: couldNotPlay('step 1 of 1 (tap testID "Row")', NO_ROW),
  },
  {
    name: 'a covered view fails its step',
    screen: { views: [{ ...row, covered: true }] },
    scene: { play: [{ tap: 'Row' }] },
    ending: 'play-failed',
  },
  {
    name: 'a first step that finds nothing, on a screen that is not the scene’s, is never ready',
    screen: { views: [chat] },
    scene: { play: [{ tap: 'Row' }], ready: shows('Home') },
    ending: 'never-ready',
    line: [
      wasNotReady('1 s', 'no view on screen has testID "Home"'),
      couldNotPlay('step 1 of 1 (tap testID "Row")', NO_ROW),
    ].join(' '),
  },
  {
    name: 'a first step that finds nothing, on the scene’s own screen, is the step’s miss',
    screen: { views: [home] },
    scene: { play: [{ tap: 'Row' }], ready: shows('Home') },
    ending: 'play-failed',
    line: couldNotPlay('step 1 of 1 (tap testID "Row")', NO_ROW),
  },
  {
    name: 'a first step that finds nothing is the step’s miss while the scene’s own view shows',
    screen: { views: [home], requests: [{ name: 'GET https://app.test/me' }] },
    scene: { play: [{ tap: 'Row' }], ready: { testID: 'Home', timeoutMs: 1_000 } },
    ending: 'play-failed',
    line: couldNotPlay('step 1 of 1 (tap testID "Row")', NO_ROW),
  },
  {
    name: 'a later step that finds nothing is its own miss',
    screen: { views: [field] },
    scene: { play: [{ tap: 'Field' }, { tap: 'Row' }], ready: shows('Home') },
    ending: 'play-failed',
    acts: ['tap field'],
    line: couldNotPlay('step 2 of 2 (tap testID "Row")', NO_ROW),
  },
  {
    name: 'a ready step holds the steps after it',
    screen: {
      views: [{ ...row, brings: [{ is: 'menu', testID: 'Menu', showsAfterMs: 800 }, field] }],
    },
    scene: { play: [{ tap: 'Row' }, { ready: shows('Menu') }, { tap: 'Menu' }] },
    ending: 'drawn',
    acts: ['tap row', 'tap menu'],
  },
  {
    name: 'a ready step that never holds is the step’s miss',
    screen: { views: [row] },
    scene: { play: [{ ready: shows('Menu') }, { tap: 'Row' }] },
    ending: 'play-failed',
    line: couldNotPlay(
      'step 1 of 2 (ready)',
      wasNotReady('1 s', 'no view on screen has testID "Menu"')
    ),
  },
  {
    name: 'a scene ready ahead of its steps is drawn, with a warning',
    screen: { views: [home, row, field] },
    scene: { play: [{ tap: 'Row' }, { tap: 'Field' }], ready: shows('Home') },
    ending: 'drawn',
    acts: ['tap row', 'tap field'],
    warnings: [
      `Scene ${CASE_SCENE_ID} was already ready before step 1 of 2 (tap testID "Row"), so its picture does not prove that step worked.`,
    ],
  },
  {
    name: 'a view that must be gone holds the picture until it leaves',
    screen: { views: [home, { is: 'loader', testID: 'Loader', leavesAfterMs: 500 }] },
    scene: { ready: { testID: 'Home', gone: 'Loader', requestsIdle: false, timeoutMs: 1_000 } },
    ending: 'drawn',
    tookAtLeastMs: 500,
  },
  {
    name: 'every reason a ready did not hold is said',
    screen: {
      views: [
        { ...home, invisible: true },
        { is: 'loader', testID: 'Loader' },
      ],
    },
    scene: {
      ready: {
        testID: 'Home',
        text: 'Hello',
        label: 'Close',
        gone: 'Loader',
        requestsIdle: false,
        timeoutMs: 1_000,
      },
    },
    ending: 'never-ready',
    line: wasNotReady(
      '1 s',
      'view "Home" is on screen but not drawn; no view on screen shows the text "Hello"; no view on screen has the accessibility label "Close"; view "Loader" is still showing'
    ),
  },
  {
    name: 'a request on its way holds the picture until it ends',
    screen: { views: [home], requests: [{ name: 'GET https://app.test/me', endsAfterMs: 800 }] },
    scene: { ready: 'Home' },
    ending: 'drawn',
    // The quiet of 500 ms is counted from the last look that saw the request, at 700 ms or later.
    tookAtLeastMs: 1_200,
  },
  {
    name: 'a request that never ends is named, without the text a step typed',
    screen: {
      views: [field, home],
      requests: [{ name: 'GET https://app.test/find?q=my%20secret' }],
    },
    scene: {
      play: [{ type: { testID: 'Field', text: 'my secret' } }],
      ready: { gone: 'Loader', timeoutMs: 1_000 },
    },
    ending: 'never-ready',
    acts: ['type field'],
    warnings: [
      `Scene ${CASE_SCENE_ID} was already ready before step 1 of 1 (type testID "Field"), so its picture does not prove that step worked.`,
    ],
    line: wasNotReady('1 s', '1 request still in flight: GET https://app.test/find?q=<typed>'),
  },
  {
    name: 'a screen that cannot be read yet is asked again',
    screen: { views: [row], readableAfterMs: 1_000 },
    scene: { play: [{ tap: 'Row' }] },
    ending: 'drawn',
    acts: ['tap row'],
    tookAtLeastMs: 1_000,
  },
  {
    name: 'the app’s own fault is told ahead of the step it stopped',
    screen: {
      views: [home],
      fault: { ending: 'page-failed', name: 'Error', message: 'boom', afterMs: 500 },
    },
    scene: { play: [{ tap: 'Row' }], ready: shows('Home') },
    ending: 'page-failed',
    line: couldNotPlay('step 1 of 1 (tap testID "Row")', 'boom'),
  },
  {
    name: 'a page that goes on after its own error is drawn, also while a step waits for its view',
    screen: {
      views: [{ ...row, showsAfterMs: 1_500 }],
      fault: { ending: 'page-failed', name: 'Error', message: 'boom', afterMs: 500 },
    },
    scene: { play: [{ tap: 'Row' }] },
    ending: 'drawn',
    acts: ['tap row'],
    differs: {
      on: 'mobile',
      because: 'own error',
      ending: 'page-failed',
      line: couldNotPlay('step 1 of 1 (tap testID "Row")', 'boom'),
      tookUnderMs: 1_500,
    },
  },
  {
    name: 'a request nothing mocks ends the wait',
    screen: {
      views: [],
      fault: {
        ending: 'unmocked-request',
        name: 'UnmockedRequest',
        message: 'GET https://app.test/me has no mock',
        afterMs: 300,
      },
    },
    scene: { ready: shows('Home') },
    ending: 'unmocked-request',
    line: 'GET https://app.test/me has no mock',
  },
  {
    name: 'an open with no ready after it is refused ahead of every step',
    screen: { views: [row], links: { 'app://chat/1': [chat] } },
    scene: { play: [{ tap: 'Row' }, { open: 'app://chat/1' }] },
    ending: 'play-failed',
    line: couldNotPlay(
      'step 2 of 2 (open app://chat/1)',
      "needs a ready after it (a ready step, or the scene's ready)"
    ),
  },
  {
    name: 'an open waits for the scene’s ready before the next step',
    screen: { views: [row], links: { '/chat/1': [{ ...chat, showsAfterMs: 500 }] } },
    scene: { play: [{ open: '/chat/1' }, { tap: 'Chat' }], ready: shows('Chat') },
    ending: 'drawn',
    acts: ['open /chat/1', 'tap chat'],
    tookAtLeastMs: 500,
    differs: {
      on: 'mobile',
      because: 'links',
      ending: 'play-failed',
      line: couldNotPlay(
        'step 1 of 2 (open /chat/1)',
        '"/chat/1" is not a link (expected scheme://path)'
      ),
    },
  },
  {
    name: 'a phone opens a link by its scheme',
    screen: { views: [row], links: { 'app://chat/1': [chat] } },
    scene: { play: [{ open: 'app://chat/1' }], ready: shows('Chat') },
    ending: 'drawn',
    acts: ['open app://chat/1'],
    differs: { on: 'web', because: 'links', ending: 'play-failed' },
  },
  {
    name: 'a view off screen is reached by a page alone',
    screen: { views: [{ ...row, offScreen: true }] },
    scene: { play: [{ tap: 'Row' }] },
    ending: 'drawn',
    acts: ['tap row'],
    differs: {
      on: 'mobile',
      because: 'off screen',
      ending: 'play-failed',
      tookAtLeastMs: 5_000,
    },
  },
  {
    name: 'a view under the system bars fails its step at once on a phone',
    screen: { views: [{ ...row, underBars: true }] },
    scene: { play: [{ tap: 'Row' }] },
    ending: 'drawn',
    acts: ['tap row'],
    differs: {
      on: 'mobile',
      because: 'off screen',
      ending: 'play-failed',
      tookUnderMs: 5_000,
    },
  },
  {
    name: 'a phone taps the button of a pop-up over a screen that is ready already',
    screen: { views: [home], popUps: [{ is: 'allow', text: 'Allow' }] },
    scene: { play: [{ tap: { text: 'Allow' } }], ready: shows('Home') },
    ending: 'drawn',
    acts: ['tap allow'],
    warnings: [
      `Scene ${CASE_SCENE_ID} was already ready before step 1 of 1 (tap text "Allow"), so its picture does not prove that step worked.`,
    ],
    tookAtLeastMs: 5_000,
    differs: {
      on: 'web',
      because: 'pop-ups',
      ending: 'play-failed',
      line: couldNotPlay(
        'step 1 of 1 (tap text "Allow")',
        'no visible view with text "Allow" after 5 s'
      ),
    },
  },
  {
    name: 'a view that takes a hold of 700 ms opens on a phone alone',
    screen: { views: [{ ...row, takesHoldMs: 700, brings: [chat] }] },
    scene: { play: [{ longPress: 'Row' }], ready: shows('Chat') },
    ending: 'drawn',
    acts: ['longPress row'],
    differs: {
      on: 'web',
      because: 'hold time',
      ending: 'never-ready',
      line: wasNotReady('1 s', 'no view on screen has testID "Chat"'),
    },
  },
  {
    name: 'no wait goes past the time the scene may take',
    screen: { views: [home] },
    scene: { play: [{ tap: 'Row' }] },
    sceneMs: 2_000,
    ending: 'play-failed',
    line: couldNotPlay(
      'step 1 of 1 (tap testID "Row")',
      'no visible view with testID "Row" after 2 s'
    ),
    tookAtLeastMs: 2_000,
    tookUnderMs: 5_000,
  },
  {
    name: 'a ready gets only what is left of the time the scene may take',
    screen: { views: [{ ...row, showsAfterMs: 1_000 }] },
    scene: { play: [{ tap: 'Row' }], ready: { testID: 'Home', requestsIdle: false } },
    sceneMs: 3_000,
    ending: 'never-ready',
    acts: ['tap row'],
    tookAtLeastMs: 3_000,
    tookUnderMs: 6_000,
  },
];
