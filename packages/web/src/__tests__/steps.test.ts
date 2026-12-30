import { describe, expect, it } from 'vitest';
import { perform, refuseHeld, withoutTyped } from '../steps.js';
import type { Found, Screen } from '../webScreen.js';

/** A screen whose texts are given, which writes down what is asked of it. */
function screenOf({ texts, onSettle }: { texts: string[]; onSettle?: () => void }) {
  const asked: string[] = [];
  // Only what a step and its guard ask of a screen.
  const screen = {
    find: async ({ text }: { text?: string }) => {
      asked.push(`find ${text}`);
      const tap = async () => void asked.push(`tap ${text}`);
      return texts.filter((each) => each === text).map(() => ({ tap }) as unknown as Found);
    },
    check: () => {},
    requestsIdle: () => true,
    restartIdle: () => void asked.push('restart idle'),
    settle: async () => {
      asked.push('settle');
      onSettle?.();
    },
  } as unknown as Screen;
  return { screen, asked };
}

describe('a message with what was typed left out', () => {
  const typed = (text: string) => [{ type: { target: 'field', text } }];

  it('keeps the sizes and counts a typed number is only a part of', () => {
    const size = '1200 pixels still change, by up to 12 of 255, within 12x9 at 40,12';
    expect(withoutTyped(size, typed('12'))).toBe(
      '1200 pixels still change, by up to <typed> of 255, within 12x9 at 40,<typed>'
    );
  });

  it('leaves out any other text wherever it is', () => {
    expect(withoutTyped('a7x9-key, xa7x9y', typed('a7x9'))).toBe('<typed>-key, x<typed>y');
  });
});

describe('the guard before the last play step', () => {
  it('sees a ready text that comes by itself while the page settles', async () => {
    const texts = ['Load'];
    const { screen } = screenOf({ texts, onSettle: () => texts.push('Loaded') });
    await expect(refuseHeld(screen, { text: 'Loaded' })).rejects.toThrow('already held');
  });

  it('lets a text pass that is gone once the page has settled', async () => {
    const texts = ['Loaded'];
    const { screen } = screenOf({ texts, onSettle: () => texts.pop() });
    await refuseHeld(screen, { text: 'Loaded' });
  });

  it('waits for nothing when ready names nothing', async () => {
    const { screen, asked } = screenOf({ texts: [] });
    await refuseHeld(screen, { requestsIdle: true });
    expect(asked).toEqual([]);
  });
});

describe('a play step', () => {
  it('looks for its target again after the guard, and starts the quiet period again', async () => {
    const { screen, asked } = screenOf({ texts: ['Load'] });
    await perform(screen, { tap: { text: 'Load' } }, async () => void asked.push('guard'));
    expect(asked).toEqual(['find Load', 'guard', 'find Load', 'tap Load', 'restart idle']);
  });

  it('has no guard when it only waits', async () => {
    const { screen, asked } = screenOf({ texts: ['Loaded'] });
    await perform(screen, { ready: { text: 'Loaded' } }, async () => void asked.push('guard'));
    expect(asked).toEqual(['find Loaded', 'restart idle']);
  });
});
