import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { edit, listen, open, project, until, write } from './liveProject.js';

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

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

const APP_SCENES = `import { browserStorage, mockRequest, scenes } from '@sherlo/web/scenes';

export default scenes({
  scenes: {
    SignedIn: {
      open: '/home',
      mocks: [
        browserStorage({ local: { token: 'fake' }, cookies: [{ name: 'who', value: 'me' }] }),
        mockRequest({ url: '/api/me', json: { name: 'Ada' } }),
        mockRequest({ url: 'https://api.test/graphql', operationName: 'getTeam', json: { name: 'Plum' } }),
      ],
      play: [{ tap: 'more' }],
      ready: { testID: 'panel', requestsIdle: false },
    },
  },
});
`;

/** A dev server that keeps what it was asked. */
async function devServer() {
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

describe.concurrent('a scene held open', { timeout: 20_000 }, () => {
  it(
    'runs on the dev server, tells each gap once and plays again after a reload',
    { repeats: 40, timeout: 400_000 },
    async () => {
      const server = await devServer();
      const cwd = await project({
        'sherlo.config.json': JSON.stringify({ web: { devServer: server.url } }),
        'App.scenes.ts': APP_SCENES,
      });
      const live = await open(cwd, 'app--signed-in');
      expect(live.scene).toMatchObject({ kind: 'opened', address: `${server.url}/home` });
      const seen = () => server.asked.filter((each) => each.startsWith('GET /seen'));
      expect(seen()).toEqual(['GET /seen?fake|who=me|1|Ada|Plum']);
      expect(live.shown()).toBe(1);
      expect(live.said('problem')).toEqual([]);
      // With no built site, all that the page fetches of the dev server is told.
      const gaps = [
        `no mock answers GET ${server.url}/reload`,
        `no mock answers POST ${server.url}/api/save`,
        'no mock answers GET https://other.test/x',
        `no mock answers GET ${server.url}/seen?fake%7Cwho%3Dme%7C1%7CAda%7CPlum`,
      ];
      expect(live.said('gap')).toEqual(gaps);
      expect(server.asked.filter((each) => each.startsWith('POST'))).toEqual([]);

      server.state.reload = 'reload';
      // With the problems, so that a drawing that failed says why.
      await until(() => expect([live.shown(), live.said('problem')]).toEqual([2, []]));
      expect(seen()[1]).toBe('GET /seen?fake|who=me|1|Ada|Plum');
      expect(live.said('gap')).toEqual(gaps);

      // Sent to its own address by its own script, the page loads and nothing is played.
      const loads = () => server.asked.filter((each) => each === 'GET /home').length;
      const before = loads();
      server.state.reload = 'href';
      await until(() => expect(loads()).toBe(before + 1));
      server.state.reload = 'reload';
      await until(() =>
        expect([live.shown(), live.said('problem'), server.asked.slice(-12)]).toEqual([
          3,
          [],
          expect.anything(),
        ])
      );
      expect(seen()).toHaveLength(3);
    }
  );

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
    expect(live.scene).toMatchObject({ kind: 'opened', address: undefined });
    expect(live.shown()).toBe(1);

    await edit(cwd, 'words.ts', `export const words = () => 'second';`, () => {
      expect(live.shown()).toBe(2);
      expect(live.said('gap')).toEqual([
        'no mock answers GET https://drawn.test/first',
        'no mock answers GET https://drawn.test/second',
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

  it('draws again on an edit of a file its scene imports', async () => {
    const server = await devServer();
    const scenes = APP_SCENES.replace("name: 'Ada'", 'name: who');
    const cwd = await project({
      'sherlo.config.json': JSON.stringify({ web: { devServer: server.url } }),
      'who.ts': `export const who = 'Ada';`,
      'App.scenes.ts': "import { who } from './who';\n" + scenes,
    });
    const live = await open(cwd, 'app--signed-in');
    expect(live.shown()).toBe(1);

    await edit(cwd, 'who.ts', `export const who = 'Bo';`, () => expect(live.shown()).toBe(2));
    expect(server.asked).toContain('GET /seen?fake|who=me|1|Bo|Plum');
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
const mocks = [mockRequest({ url: 'https://other.test/frame', headers, body })];
const ready = { text: 'Kept 0,0,0', requestsIdle: false };
const open = { html: ${JSON.stringify(page)} };
export default scenes({ scenes: { Own: { open, mocks, ready } } });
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
