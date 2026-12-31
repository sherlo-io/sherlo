import { describe, expect, it, vi } from 'vitest';
import { givenParts, onSignal } from '../givenParts.js';
import { startServer } from '../scenes.js';
import { within } from '../within.js';

describe('given parts', () => {
  it('on a signal waits for the part that is starting, stops last first and ends the process', async () => {
    const stopped: string[] = [];
    let comeUp = () => {};
    const part = (title: string, start: () => void | Promise<void>) =>
      startServer({ title, start, stop: () => void stopped.push(title) });
    const parts = givenParts([
      part('first', () => {}),
      part('slow', () => new Promise<void>((resolve) => (comeUp = resolve))),
      part('never', () => {}),
    ]);
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
    const signal = onSignal(parts.interrupt);
    const run = parts.start();
    await new Promise((resolve) => setImmediate(resolve));

    process.emit('SIGTERM', 'SIGTERM');
    comeUp();
    await run;
    await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(143));

    expect(stopped).toEqual(['slow', 'first']);
    expect(signal.interrupted()).toBe(true);
    signal.release();
    exit.mockRestore();
  });

  it('gives up on work that takes too long', async () => {
    await expect(within(10, new Promise(() => {}), 'too late')).rejects.toThrow('too late');
  });
});
