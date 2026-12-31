import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { captureRig } from './fixtures/captureRig.js';

const { capture, png, stops } = captureRig();

describe('a web scene that fails', () => {
  it('keeps the ended frame of a failed step, and stops the servers last first', async () => {
    const captured = await capture('failed-step');
    expect(captured.kind).toBe('play-failed');
    expect(captured.message).toContain('could not play step 1 of 1 (ready)');
    expect(existsSync(png('failed-step'))).toBe(true);
    expect(await stops()).toEqual(['last', 'first']);
  });

  it('says what it waited for when ready never holds', async () => {
    const captured = await capture('never-there');
    expect(captured.kind).toBe('never-reached');
    expect(captured.message).toContain('no view on screen shows the text "Third slide"');
    expect(captured.words).toContain('First slide');
  });

  it('stops what did start when a server fails, with no picture', async () => {
    expect(await capture('no-server')).toEqual({
      kind: 'given-failed',
      message: 'Given "the server fails": port taken',
      device: expect.objectContaining({ screenWidth: 1280 }),
    });
    expect(existsSync(png('no-server'))).toBe(false);
    expect(await stops()).toEqual(['first']);
  });

  it('knows no scene of another id', async () => {
    expect((await capture('nowhere')).kind).toBe('no-such-scene');
  });
});
