import { describe, it } from 'vitest';

/**
 * HOW A WHOLE SETUP RUN BEHAVES: no question, one line per step, the feedback line at the end, and
 * our own message for every error. Test outlines without bodies yet; each becomes a real test
 * under its name word for word.
 */
describe('sherlo init, end to end', () => {
  it.todo('init asks no question, even at a terminal');
  it.todo('prints one line per step, and marks a finished step (already done) on a rerun');
  it.todo('shows a spinner only in a real terminal, and a plain line otherwise');
  it.todo("an agent's run ends with the feedback line, and a person's finished run does not");
  it.todo('every error init can meet is caught and given our own message');
  it.todo(
    'a team the service refuses to create for lack of access, while it lists the teams, gets our own message'
  );
});
