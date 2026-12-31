// An app that signs in from storage and mocks, the scene that draws it, and its dev server.
import { createServer } from 'node:http';
import { listen } from '../liveProject.js';

// Counts its loads in storage, so a reload that kept storage would say 2.
const APP = `<!doctype html><meta charset="utf-8"><h1>Signed out</h1>
<button data-testid="more">More</button><main></main>
<script>
  const token = localStorage.getItem('token');
  const load = Number(localStorage.getItem('loads') ?? 0) + 1;
  localStorage.setItem('loads', load);
  document.querySelector('button').onclick = async () => {
    const me = await (await fetch('/api/me')).json();
    const team = await (await fetch('https://api.test/graphql', {
      method: 'POST', body: JSON.stringify({ operationName: 'getTeam' }),
    })).json();
    await fetch('/api/save', { method: 'POST' }).catch(() => {});
    await fetch('https://other.test/x').catch(() => {});
    await fetch('https://other.test/x').catch(() => {});
    const words = [token, document.cookie, load, me.name, team.name].join('|');
    await fetch('/seen?' + encodeURIComponent(words));
    document.querySelector('main').innerHTML = '<p data-testid="panel">' + words + '</p>';
  };
  const poll = async () => {
    const how = await (await fetch('/reload')).text();
    if (how === 'reload') location.reload();
    else if (how === 'href') location.href = location.href;
    else setTimeout(poll, 50);
  };
  poll();
</script>`;

export const APP_SCENES = `import { browserStorage, mockRequest, scenes } from '@sherlo/web/scenes';

export default scenes({
  scenes: {
    SignedIn: {
      open: '/home',
      given: [
        browserStorage({ local: { token: 'fake' }, cookies: [{ name: 'who', value: 'me' }] }),
        mockRequest({ url: '/api/me' }, { body: { name: 'Ada' } }),
        mockRequest({ url: 'https://api.test/graphql', operationName: 'getTeam' }, { body: { name: 'Plum' } }),
      ],
      play: [{ tap: 'more' }],
      ready: { testID: 'panel', requestsIdle: false },
    },
  },
});
`;

/** A dev server that keeps what it was asked. */
export async function devServer() {
  const asked: string[] = [];
  const state: { reload: 'no' | 'reload' | 'href' } = { reload: 'no' };
  const server = createServer((request, response) => {
    asked.push(`${request.method} ${decodeURIComponent(request.url!)}`);
    if (request.url === '/reload') {
      response.end(state.reload);
      state.reload = 'no';
    } else {
      response.setHeader('content-type', 'text/html');
      response.end(APP);
    }
  });
  return { url: `http://127.0.0.1:${await listen(server)}`, asked, state };
}
