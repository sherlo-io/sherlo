/**
 * THE END OF A COMMAND: text still queued for a pipe must reach its reader before the process
 * ends, or a `--json` answer arrives cut in half. A reader that stops reading must not hold the
 * process for ever.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { exitAfterOutput } from '..';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** A stdout and stderr whose queued bytes are taken only when the test lets them go. */
function slowReaders() {
  const take: Array<() => void> = [];
  for (const stream of [process.stdout, process.stderr]) {
    vi.spyOn(stream, 'write').mockImplementation(((_chunk: unknown, done?: () => void) => {
      if (done) take.push(done);
      return true;
    }) as never);
  }
  return { take, exit: vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never) };
}

describe('the exit that waits for the output', () => {
  it('exits only after all output is written', async () => {
    const { take, exit } = slowReaders();

    const ended = exitAfterOutput(3);
    // Stdout is read, stderr still holds its bytes.
    take[0]();
    await new Promise((resolve) => setImmediate(resolve));
    expect(exit).not.toHaveBeenCalled();

    take[1]();
    await ended;
    expect(exit).toHaveBeenCalledExactlyOnceWith(3);
  });

  it('exits with the same code when nobody reads the output', async () => {
    vi.useFakeTimers();
    const { exit } = slowReaders();

    const ended = exitAfterOutput(4);
    await vi.advanceTimersByTimeAsync(4_999);
    expect(exit).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    await ended;
    expect(exit).toHaveBeenCalledExactlyOnceWith(4);
  });
});
