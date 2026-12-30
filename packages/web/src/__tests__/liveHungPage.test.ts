import { describe, expect, it, vi } from 'vitest';
import { open, project, until, write } from './liveProject.js';

// The time an opening and a tab's answer are given, cut short: an opening keeps enough of it for
// a page that answers on a busy machine.
vi.mock('../within.js', async (actual) => {
  const { within } = await actual<typeof import('../within.js')>();
  const limits: Record<string, number> = { 'the page does not answer': 1_200, hung: 500 };
  const short: typeof within = (ms, work, late) => within(limits[late] ?? ms, work, late);
  return { within: short };
});

/** Shows the title; when it hangs, a script without end runs before the page has loaded. */
const scenesFile = (title: string, hangs = false) => {
  const script = hangs ? '<script>for (;;);</script>' : '';
  return `import { scenes } from '@sherlo/web/scenes';
const ready = { text: '${title}', requestsIdle: false };
const open = { html: ${JSON.stringify(`<h1>${title}</h1>${script}`)} };
export default scenes({ scenes: { Own: { open, ready } } });
`;
};

describe('a page that stops answering', () => {
  const title = 'is told as a problem, and the next drawing goes on in a new tab';
  it(title, { timeout: 10_000 }, async () => {
    const cwd = await project({ 'App.scenes.ts': scenesFile('First') });
    const live = await open(cwd, 'app--own');
    expect(live.shown()).toBe(1);

    await write(cwd, 'App.scenes.ts', scenesFile('Second', true));
    await until(() => {
      expect(live.said('problem')).toEqual([
        'The page stopped answering and got a new tab (the page does not answer)',
      ]);
    });
    await write(cwd, 'App.scenes.ts', scenesFile('Third'));
    await until(() => expect(live.shown()).toBe(2));
  });
});
