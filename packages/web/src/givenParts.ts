// The given parts of one scene: started in order, stopped last first, also when a signal comes.
import type { GivenPart } from './scenes.js';
import { within } from './within.js';

const START_MS = 60_000;
const STOP_MS = 30_000;
const EXIT_CODES = { SIGHUP: 129, SIGINT: 130, SIGTERM: 143 } as const;

export const messageOf = (thrown: unknown): string =>
  thrown instanceof Error ? thrown.message : String(thrown);

export function givenParts(parts: GivenPart[]) {
  const context: Record<string, any> = {};
  const started: GivenPart[] = [];
  let starting: Promise<void> | undefined;
  let stopping: Promise<string[]> | undefined;
  let halted = false;

  const stopPart = async (part: GivenPart): Promise<void> => {
    const late = `it did not stop within ${STOP_MS} ms`;
    await within(STOP_MS, part.stop?.(context), late);
  };

  /** Stops what started, once; gives a line for each part that did not stop. */
  const stop = (): Promise<string[]> =>
    (stopping ??= (async () => {
      const failures: string[] = [];
      for (const part of started.splice(0).reverse()) {
        await stopPart(part).catch((thrown) => {
          failures.push(`Stopping "${part.title}" failed: ${messageOf(thrown)}`);
        });
      }
      return failures;
    })());

  return {
    context,
    start: async (): Promise<void> => {
      for (const part of parts) {
        if (halted) return;
        starting = (async () => {
          Object.assign(context, await part.start(context));
          // One that comes up after the others were stopped is stopped at once.
          if (stopping) await stopPart(part);
          else started.push(part);
        })();
        try {
          await within(START_MS, starting, `it did not start within ${START_MS} ms`);
        } catch (thrown) {
          throw new Error(`Given "${part.title}": ${messageOf(thrown)}`);
        }
      }
    },
    stop,
    /** Starts no more, waits for the part that is starting, then stops. */
    interrupt: async (): Promise<void> => {
      halted = true;
      await within(STOP_MS, starting, 'still starting').catch(() => {});
      await stop();
    },
  };
}

/**
 * Until `release` is called, a signal runs `cleanUp` and then ends the process. `interrupted`
 * says one came: the caller must then go no further.
 */
export function onSignal(cleanUp: () => Promise<void>) {
  let interrupted = false;
  const handlers = (Object.keys(EXIT_CODES) as (keyof typeof EXIT_CODES)[]).map((signal) => {
    const handler = () => {
      if (interrupted) return;
      interrupted = true;
      void cleanUp().finally(() => process.exit(EXIT_CODES[signal]));
    };
    process.on(signal, handler);
    return [signal, handler] as const;
  });
  return {
    interrupted: () => interrupted,
    release: () => {
      for (const [signal, handler] of handlers) process.off(signal, handler);
    },
  };
}
