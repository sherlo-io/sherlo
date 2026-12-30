import { describe, expect, it } from 'vitest';
import { CASE_SCENE_ID, mismatchesOf, SCENE_CASES } from '../cases.js';
import type { CaseScreen, SceneCase } from '../cases.js';
import { PLATFORM_DIFFERENCES } from '../platformDifferences.js';
import type { DifferenceName, Platform } from '../platformDifferences.js';
import { playScene } from '../player.js';
import type { PlayOptions } from '../player.js';
import { refuseWrongScene } from '../refusals.js';
import type { LastResort } from '../screen.js';
import type { PlayStep, Ready, TapTarget } from '../types.js';
import { fakeScreen } from './fakeScreen.js';
import type { FakeScreen } from './fakeScreen.js';

const PLATFORMS: Platform[] = ['mobile', 'web'];

async function playCase({ screen, scene, sceneMs }: SceneCase, platform: Platform) {
  const fake = fakeScreen(screen, platform);
  const result = await playScene(fake, { id: CASE_SCENE_ID, ...scene }, { endBy: sceneMs });
  return { result, acts: fake.acts, tookMs: fake.elapsedMs() };
}

describe.each(PLATFORMS)('every case ends as it must on %s', (platform) => {
  it.each(SCENE_CASES.map((each) => [each.name, each] as const))('%s', async (_name, each) => {
    expect(mismatchesOf(each, platform, await playCase(each, platform))).toEqual([]);
  });
});

it('a case that ends otherwise is told, and one that differs names a known difference', async () => {
  const [first] = SCENE_CASES;
  const played = await playCase(first, 'web');
  const other: SceneCase = { ...first, ending: 'never-ready', acts: ['tap row'] };
  expect(mismatchesOf(other, 'web', played)).toEqual([
    `${first.name} (web): ending is "drawn", not "never-ready"`,
    `${first.name} (web): acts is [], not ["tap row"]`,
  ]);
  const { tookMs } = played;
  expect(mismatchesOf({ ...first, tookAtLeastMs: tookMs + 1 }, 'web', played)).toEqual([
    `${first.name} (web): took ${tookMs} ms, not at least ${tookMs + 1} ms`,
  ]);
  expect(mismatchesOf({ ...first, tookUnderMs: tookMs }, 'web', played)).toEqual([
    `${first.name} (web): took ${tookMs} ms, not under ${tookMs} ms`,
  ]);
  const names = SCENE_CASES.map(({ name }) => name);
  expect(new Set(names).size).toBe(names.length);
});

it('every platform difference has a case, but for the two no case can show', () => {
  const shown = new Set(SCENE_CASES.flatMap(({ differs }) => (differs ? [differs.because] : [])));
  const rows = Object.keys(PLATFORM_DIFFERENCES) as DifferenceName[];
  // `no ready` is the next test; each platform sets `scene time` as `endBy`, which two cases cover.
  expect(rows.filter((row) => !shown.has(row))).toEqual(['no ready', 'scene time']);
});

it('a scene with no ready is played, unless its platform asks for one', async () => {
  const scene = { play: [{ tap: 'Row' }] };
  expect((await play({ views: [row] }, scene)).result.ending).toBe('drawn');
  const named = { file: 'SignIn.scenes.ts', name: 'Menu', scene };
  expect(() => refuseWrongScene(named)).not.toThrow();
  expect(() => refuseWrongScene(named, { needsReady: true })).toThrow('does not say when');
});

const play = async (
  drawn: CaseScreen,
  scene: { play?: PlayStep[]; ready?: Ready },
  options: PlayOptions & { lastResort?: LastResort; settle?: () => Promise<void> } = {}
) => {
  const { lastResort, settle, ...playOptions } = options;
  const screen = fakeScreen(drawn, 'mobile');
  if (lastResort) screen.lastResort = async () => lastResort;
  screen.settle = settle;
  const result = await playScene(screen, { id: 'sign-in--menu', ...scene }, playOptions);
  return { result, acts: screen.acts, elapsedMs: screen.elapsedMs() };
};

const row = { is: 'row', testID: 'Row' };

