/**
 * `sherlo answer <test>`: what it sends, what it refuses before sending, and how it says the
 * service's refusals.
 *
 * The command runs for real in a project of its own, against the faked outside world.
 */
import fs from 'fs';
import path from 'path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { openOutsideWorld, type OutsideWorld } from '../../__tests__/outsideWorld';
import answer from '../answer';

const TOKEN = 'sht_answerlogintoken00000000000000';

let world: OutsideWorld;
let root: string;

beforeEach(async () => {
  world = await openOutsideWorld();
  root = world.project({ 'sherlo.config.json': { projectId: 'k3j9x2ab/4' } });
  world.savedLogins({ [world.service.url]: { email: 'anna@example.com', token: TOKEN } });
  world.service.answer('answerComment', { comments: [] });
});
afterEach(() => world.close());

/** `npx sherlo answer 7 --story v1 --comment c1 <options>`. */
function runAnswer(options: Record<string, unknown>) {
  return world.run(() => answer('7', { story: 'v1', comment: 'c1', ...options } as never));
}

const writes = () => world.service.requests('answerComment');

it('sends the words to the comment, resolving only when asked', async () => {
  fs.writeFileSync(path.join(root, 'answer.md'), 'Moved the badge.\n');

  const run = await runAnswer({ message: 'Fixed the padding.', json: true });
  await runAnswer({ file: 'answer.md', resolve: true });

  expect(run.error).toBeUndefined();
  expect(JSON.parse(run.output)).toMatchObject({ test: 7, commentId: 'c1', resolved: false });
  expect(writes()[0].variables).toMatchObject({
    teamId: 'k3j9x2ab',
    projectIndex: 4,
    buildIndex: 7,
    viewId: 'v1',
    commentId: 'c1',
    message: 'Fixed the padding.',
    isResolved: false,
  });
  expect(writes()[1].variables).toMatchObject({ message: 'Moved the badge.', isResolved: true });
});

it('a wrong call is refused before anything is sent', async () => {
  const rows: [Record<string, unknown>, string][] = [
    [{ story: undefined, message: 'Done' }, 'Name the comment to answer'],
    [{}, 'An answer needs words'],
    [{ message: 'Done', file: 'answer.md' }, 'not both'],
    [{ message: '   ' }, 'The answer is empty'],
    [{ message: 'a'.repeat(2049) }, 'The answer is too long'],
  ];

  for (const [options, said] of rows) {
    expect.soft((await runAnswer(options)).error?.message, said).toContain(said);
  }
  expect(writes()).toHaveLength(0);
});

it.each([
  {
    errorType: 'Error',
    message: 'resolvers:mutations:answerComment:commentNotFound',
    says: 'npx sherlo view <test> --json',
  },
  { errorType: 'NotACliLogin', message: 'Only a CLI login', says: 'npx sherlo login' },
])('a refusal of the service ($message) says what to do next', async ({ says, ...refusal }) => {
  world.service.refuse('answerComment', refusal);

  const run = await runAnswer({ message: 'Done' });

  expect(run.error?.message).toContain(says);
  expect(run.exitCode).not.toBe(0);
});

it('a service that does not know `answerComment` yet is said in words', async () => {
  world.service.refuse('answerComment', {
    errorType: 'ValidationError',
    message:
      "Validation error of type FieldUndefined: Field 'answerComment' in type 'Mutation' is undefined @ 'answerComment'",
  });

  const run = await runAnswer({ message: 'Done' });

  expect(run.error?.message).toContain('This team cannot answer comments yet.');
  expect(run.error?.message).not.toContain('GraphQL');
});
