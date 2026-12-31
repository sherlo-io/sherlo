import { chromium } from 'playwright-core';
import { expect, it, vi } from 'vitest';
import { edit, open, project } from './liveProject.js';

/** Shows the title, and runs the script. */
const scenesFile = (title: string, code = '') => {
  const html = `<h1>${title}</h1><script>${code}</script>`;
  return `import { scenes } from '@sherlo/web/scenes';
const ready = { text: '${title}', requestsIdle: false };
export default scenes({ scenes: { Own: { open: { html: ${JSON.stringify(html)} }, ready } } });
`;
};

it('draws the next draft in a new tab once the page crashed', { timeout: 10_000 }, async () => {
  const launch = vi.spyOn(chromium, 'launch');
  const cwd = await project({ 'App.scenes.ts': scenesFile('First') });
  const live = await open(cwd, 'app--own');
  const browser = await launch.mock.results[0].value;
  launch.mockRestore();
  const [page] = browser.contexts()[0].pages();
  const crash = page.waitForEvent('crash');
  // Killed from outside: `chrome://crash` first writes a dump, slow on a busy Linux machine
  const session = await browser.newBrowserCDPSession();
  const { processInfo } = await session.send('SystemInfo.getProcessInfo');
  const tabs = processInfo.filter(({ type }: { type: string }) => type === 'renderer');
  tabs.forEach(({ id }: { id: number }) => process.kill(id, 'SIGKILL'));
  await crash;

  await edit(cwd, 'App.scenes.ts', scenesFile('Second'), () => expect(live.shown()).toBe(2));
  expect(live.said('problem')).toEqual([]);
});

it('draws the next draft in a new tab once the page hung after it was drawn', async () => {
  const hangsLater = 'setTimeout(() => { for (;;); }, 400)';
  const cwd = await project({ 'App.scenes.ts': scenesFile('First', hangsLater) });
  const live = await open(cwd, 'app--own');
  expect(live.shown()).toBe(1);
  await new Promise((done) => setTimeout(done, 400));

  await edit(cwd, 'App.scenes.ts', scenesFile('Second'), () => expect(live.shown()).toBe(2));
  expect(live.said('problem')).toEqual([]);
});
