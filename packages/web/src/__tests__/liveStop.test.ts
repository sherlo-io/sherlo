import { chromium } from 'playwright-core';
import { expect, it, vi } from 'vitest';
import { closeAll, open, project, until } from './liveProject.js';

it('closes the browser when stopped before the scene is open', async () => {
  const cwd = await project({
    'Page.scenes.ts': `import { mockRequest, scenes } from '@sherlo/web/scenes';
const given = [mockRequest({ url: '/slow.js' }, { delayMs: 60_000 })];
const html = '<script src="/slow.js"></script>';
export default scenes({
  scenes: {
    Loading: { open: { html }, given, ready: 'x' },
    Unmade: { open: { html: () => new Promise<string>(() => {}) }, ready: 'x' },
  },
});
`,
  });
  const launch = vi.spyOn(chromium, 'launch');
  try {
    const stopped = { kind: 'cannot-open', message: 'Stopped before the scene opened' };
    const unmade = new AbortController();
    setTimeout(() => unmade.abort(), 300);
    expect((await open(cwd, 'page--unmade', unmade.signal)).scene).toEqual(stopped);
    expect(launch).not.toHaveBeenCalled();

    const loading = new AbortController();
    const opening = open(cwd, 'page--loading', loading.signal);
    await until(() => expect(launch).toHaveBeenCalled());
    const browser = await launch.mock.results[0].value;
    await until(() => expect(browser.contexts()[0]?.pages()[0]?.url()).toMatch(/__sherlo/));
    loading.abort();
    expect((await opening).scene).toEqual(stopped);
    expect(browser.isConnected()).toBe(false);
  } finally {
    launch.mockRestore();
  }
});

it('leaves no watch behind once closed', async () => {
  const cwd = await project({
    'Page.scenes.ts': `import { scenes } from '@sherlo/web/scenes';
const ready = { text: 'Plain', requestsIdle: false };
export default scenes({ scenes: { Plain: { open: { html: '<h1>Plain</h1>' }, ready } } });
`,
  });
  const resources = (): string[] => (process as any).getActiveResourcesInfo();
  const watches = () => resources().filter((each) => /FSEvent/.test(each)).length;
  await closeAll();
  // A closed watch is still counted for a moment.
  let before: number;
  do {
    before = watches();
    await new Promise((done) => setTimeout(done, 200));
  } while (watches() !== before);
  const live = await open(cwd, 'page--plain');
  if (live.scene.kind !== 'opened') throw new Error(live.scene.message);
  expect(watches()).toBeGreaterThan(before);
  await live.scene.close();
  await until(() => expect(watches()).toBe(before));

  // Closed while a restart still closes the old window.
  const restarted = await open(cwd, 'page--plain');
  if (restarted.scene.kind !== 'opened') throw new Error(restarted.scene.message);
  restarted.receive({ type: 'restart' });
  await restarted.scene.close();
  await until(() => expect(watches()).toBe(before));
});
