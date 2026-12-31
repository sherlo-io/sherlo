import { symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { open, pageServer, project } from './liveProject.js';

describe.concurrent('what the window of a scene held open is served', () => {
  it('opens a path from a page of its own where a picture does, not on the dev server', async () => {
    const { url, asked } = await pageServer('<h1>Dev server</h1>');
    const cwd = await project({
      'sherlo.config.json': JSON.stringify({ web: { devServer: url } }),
      'App.scenes.ts': `import { mockRequest, scenes } from '@sherlo/web/scenes';
const headers = { 'content-type': 'text/html' };
const given = [mockRequest({ url: '/next' }, { headers, body: '<h1>Next</h1>' })];
const ready = { text: 'Next', requestsIdle: false };
const open = { html: '<h1>First</h1>' };
export default scenes({ scenes: { Own: { open, given, play: [{ open: '/next' }], ready } } });
`,
    });
    const live = await open(cwd, 'app--own');
    expect([live.shown(), live.said('problem'), live.said('gap')]).toEqual([1, [], []]);
    expect(asked).toEqual([]);
  });

  it('serves of the built site only what a picture has', async () => {
    const page = `<!doctype html><p></p><script>
const ask = (path) => fetch(path).then((answer) => answer.text(), () => 'gap');
Promise.all(['/kept.txt', '/linked.txt', '/.well-known/x.json', '/app.js.map'].map(ask))
  .then((all) => (document.querySelector('p').textContent = 'Got ' + all.join()));</script>`;
    const cwd = await project({
      'sherlo.config.json': JSON.stringify({ web: { site: 'site' } }),
      'site/index.html': page,
      'site/kept.txt': 'kept',
      'site/.well-known/x.json': '{}',
      'site/app.js.map': '{}',
      'App.scenes.ts': `import { scenes } from '@sherlo/web/scenes';
const ready = { text: 'Got kept,gap,gap,gap', requestsIdle: false };
export default scenes({ scenes: { Site: { open: '/', ready } } });
`,
    });
    await symlink('kept.txt', join(cwd, 'site/linked.txt'));
    const live = await open(cwd, 'app--site');
    expect([live.shown(), live.said('problem')]).toEqual([1, []]);
    expect(live.said('gap')).toHaveLength(3);
  });

  it('tells what the dev server answers that a picture would refuse', async () => {
    const { url, asked } = await pageServer(`<!doctype html><p></p><script>
new EventSource('/api/events');
new EventSource('/_next/webpack-hmr');
new EventSource('/__webpack_hmr/client');
new Image().src = '/avatar';
new Image().src = '/logo.png';
Promise.all(['/api/me', '/kept.txt', '/app.1f.hot-update.json'].map((path) => fetch(path)))
  .then(() => (document.querySelector('p').textContent = 'Asked'));</script>`);
    const cwd = await project({
      'sherlo.config.json': JSON.stringify({ web: { devServer: url, site: 'site' } }),
      'site/kept.txt': 'kept',
      'App.scenes.ts': `import { scenes } from '@sherlo/web/scenes';
const ready = { text: 'Asked', requestsIdle: false };
export default scenes({ scenes: { Open: { open: '/', ready } } });
`,
    });
    const live = await open(cwd, 'app--open');
    const told = ['/api/events', '/api/me', '/avatar'].map(
      (path) => `no mock rule matches GET ${url}${path}. Add a mockRequest for it to the scene.`
    );
    expect(live.shown()).toBe(1);
    expect(live.said('gap').sort()).toEqual(told);
    expect(asked).toHaveLength(9);
  });

  it('closes while a delayed answer is still held back', async () => {
    const page = `<h1>Waiting</h1><script>fetch('/slow')</script>`;
    const cwd = await project({
      'App.scenes.ts': `import { mockRequest, scenes } from '@sherlo/web/scenes';
const given = [mockRequest({ url: '/slow' }, { delayMs: 60_000, body: 'late' })];
const ready = { text: 'Waiting', requestsIdle: false };
const open = { html: ${JSON.stringify(page)} };
export default scenes({ scenes: { Own: { open, given, ready } } });
`,
    });
    const live = await open(cwd, 'app--own');
    if (live.scene.kind !== 'opened') throw new Error(live.scene.message);
    await expect(live.scene.close()).resolves.toBeUndefined();
  });
});
