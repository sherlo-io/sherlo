import { EXIT_SIGHUP, EXIT_SIGINT, EXIT_SIGTERM } from './exitCodes';

/** The ways a developer or a machine stops a command: a closed terminal, Ctrl-C, a terminate. */
const EXIT_CODES = { SIGHUP: EXIT_SIGHUP, SIGINT: EXIT_SIGINT, SIGTERM: EXIT_SIGTERM } as const;

export type StopSignal = keyof typeof EXIT_CODES;

/**
 * Call `stop` on every signal that stops the command, instead of Node ending the process at once.
 * The returned function stops listening.
 */
export function onStopSignal(stop: (exitCode: number, signal: StopSignal) => void): () => void {
  const listeners = (Object.keys(EXIT_CODES) as StopSignal[]).map((signal) => {
    const listener = () => {
      if (signal === 'SIGHUP') outliveTheTerminal();
      stop(EXIT_CODES[signal], signal);
    };
    process.on(signal, listener);
    return () => process.off(signal, listener);
  });
  return () => listeners.forEach((stopListening) => stopListening());
}

/**
 * A closed terminal takes no more output: a write to it fails with an `error` event, which nobody
 * hearing it would end the process in the middle of its cleaning up.
 */
function outliveTheTerminal(): void {
  for (const stream of [process.stdout, process.stderr]) {
    stream.off('error', ignore).on('error', ignore);
  }
}

function ignore(): void {}
