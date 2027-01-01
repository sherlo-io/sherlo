import { createServer } from 'node:http';
import { describe, expect, it } from 'vitest';
import { ADD_ONE, listen, NO_RULE, open, pageServer, project, until } from './liveProject.js';

/** Takes sockets, and keeps the paths they asked for. */
async function socketServer() {
  const reached: string[] = [];
  const server = createServer().on('upgrade', (request, socket) => {
    reached.push(request.url!);
    socket.destroy();
  });
  return { address: `ws://127.0.0.1:${await listen(server)}/`, reached };
}

describe.concurrent('the sockets of a scene held open', () => {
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
      expect(live.said('gap')).toEqual([
        `${NO_RULE} WS ${other.address}${ADD_ONE.replace('mockRequest', 'mockRequest.socket')}`,
      ]);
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
