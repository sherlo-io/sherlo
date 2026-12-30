import { symlink } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { listen, open, pageServer, project, until } from './liveProject.js';

/** Takes sockets, and keeps the paths they asked for. */
async function socketServer() {
  const reached: string[] = [];
  const server = createServer().on('upgrade', (request, socket) => {
    reached.push(request.url!);
    socket.destroy();
  });
  return { address: `ws://127.0.0.1:${await listen(server)}/`, reached };
}

describe.concurrent('the window of a scene held open', () => {
  it('plays a step that leads to the same address as a picture does', async () => {
    const page = `<a data-testid="link" href="/">Link</a>
<form method="post" action="/"><button data-testid="send">Send</button></form>
<button data-testid="again" onclick="location.reload()">Again</button>
<script>
  localStorage.setItem('loads', Number(localStorage.getItem('loads') ?? 0) + 1);
  document.write('<p>loads ' + localStorage.getItem('loads') + '</p>');
</script>`;
    const { url, asked } = await pageServer(page);
    const cwd = await project({
      'sherlo.config.json': JSON.stringify({ web: { devServer: url } }),
      'App.scenes.ts': `import { mockRequest, scenes } from '@sherlo/web/scenes';
const until = (text) => ({ text, requestsIdle: false });
const headers = { 'content-type': 'text/html' };
const saved = mockRequest({ url: '/', method: 'POST', headers, body: ${JSON.stringify(page)} });
export default scenes({
  scenes: {
    Sent: {
      open: '/',
      mocks: [saved],
      play: [{ tap: 'link' }, { ready: until('loads 2') }, { tap: 'send' }],
      ready: until('loads 3'),
    },
    Reloaded: { open: '/', play: [{ tap: 'again' }], ready: until('loads 2') },
  },
});
`,
    });
    const [sent, reloaded] = await Promise.all([
      open(cwd, 'app--sent'),
      open(cwd, 'app--reloaded'),
    ]);
    expect([sent.shown(), sent.said('problem')]).toEqual([1, []]);
    expect(asked.filter((each) => each !== 'GET')).toEqual([]);
    expect([reloaded.shown(), reloaded.said('problem')]).toEqual([1, []]);
  });

  it('opens a path from a page of its own where a picture does, not on the dev server', async () => {
    const { url, asked } = await pageServer('<h1>Dev server</h1>');
    const cwd = await project({
      'sherlo.config.json': JSON.stringify({ web: { devServer: url } }),
      'App.scenes.ts': `import { mockRequest, scenes } from '@sherlo/web/scenes';
const headers = { 'content-type': 'text/html' };
const mocks = [mockRequest({ url: '/next', headers, body: '<h1>Next</h1>' })];
const ready = { text: 'Next', requestsIdle: false };
const open = { html: '<h1>First</h1>' };
export default scenes({ scenes: { Own: { open, mocks, play: [{ open: '/next' }], ready } } });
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

  it("lets a socket through to the hot reload's own port, and to no other", async () => {
    const hot = await socketServer();
    const other = await socketServer();
    const { url } = await pageServer(`<!doctype html><h1>Sockets</h1><script>
new WebSocket('${hot.address}'); new WebSocket('${other.address}');</script>`);
    const web = { devServer: url, hotReload: hot.address };
    const cwd = await project({
      'sherlo.config.json': JSON.stringify({ web }),
      'App.scenes.ts': `import { scenes } from '@sherlo/web/scenes';
const ready = { text: 'Sockets', requestsIdle: false };
export default scenes({ scenes: { Open: { open: '/', ready } } });
`,
    });
    const live = await open(cwd, 'app--open');
    await until(() => {
      expect(hot.reached).toEqual(['/']);
      expect(live.said('gap')).toEqual([`no mock answers WebSocket ${other.address}`]);
    });
    expect(other.reached).toEqual([]);
  });

  it.each([
    ['nothing from a page of its own', 'Own', []],
    ["the hot reload from the dev server's page", 'Served', ['/']],
  ])("lets a worker's socket reach %s", async (_, scene, reached) => {
    const hot = await socketServer();
    const worker = `new WebSocket('${hot.address}').onclose = () => postMessage('');`;
    const page = `<!doctype html><p></p><script>
const worker = new Worker(URL.createObjectURL(new Blob([${JSON.stringify(worker)}])));
worker.onmessage = () => (document.querySelector('p').textContent = 'Tried');</script>`;
    const { url } = await pageServer(page);
    const web = { devServer: url, hotReload: hot.address };
    const cwd = await project({
      'sherlo.config.json': JSON.stringify({ web }),
      'App.scenes.ts': `import { scenes } from '@sherlo/web/scenes';
const ready = { text: 'Tried', requestsIdle: false };
const html = ${JSON.stringify(page)};
export default scenes({ scenes: { Own: { open: { html }, ready }, Served: { open: '/', ready } } });
`,
    });
    expect((await open(cwd, `app--${scene.toLowerCase()}`)).shown()).toBe(1);
    expect(hot.reached).toEqual(reached);
  });
});
