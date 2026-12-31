// A screen with no app and no browser behind it, on a clock that moves only as the player waits.
import type { CaseScreen, CaseView } from '../cases.js';
import { isMatch } from '../names.js';
import { LONG_PRESS_MS } from '../platformDifferences.js';
import type { Platform } from '../platformDifferences.js';
import type { FoundView, Screen } from '../screen.js';
import type { TapTarget } from '../types.js';

type FakeView = FoundView & { view: CaseView };

export interface FakeScreen extends Screen<FakeView> {
  acts: string[];
}

export function fakeScreen(drawn: CaseScreen, platform: Platform): FakeScreen {
  let nowMs = 0;
  const acts: string[] = [];
  const views = drawn.views.map((view) => ({ view, sinceMs: 0 }));
  const bring = (more: CaseView[] = []) =>
    views.push(...more.map((view) => ({ view, sinceMs: nowMs })));

  const inTree = (): CaseView[] => {
    if (nowMs < (drawn.readableAfterMs ?? 0)) throw new Error('the page is still loading');
    return views
      .filter(({ view: { showsAfterMs = 0, leavesAfterMs = Infinity }, sinceMs }) => {
        const age = nowMs - sinceMs;
        return age >= showsAfterMs && age < leavesAfterMs;
      })
      .map(({ view }) => view);
  };
  const matches = (view: CaseView, target: TapTarget): boolean => isMatch(target, (by) => view[by]);
  const act =
    (verb: string) =>
    async ({ view }: FakeView): Promise<void> => {
      if (view.covered) throw new Error('another view covers it');
      acts.push(`${verb} ${view.is}`);
      bring(view.brings);
    };

  return {
    acts,
    look: async (target) => ({
      views: inTree()
        .filter((view) => !view.invisible && matches(view, target))
        // A page scrolls to a view off screen; a phone does not.
        .map((view) => ({
          view,
          onScreen: platform === 'web' || !view.offScreen,
          blockedBy: platform === 'mobile' && view.underBars ? 'it is under the bars' : undefined,
        })),
    }),
    tap: act('tap'),
    async longPress(found) {
      if (LONG_PRESS_MS[platform] >= (found.view.takesHoldMs ?? 0)) await act('longPress')(found);
    },
    type: act('type'),
    swipe: (view, direction) => act(`swipe ${direction}`)(view),
    async open(address) {
      acts.push(`open ${address}`);
      bring(drawn.links?.[address]);
    },
    linkProblem(address) {
      const hasScheme = address.includes('://');
      if (platform === 'web') return hasScheme ? `"${address}" is no path on the site` : null;
      return hasScheme ? null : `"${address}" is not a link (expected scheme://path)`;
    },
    readForReady: async (names) =>
      names.map(({ by, name }) => {
        const found = inTree().filter((view) => matches(view, { [by]: name }));
        if (found.length === 0) return 'absent';
        return found.some((view) => !view.invisible) ? 'drawn' : 'hidden';
      }),
    requests: () => ({
      inFlight: (drawn.requests ?? [])
        .filter(({ endsAfterMs = Infinity }) => nowMs < endsAfterMs)
        .map(({ name }) => name),
    }),
    async fault(hasFailed) {
      if (!drawn.fault || nowMs < drawn.fault.afterMs) return null;
      const { ending, name, message } = drawn.fault;
      const goesOn = platform === 'web' && ending === 'page-failed' && !hasFailed;
      return goesOn ? null : { ending, name, message };
    },
    lastResort:
      platform === 'web'
        ? undefined
        : async (target, verb) => {
            const view = drawn.popUps?.find((popUp) => matches(popUp, target));
            if (!view) return { done: false };
            await act(verb)({ view, onScreen: true });
            return { done: true };
          },
    elapsedMs: () => nowMs,
    async sleep(ms) {
      nowMs += ms;
    },
  };
}