it('a view is looked for again after what comes ahead of the act', async () => {
  // The first row leaves while the platform is busy ahead of the act.
  const drawn = {
    views: [
      { ...row, is: 'old row', leavesAfterMs: 50 },
      { ...row, is: 'new row', showsAfterMs: 50 },
    ],
  };
  const screen = fakeScreen(drawn, 'web');
  const asked: number[] = [];
  const result = await playScene(
    screen,
    { id: 'a--b', play: [{ tap: 'Row' }, { ready: 'Row' }] },
    {
      beforeAct: async (step) => {
        asked.push(step);
        await screen.sleep(100);
      },
    }
  );
  expect(result.ending).toBe('drawn');
  expect(screen.acts).toEqual(['tap new row']);
  // A ready step acts on nothing.
  expect(asked).toEqual([1]);
});

it('a pop-up is asked only once no view matched, and its answer is told', async () => {
  const popUp = { play: [{ tap: { text: 'Allow' } }] };
  const pressed = await play({ views: [] }, popUp, { lastResort: { done: true } });
  expect(pressed.result).toMatchObject({ ending: 'drawn', played: 1 });
  expect(pressed.elapsedMs).toBe(5_000);

  const missed = await play({ views: [] }, popUp, {
    lastResort: { done: false, reason: 'No window shows it.' },
  });
  expect(missed.result.stopped).toEqual({
    step: 1,
    description: 'tap text "Allow"',
    reason: 'no visible view with text "Allow" after 5 s. No window shows it.',
    viewNeverShowed: true,
  });

  const shown = { views: [{ is: 'button', text: 'Allow' }] };
  expect((await play(shown, popUp, { lastResort: { done: true } })).acts).toEqual(['tap button']);
});

it('a pop-up is pressed after all that comes ahead of an act, and one not found gives no warning', async () => {
  const pressing = async (answer: LastResort, target: TapTarget) => {
    const order: string[] = [];
    const screen = fakeScreen({ views: [{ is: 'home', testID: 'Home' }] }, 'mobile');
    screen.settle = async () => void order.push('settle');
    screen.lastResort = async () => {
      order.push('press');
      return answer;
    };
    const { warnings, readyTooEarly } = await playScene(
      screen,
      { id: 'a--b', play: [{ tap: target }], ready: { testID: 'Home', requestsIdle: false } },
      { beforeAct: async (step) => void order.push(`before ${step}`) }
    );
    return { order, warned: warnings.length, readyTooEarly };
  };
  const order = ['settle', 'before 1', 'press'];
  expect(await pressing({ done: true }, { text: 'Allow' })).toEqual({
    order,
    warned: 1,
    readyTooEarly: { atStep: 0, of: 1 },
  });
  expect(await pressing({ done: false }, { label: 'Allow' })).toEqual({ order, warned: 0 });
  // A testID or an index names a view of the app.
  for (const target of [{ testID: 'Allow' }, { text: 'Allow', index: 0 }]) {
    expect(await pressing({ done: true }, target)).toEqual({ order: [], warned: 0 });
  }
});

it('a miss with every match off screen says why, in the platform’s words where it has any', async () => {
  const reasonWith = async (blocked?: string) => {
    const screen = fakeScreen({ views: [{ ...row, offScreen: true }] }, 'mobile');
    const { look } = screen;
    screen.look = async (target) => ({ ...(await look(target)), blocked });
    const result = await playScene(screen, { id: 'a--b', play: [{ tap: 'Row' }] });
    expect(screen.elapsedMs()).toBe(5_000);
    return result.stopped?.reason;
  };
  expect(await reasonWith()).toBe('every view with testID "Row" is off screen');
  expect(await reasonWith('it lies under the keyboard')).toBe('it lies under the keyboard');
});

it('a fault that comes while a missed first step is judged still names the step', async () => {
  const { result } = await play(
    {
      views: [],
      fault: { ending: 'page-failed', name: 'Error', message: 'boom', afterMs: 5_500 },
    },
    { play: [{ tap: 'Row' }], ready: 'Home' }
  );
  expect(result.ending).toBe('page-failed');
  expect(result.line).toBe(
    'boom. Scene sign-in--menu could not play step 1 of 1 (tap testID "Row"): no visible view with testID "Row" after 5 s'
  );
});

it('a ready that left after an open and came back ahead of a later step is too early', async () => {
  const { result } = await play(
    {
      views: [
        { ...row, showsAfterMs: 1_000 },
        { is: 'field', testID: 'Field', showsAfterMs: 2_000 },
      ],
      links: {
        'app://chat': [
          { is: 'chat', testID: 'Chat', leavesAfterMs: 500 },
          { is: 'chat again', testID: 'Chat', showsAfterMs: 1_500 },
        ],
      },
    },
    {
      play: [{ open: 'app://chat' }, { tap: 'Row' }, { tap: 'Field' }],
      ready: { testID: 'Chat', requestsIdle: false },
    }
  );
  expect(result).toMatchObject({ ending: 'drawn', readyTooEarly: { atStep: 2, of: 3 } });
  expect(result.warnings).toHaveLength(1);
});

