import { expect, it, vi } from 'vitest';
import { edit, open, project } from './liveProject.js';

// The time an opening and a tab's answer are given, cut short: an opening keeps enough of it for
// a page that answers on a busy machine.
vi.mock('../within.js', async (actual) => {
  const { within } = await actual<typeof import('../within.js')>();
  const limits: Record<string, number> = {
    'the page does not answer': 1_200,
    hung: 500,
    'its html function did not finish in 30 s': 100,
  };
  const short: typeof within = (ms, work, late) => within(limits[late] ?? ms, work, late);
  return { within: short };
});

/** Shows the title, and runs the script. */
const scenesFile = (title: string, code = '') => {
  const script = `<script>${code}</script>`;
  return `import { scenes } from '@sherlo/web/scenes';
const ready = { text: '${title}', requestsIdle: false };
const open = { html: ${JSON.stringify(`<h1>${title}</h1>${script}`)} };
export default scenes({ scenes: { Own: { open, ready } } });
`;
};

const title =
  'a page that stops answering is told as a problem, and the next drawing goes on in a new tab';
it(title, { timeout: 10_000 }, async () => {
  const cwd = await project({ 'App.scenes.ts': scenesFile('First') });
  const live = await open(cwd, 'app--own');
  expect(live.shown()).toBe(1);

  await edit(cwd, 'App.scenes.ts', scenesFile('Second', 'for (;;);'), () => {
    expect(live.said('problem')).toEqual([
      'The page stopped answering and got a new tab (the page does not answer)',
    ]);
  });
  await edit(cwd, 'App.scenes.ts', scenesFile('Third'), () => expect(live.shown()).toBe(2));
});

it('gives up on an html function that never ends', async () => {
  const cwd = await project({
    'App.scenes.ts': `import { scenes } from '@sherlo/web/scenes';
const open = { html: () => new Promise<string>(() => {}) };
export default scenes({ scenes: { Own: { open, ready: 'x' } } });
`,
  });
  expect((await open(cwd, 'app--own')).scene).toEqual({
    kind: 'cannot-open',
    message: 'Scene App/Own did not give its page: its html function did not finish in 30 s',
  });
});
