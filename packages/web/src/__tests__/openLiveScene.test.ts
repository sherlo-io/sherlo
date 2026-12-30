import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { type LiveScene, type LiveSceneNews, openLiveScene } from '../openLiveScene.js';

const projects: string[] = [];
const servers: Server[] = [];
const opened: Extract<LiveScene, { kind: 'opened' }>[] = [];
afterAll(async () => {
  await Promise.all(opened.map((scene) => scene.close()));
  for (const server of servers) server.close().closeAllConnections();
  await Promise.all(projects.map((root) => rm(root, { recursive: true, force: true })));
});

const write = async (root: string, path: string, content: string): Promise<void> => {
  await mkdir(dirname(join(root, path)), { recursive: true });
  await writeFile(join(root, path), content);
};

/** A project that takes the built package, as an installed one does. */
async function project(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'sherlo-live-'));
  projects.push(root);
  const all = { 'package.json': '{ "name": "live-project" }', ...files };
  for (const [path, content] of Object.entries(all)) await write(root, path, content);
  await mkdir(join(root, 'node_modules/@sherlo'), { recursive: true });
  await symlink(
    fileURLToPath(new URL('../..', import.meta.url)),
    join(root, 'node_modules/@sherlo/web')
  );
  return root;
}

async function open(cwd: string, sceneId: string) {
  const news: LiveSceneNews[] = [];
  const scene = await openLiveScene({
    cwd,
    sceneId,
    tell: (each) => news.push(each),
    headless: true,
  });
  if (scene.kind === 'opened') opened.push(scene);
  const shown = () => news.filter((each) => each.kind === 'shown').length;
  const said = (kind: 'gap' | 'problem') =>
    news.flatMap((each) => (each.kind === kind ? [each.message] : []));
  return { scene, shown, said };
}

const until = (check: () => void) => vi.waitFor(check, { timeout: 3_000, interval: 25 });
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
    if ((await (await fetch('/reload')).text()) === 'yes') location.reload();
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
  const state = { reload: false };
  const server = createServer((request, response) => {
    asked.push(`${request.method} ${decodeURIComponent(request.url!)}`);
    if (request.url === '/reload') {
      response.end(state.reload ? 'yes' : 'no');
      state.reload = false;
    } else {
      response.setHeader('content-type', 'text/html');
      response.end(APP);
    }
  });
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { url, asked, state };
}

describe.concurrent('a scene held open', () => {
  it('runs on the dev server, tells each gap once and plays again after a reload', async () => {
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
    expect(live.said('gap')).toEqual([
      `no mock answers POST ${server.url}/api/save`,
      'no mock answers GET https://other.test/x',
    ]);
    expect(server.asked.filter((each) => each.startsWith('POST'))).toEqual([]);

    server.state.reload = true;
    await until(() => expect(live.shown()).toBe(2));
    expect(seen()[1]).toBe('GET /seen?fake|who=me|1|Ada|Plum');
    expect(live.said('gap')).toHaveLength(2);
  });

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

    await write(cwd, 'words.ts', `export const words = () => 'second';`);
    await until(() => {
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
    await write(cwd, 'words.ts', broken);
    await until(() =>
      expect(live.said('problem')).toContain('Scene Page/Words did not give its page: boom')
    );
    expect(live.shown()).toBe(2);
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

it('leaves no watch behind once closed', async () => {
  const cwd = await project({
    'Page.scenes.ts': `import { scenes } from '@sherlo/web/scenes';
const ready = { text: 'Plain', requestsIdle: false };
export default scenes({ scenes: { Plain: { open: { html: '<h1>Plain</h1>' }, ready } } });
`,
  });
  const resources = (): string[] => (process as any).getActiveResourcesInfo();
  const watches = () => resources().filter((each) => /FSEvent/.test(each)).length;
  await Promise.all(opened.map((scene) => scene.close()));
  // A closed watch is still counted for a moment.
  let before: number;
  do {
    before = watches();
    await pause(200);
  } while (watches() !== before);
  const live = await open(cwd, 'page--plain');
  if (live.scene.kind !== 'opened') throw new Error(live.scene.message);
  expect(watches()).toBeGreaterThan(before);
  await live.scene.close();
  await expect(live.scene.closed).resolves.toBeUndefined();
  await until(() => expect(watches()).toBe(before));
});
