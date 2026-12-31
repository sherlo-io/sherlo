import { expect, it } from 'vitest';
import type { CaseScreen } from '../cases.js';
import { waitReady } from '../ready.js';
import type { ReadyState } from '../screen.js';
import type { PlayStep, Ready } from '../types.js';
import { fakeScreen } from './fakeScreen.js';
import type { FakeScreen } from './fakeScreen.js';

const home = { is: 'home', testID: 'Home' };
const GET = 'GET https://app.test/me';

async function waitOn(
  drawn: CaseScreen,
  ready: Ready,
  { endBy, change }: { endBy?: number; change?: (screen: FakeScreen) => void } = {}
) {
  const screen = fakeScreen(drawn, 'mobile');
  change?.(screen);
  const result = await waitReady(screen, 'a--b', ready, { endBy });
  return { result, tookMs: screen.elapsedMs() };
}

it('requests must have been done for 500 ms, unless the rule or the platform knows better', async () => {
  expect((await waitOn({ views: [home] }, 'Home')).tookMs).toBe(500);
  const unwatched = { testID: 'Home', requestsIdle: false };
  const busy = { views: [home], requests: [{ name: GET }] };
  expect((await waitOn(busy, unwatched)).tookMs).toBe(0);

  // The platform saw a request between two looks, 200 ms into the wait.
  const seen = await waitOn({ views: [home] }, 'Home', {
    change: (screen) => {
      screen.requests = () => ({
        inFlight: [],
        quietMs: Math.max(0, screen.elapsedMs() - 200),
      });
    },
  });
  expect(seen).toEqual({ result: { outcome: 'ready', waitedMs: 700 }, tookMs: 700 });
});

it('a wait over before the quiet was long enough says so', async () => {
  const { result, tookMs } = await waitOn({ views: [home] }, 'Home', { endBy: 300 });
  expect(tookMs).toBe(300);
  expect(result).toMatchObject({
    outcome: 'timeout',
    limitMs: 300,
    viewNeverShowed: false,
    reasons: ['its requests had not been done for 0.5 s'],
  });
});

it('a limit is said to the millisecond', async () => {
  const { result } = await waitOn({ views: [] }, { testID: 'Home', timeoutMs: 1_250 });
  expect(result).toMatchObject({
    outcome: 'timeout',
    line: expect.stringContaining('Scene a--b was not ready after 1.25 s: '),
  });
});

it('a fault that counts only once the time is up ends the wait, and the views missed are said', async () => {
  const fault = { ending: 'page-failed', name: 'Error', message: 'a mock did not apply' } as const;
  let timeIsUp = false;
  const { result, tookMs } = await waitOn(
    { views: [] },
    { testID: 'Home', timeoutMs: 1_000 },
    {
      change: (screen) => {
        screen.onTimeUp = () => void (timeIsUp = true);
        screen.fault = async () => (timeIsUp ? fault : null);
      },
    }
  );
  expect(result).toEqual({
    outcome: 'fault',
    fault,
    line: expect.stringMatching(
      /^a mock did not apply\. Scene a--b was not ready after 1 s: .*"Home"/
    ),
  });
  expect(tookMs).toBe(1_000);
});

it('a view the platform cannot see is said, and a tree it cannot read is said once', async () => {
  const reasonsWith = async (state: ReadyState) => {
    const { result } = await waitOn(
      { views: [], requests: [{ name: GET }] },
      { testID: 'Home', gone: 'Loader', timeoutMs: 100 },
      { change: (screen) => (screen.readForReady = async (names) => names.map(() => state)) }
    );
    return result.outcome === 'timeout' ? result.reasons : result.outcome;
  };
  const inFlight = `1 request still in flight: ${GET}`;
  expect(await reasonsWith('too-deep')).toEqual([
    `view "Home" is past the inspector's depth limit, so it cannot be seen`,
    `view "Loader" is past the inspector's depth limit and was read as gone`,
    inFlight,
  ]);
  expect(await reasonsWith('unreadable')).toEqual([
    'the native view tree could not be read',
    inFlight,
  ]);
});

it('a view that showed and left is told from one that never showed', async () => {
  const ready = { testID: 'Home', timeoutMs: 1_000 };
  const left = await waitOn({ views: [{ ...home, leavesAfterMs: 300 }] }, ready);
  expect(left.result).toMatchObject({ outcome: 'timeout', viewNeverShowed: false });
  const never = await waitOn({ views: [] }, ready);
  expect(never.result).toMatchObject({ outcome: 'timeout', viewNeverShowed: true });
  const oneOfTwo = await waitOn({ views: [home] }, { ...ready, testID: ['Home', 'Menu'] });
  expect(oneOfTwo.result).toMatchObject({ outcome: 'timeout', viewNeverShowed: false });
});

it('what the scene typed is kept out of a fault', async () => {
  const screen = fakeScreen({ views: [] }, 'mobile');
  screen.fault = async () => ({ ending: 'page-failed', name: 'Error', message: 'bad hunter2' });
  const play: PlayStep[] = [{ type: { testID: 'Password', text: 'hunter2' } }];
  const result = await waitReady(screen, 'a--b', 'Home', { play });
  expect(result).toMatchObject({ outcome: 'fault' });
  expect(JSON.stringify(result)).not.toContain('hunter2');
});