it('a screen that could not be read once does not make a ready waited for too early', async () => {
  const screen = fakeScreen(
    {
      views: [row, { is: 'field', testID: 'Field' }],
      links: { 'app://chat': [{ is: 'chat', testID: 'Chat' }] },
    },
    'mobile'
  );
  const { readForReady } = screen;
  let unreadable = false;
  screen.readForReady = async (names) =>
    unreadable ? names.map(() => 'unreadable' as const) : readForReady(names);
  const result = await playScene(
    screen,
    {
      id: 'a--b',
      play: [{ open: 'app://chat' }, { tap: 'Row' }, { tap: 'Field' }],
      ready: { testID: 'Chat', requestsIdle: false },
    },
    {
      onStep: (step, _of, state) => {
        unreadable = step === 2 && state === 'started';
      },
    }
  );
  expect(result).toMatchObject({ ending: 'drawn', warnings: [] });
  expect(result.readyTooEarly).toBeUndefined();
});

it('the last act alone waits for the screen to settle, and the first early ready is the one told', async () => {
  let settled = 0;
  const { result } = await play(
    {
      views: [
        { ...row, brings: [{ is: 'menu', testID: 'Menu' }] },
        { is: 'field', testID: 'Field' },
      ],
    },
    {
      play: [{ tap: 'Row' }, { tap: 'Field' }],
      ready: { testID: 'Menu', requestsIdle: false },
    },
    { settle: async () => void (settled += 1) }
  );
  expect(settled).toBe(1);
  expect(result).toMatchObject({ ending: 'drawn', readyTooEarly: { atStep: 1, of: 2 } });
  expect(result.warnings).toHaveLength(1);
});

it('a step the scene has no time left for is not begun', async () => {
  const { result, acts } = await play(
    { views: [row], links: {} },
    { play: [{ ready: { requestsIdle: true } }, { tap: 'Row' }] },
    { endBy: 500 }
  );
  expect(acts).toEqual([]);
  expect(result).toMatchObject({ ending: 'play-failed', played: 1 });
  expect(result.line).toBe(
    'Scene sign-in--menu could not play step 2 of 2 (tap testID "Row"): the time the scene may take ran out before it'
  );
});

it('typed text is taken out of what the platform says, and never out of the scene’s own names', async () => {
  const lineAfterTyping = async (text: string, change: (screen: FakeScreen) => void) => {
    const screen = fakeScreen({ views: [{ is: 'field', testID: 'Field' }, row] }, 'mobile');
    change(screen);
    const steps: PlayStep[] = [{ type: { testID: 'Field', text } }, { tap: { text: 'Save' } }];
    return (await playScene(screen, { id: 'a--b', play: steps })).line;
  };
  const step = 'Scene a--b could not play step 2 of 2 (tap text "Save"): ';
  const missed = `${step}no visible view with text "Save" after 5 s`;
  expect(await lineAfterTyping('a', () => {})).toBe(missed);

  const says = 'the app shows hunter2';
  const hidden = 'the app shows <typed>';
  const ways: [line: string, change: (screen: FakeScreen) => void][] = [
    [`${missed}. ${hidden}`, (s) => (s.lastResort = async () => ({ done: false, reason: says }))],
    [
      step + hidden,
      (s) => {
        const { look } = s;
        s.look = async (target) => {
          if (target.text !== undefined) throw new Error(says);
          return look(target);
        };
      },
    ],
    [
      step + hidden,
      (s) => {
        const { look } = s;
        const view = { is: 'save', text: 'Save' };
        s.look = async (target) =>
          target.text === undefined
            ? look(target)
            : { views: [{ view, onScreen: true, blockedBy: says }] };
      },
    ],
    [
      step + hidden,
      (s) =>
        (s.fault = async () =>
          s.elapsedMs() > 0 ? { ending: 'page-failed', name: 'Error', message: says } : null),
    ],
  ];
  for (const [line, change] of ways) expect(await lineAfterTyping('hunter2', change)).toBe(line);
});
