/**
 * Runs `work` once at a time; asked for while it runs, it runs once more afterwards. `work` does
 * not throw.
 */
export function oneAtATime(work: () => Promise<void>): () => Promise<void> {
  let again = false;
  let running: Promise<void> | undefined;
  return () => {
    again = true;
    running ??= (async () => {
      while (again) {
        again = false;
        await work();
      }
      running = undefined;
    })();
    return running;
  };
}
