import { createSocket, type Socket } from 'node:dgram';
import { writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:net';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { drawWebScene } from '../drawWebScene.js';
import { browser, drawRig, siteDir } from './fixtures/drawRig.js';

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

drawRig(PAGE);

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

it('tells every request no mock answered once, with no query value', async () => {
  await writeFile(
    join(siteDir, 'many.html'),
    `<script>
      fetch('/api/items?key=s3cr3t');
      fetch('/api/items?key=other');
      fetch('https://user:s3cr3t@api.test/me?token=s3cr3t#part=s3cr3t').catch(() => {});
      fetch('https://api.test/me', { method: 'DELETE' }).catch(() => {});
      new WebSocket('wss://live.test/feed?key=s3cr3t');
      throw new Error('fetch failed: https://api.test/x?token=s3cr3t');
    </script>`
  );
  const scene = { id: 'many', name: 'Path/Many', open: '/many', given: [], play: [], ready: 'x' };
  const drawn = await drawWebScene(browser, { siteDir, scene, target: 'desktop' });
  const { error, unmocked, pageErrors } = drawn;
  expect(pageErrors).toContain('fetch failed: https://api.test/x?token=hidden');
  expect(error?.kind).toBe('unmocked-request');
  expect(JSON.stringify(unmocked)).not.toContain('s3cr3t');
  expect(unmocked).toContainEqual({ method: 'GET', address: '/api/items?key=hidden' });
  expect(unmocked).toContainEqual({ method: 'DELETE', address: 'https://api.test/me' });
  expect(unmocked.filter(({ address }) => address.startsWith('/api/items'))).toHaveLength(1);
  expect(unmocked.map(({ method }) => method)).toContain('WS');
});
