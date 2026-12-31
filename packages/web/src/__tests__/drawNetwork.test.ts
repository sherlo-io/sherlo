import { createSocket, type Socket } from 'node:dgram';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Browser, chromium } from 'playwright-core';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { drawWebScene } from '../drawWebScene.js';

// One road a scene, each with a port of its own, so what arrives names the road that let it out.
const PAGE = `<!doctype html><p id="said">trying</p><script>
const query = new URLSearchParams(location.search);
const port = query.get('port');
const http = 'http://127.0.0.1:' + port + '/';
const ws = 'ws://127.0.0.1:' + port + '/';
const inWorker = (code) => new Worker(URL.createObjectURL(new Blob([code])));
const newFrame = () => document.body.appendChild(document.createElement('iframe')).contentWindow;
const webRtc = async (owner, server) => {
  const connection = new owner.RTCPeerConnection({ iceServers: [server] });
  connection.createDataChannel('out');
  await connection.setLocalDescription(await connection.createOffer());
};
const stun = { urls: 'stun:127.0.0.1:' + port };
const turn = { urls: 'turn:127.0.0.1:' + port + '?transport=tcp', username: 'a', credential: 'b' };
const roads = {
  fetch: () => fetch(http),
  workerFetch: () => inWorker('fetch("' + http + '")'),
  socket: () => new WebSocket(ws),
  frameSocket: () => new (newFrame().WebSocket)(ws),
  workerSocket: () => inWorker('new WebSocket("' + ws + '")'),
  sharedWorkerSocket: () =>
    new SharedWorker(URL.createObjectURL(new Blob(['new WebSocket("' + ws + '")']))),
  stun: () => webRtc(window, stun),
  turn: () => webRtc(window, turn),
  frameStun: () => webRtc(newFrame(), stun),
  frameTurn: () => webRtc(newFrame(), turn),
  webTransport: () => new WebTransport('https://127.0.0.1:' + port + '/'),
  preconnect: () => {
    const link = Object.assign(document.createElement('link'), { rel: 'preconnect', href: http });
    document.head.append(link);
  },
};
Promise.resolve().then(roads[query.get('road')]).catch(() => {});
setTimeout(() => { said.dataset.testid = 'done'; }, 1000);
</script>`;

const ROADS = [
  'fetch',
  'workerFetch',
  'socket',
  'frameSocket',
  'workerSocket',
  'sharedWorkerSocket',
  'stun',
  'turn',
  'frameStun',
  'frameTurn',
  'webTransport',
  'preconnect',
];

let siteDir: string;
let browser: Browser;

beforeAll(async () => {
  siteDir = await mkdtemp(join(tmpdir(), 'draw-network-'));
  await writeFile(join(siteDir, 'index.html'), PAGE);
  browser = await chromium.launch();
});

afterAll(async () => {
  await browser.close();
  await rm(siteDir, { recursive: true, force: true });
});

/** A port on this machine that tells whether anything arrived, over TCP or UDP. */
async function listen(): Promise<{ port: number; reached: () => boolean; close: () => void }> {
  let arrived = false;
  const tcp: Server = createServer((socket) => {
    arrived = true;
    socket.destroy();
  });
  await new Promise<void>((done) => tcp.listen(0, '127.0.0.1', done));
  const { port } = tcp.address() as { port: number };
  const udp: Socket = createSocket('udp4');
  udp.on('message', () => (arrived = true));
  await new Promise<void>((done) => udp.bind(port, '127.0.0.1', done));
  return {
    port,
    reached: () => arrived,
    close: () => {
      tcp.close();
      udp.close();
    },
  };
}

it('lets nothing a drawn page does reach a server', async () => {
  const gotThrough = await Promise.all(
    ROADS.map(async (road) => {
      const server = await listen();
      try {
        const scene = {
          id: road,
          name: `Network/${road}`,
          open: `/index.html?road=${road}&port=${server.port}`,
          given: [],
          play: [],
          ready: 'done',
        };
        await drawWebScene(browser, { siteDir, scene, target: 'desktop' });
        return server.reached() ? road : undefined;
      } finally {
        server.close();
      }
    })
  );
  expect(gotThrough.filter(Boolean)).toEqual([]);
});

it('opens a route with no file on index.html, and still fails a fetch of one', async () => {
  const scene = { id: 'spa', name: 'Path/Spa', given: [], play: [] };
  const routed = await drawWebScene(browser, {
    siteDir,
    scene: { ...scene, open: '/inbox?road=none', ready: 'done' },
    target: 'desktop',
  });
  expect(routed.error).toBeUndefined();

  await writeFile(join(siteDir, 'asks.html'), `<script>fetch('/api/items')</script>`);
  const { error } = await drawWebScene(browser, {
    siteDir,
    scene: { ...scene, open: '/asks', ready: 'x' },
    target: 'desktop',
  });
  expect(error?.message).toBe(
    'no mock rule matches GET https://site.test/api/items. Add a mockRequest for it to the scene.'
  );
});

it('reads a page a scene makes itself as the text it is, with no charset named in it', async () => {
  await mkdir(join(siteDir, '__sherlo'));
  await writeFile(join(siteDir, '__sherlo/0.html'), '<h1>Zażółć gęślą</h1>');
  const scene = { id: 'own', name: 'Path/Own', open: '/__sherlo/0.html', given: [], play: [] };
  const { error } = await drawWebScene(browser, {
    siteDir,
    scene: { ...scene, ready: { text: 'Zażółć gęślą' } },
    target: 'desktop',
  });
  expect(error).toBeUndefined();
});

it('fails the scene, not the run, on a path no file can have', async () => {
  await writeFile(
    join(siteDir, 'odd.html'),
    `<script>fetch('/%00'); fetch('/${'a'.repeat(300)}/b')</script>`
  );
  const scene = { id: 'odd', name: 'Path/Odd', open: '/odd.html', given: [], play: [], ready: 'x' };
  const { error } = await drawWebScene(browser, { siteDir, scene, target: 'desktop' });
  expect(error?.kind).toBe('unmocked-request');
});
