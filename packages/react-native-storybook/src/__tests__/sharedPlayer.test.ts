// Runs the phone's own player tests a second time, with their steps played by the player every
// platform shares (packages/scenes) in place of ../playSteps.
import { expect, it, vi } from 'vitest';

type PhonePlayer = typeof import('../playSteps');

const shared = vi.hoisted(() => ({ plays: 0 }));

vi.mock('../playSteps', async () => {
  const phone = await vi.importActual<PhonePlayer>('../playSteps');
  return {
    ...phone,
    // Imported at each call: the tests load the SDK afresh, and this factory runs once.
    testIDsOnScreen: async (limit: number) =>
      (await vi.importActual<PhonePlayer>('../playSteps')).testIDsOnScreen(limit),
    playSteps: async (...[sceneId, beforeStep]: Parameters<PhonePlayer['playSteps']>) => {
      shared.plays += 1;
      const { playSteps } = await import('./phoneScreen');
      return playSteps(phone.SherloStepError, sceneId, beforeStep);
    },
  };
});

await import('./playSteps.test');
await import('./sceneFailures.test');

it('played every step above with the shared player', () => {
  expect(shared.plays).toBeGreaterThan(10);
});
