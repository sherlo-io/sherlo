import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { APP_SCENES } from './fixtures/signedInApp.js';
import { ADD_ONE, edit, NO_RULE, open, project, write } from './liveProject.js';

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

describe.concurrent('the page of a scene held open', { timeout: 20_000 }, () => {
  it('makes an html page again on an edit, and draws it only when it changed', async () => {
    const cwd = await project({
      'words.ts': `export const words = () => 'first';`,
      'Page.scenes.ts': `import { scenes } from '@sherlo/web/scenes';
import { words } from './words';
const page = () =>
  '<h1 data-testid="page">Words</h1><script>fetch("https://drawn.test/' + words() + '").catch(() => {})</script>';
const ready = { testID: 'page', requestsIdle: false };
export default scenes({ scenes: { Words: { open: { html: page }, ready } } });
`,
    });
    const live = await open(cwd, 'page--words');
    expect(live.shown()).toBe(1);

    await edit(cwd, 'words.ts', `export const words = () => 'second';`, () => {
      expect(live.shown()).toBe(2);
      expect(live.said('gap')).toEqual([
        `${NO_RULE} GET https://drawn.test/first${ADD_ONE}`,
        `${NO_RULE} GET https://drawn.test/second${ADD_ONE}`,
      ]);
    });

    // A project file the page does not come from: the page is made again, and is the same.
    await write(cwd, 'other.ts', 'export {};');
    await pause(400);
    expect(live.shown()).toBe(2);

    const broken = `export const words = (): string => { throw new Error('boom'); };`;
    await edit(cwd, 'words.ts', broken, () =>
      expect(live.said('problem')).toContain('Scene Page/Words did not give its page: boom')
    );
    expect(live.shown()).toBe(2);
  });

  it('opens anew with nothing left by the page it goes away from, or by a frame', async () => {
    const frame = `<script>
parent.postMessage(localStorage.length, '*');
localStorage.setItem('was', 'here');</script>`;
    const page = `<!doctype html><p></p><script>
const kept = document.cookie.length + localStorage.length;
onmessage = async ({ data }) => {
  const stores = [...(await caches.keys()), ...(await indexedDB.databases())].length;
  await caches.open('cache');
  await new Promise((done) => (indexedDB.open('base').onsuccess = done));
  document.querySelector('p').textContent = 'Kept ' + [kept, stores, data];
};
addEventListener('pagehide', () => {
  document.cookie = 'left=1';
  localStorage.setItem('left', '1');
});</script><iframe src="https://other.test/frame"></iframe>`;
    const scenesFile = `import { mockRequest, scenes } from '@sherlo/web/scenes';
const headers = { 'content-type': 'text/html' };
const body = ${JSON.stringify(frame)};
const given = [mockRequest({ url: 'https://other.test/frame' }, { headers, body })];
const ready = { text: 'Kept 0,0,0', requestsIdle: false };
const open = { html: ${JSON.stringify(page)} };
export default scenes({ scenes: { Own: { open, given, ready } } });
`;
    const cwd = await project({ 'App.scenes.ts': scenesFile });
    const live = await open(cwd, 'app--own');
    // The same page with one more word of it, so that it is drawn again.
    await edit(cwd, 'App.scenes.ts', scenesFile.replace('</p>', '</p><br>'), () =>
      expect([live.shown(), live.said('problem')]).toEqual([2, []])
    );
  });

  it('says what stands in the way', async () => {
    const unanswered = createServer();
    await new Promise<void>((done) => unanswered.listen(0, '127.0.0.1', done));
    const url = `http://127.0.0.1:${(unanswered.address() as AddressInfo).port}`;
    await new Promise((done) => unanswered.close(done));
    const cwd = await project({
      'sherlo.config.json': JSON.stringify({ web: { devServer: url } }),
      'App.scenes.ts': APP_SCENES,
    });
    const silent = await open(cwd, 'app--signed-in');
    expect(silent.scene).toMatchObject({
      kind: 'cannot-open',
      message: expect.stringContaining(`The dev server at ${url} does not answer: start it`),
    });

    await write(cwd, 'sherlo.config.json', '{}');
    const unnamed = await open(cwd, 'app--signed-in');
    expect(unnamed.scene).toMatchObject({
      kind: 'cannot-open',
      message: expect.stringMatching(/web\.devServer.*web\.site/),
    });
    expect((await open(cwd, 'app--none')).scene.kind).toBe('no-such-scene');
  });
});
