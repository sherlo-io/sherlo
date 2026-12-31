/**
 * The review page: the server on this computer that shows kept pictures, and the browser opened on
 * a link. No real browser opens here: `BROWSER` names a small script.
 */
import fs from 'fs';
import http from 'http';
import net from 'net';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import {
  liveBrowser,
  openerCommand,
  liveLocalServer,
  posedLocalServer,
  type LiveChannel,
  type RunningServer,
  type Site,
} from '..';

let folder: string;
let running: RunningServer | undefined;

beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-local-server-'));
  fs.mkdirSync(path.join(folder, 'page'));
  fs.writeFileSync(path.join(folder, 'page', 'index.html'), '<h1>review</h1>');
  fs.writeFileSync(path.join(folder, 'secret.txt'), 'outside');
  fs.writeFileSync(path.join(folder, 'secret.png'), 'outside');
  fs.mkdirSync(path.join(folder, 'captures', 'one'), { recursive: true });
  fs.writeFileSync(path.join(folder, 'captures', 'one', 'screen.png'), 'png-bytes');
  fs.writeFileSync(path.join(folder, 'captures', 'one', 'screen.inspector.json'), '{"root":1}');
  fs.writeFileSync(path.join(folder, 'captures', 'one', 'ended-on.png'), 'ended-bytes');
});

afterEach(async () => {
  vi.useRealTimers();
  running?.stop();
  await running?.stopped;
  running = undefined;
  vi.unstubAllEnvs();
  fs.rmSync(folder, { recursive: true, force: true });
});

describe('the local review page', () => {
  it('the page, the report and the kept pictures are served', async () => {
    await serve();

    expect(await get('/')).toEqual({ status: 200, body: '<h1>review</h1>' });
    expect(await get('/data/report.json')).toEqual({ status: 200, body: '{"captures":[]}' });
    expect(await get('/data/pictures/one.png')).toEqual({ status: 200, body: 'png-bytes' });
    expect(await get('/data/pictures/one.ended.png')).toEqual({ status: 200, body: 'ended-bytes' });
    expect(await get('/data/pictures/one.inspector.json')).toEqual({
      status: 200,
      body: '{"root":1}',
    });
  });

  it('a path outside the page folder is 404', async () => {
    await serve();

    for (const route of [
      '/..%2fsecret.txt',
      '/%2e%2e%2fsecret.txt',
      '/data/pictures/..%2f..%2fsecret.png',
      '/missing.js',
      '/data/pictures/no-such.png',
      '/data/pictures/no-such.inspector.json',
    ]) {
      expect((await get(route)).status, route).toBe(404);
    }
  });

  it('it listens on this computer only', async () => {
    await serve();
    expect(running!.address).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    const port = Number(new URL(running!.address).port);

    const otherAddresses = Object.values(os.networkInterfaces())
      .flatMap((addresses) => addresses ?? [])
      .filter((address) => address.family === 'IPv4' && !address.internal)
      .map((address) => address.address);

    for (const host of ['::1', '127.0.0.2', ...otherAddresses]) {
      expect(await connects(host, port), host).toBe(false);
    }

    running!.stop();
    await expect(running!.stopped).resolves.toBeUndefined();
  });

  it('it refuses a page of another site whose name points at this computer', async () => {
    await serve();

    const status = await new Promise((done, failed) => {
      const headers = { host: 'evil.test' };
      http
        .get(`${running!.address}/data/report.json`, { headers }, (response) => {
          response.resume();
          done(response.statusCode);
        })
        .on('error', failed);
    });

    expect(status).toBe(403);
  });

  it('it keeps answering after a failed report', async () => {
    let attempts = 0;
    await serve(() => {
      attempts += 1;
      if (attempts === 1) throw new Error('half-written');
      return { captures: [] };
    });

    expect((await get('/data/report.json')).status).toBe(503);
    expect((await get('/data/report.json')).status).toBe(200);
  });

  it('the page counts as opened on the second report read or after a minute', async () => {
    await serve();
    await get('/data/report.json');
    await get('/data/pictures/one.png');
    expect(await hasSettled(running!.opened)).toBe(false);
    await get('/data/report.json');
    expect(await hasSettled(running!.opened)).toBe(true);
    running!.stop();
    await running!.stopped;

    // A page that never reads the report.
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    await serve();
    vi.advanceTimersByTime(59_999);
    expect(await hasSettled(running!.opened)).toBe(false);
    vi.advanceTimersByTime(1);
    expect(await hasSettled(running!.opened)).toBe(true);
  });

  it('the live channel takes only its own page, one at a time', async () => {
    const heard: object[] = [];
    let left = () => {};
    const gone = new Promise<void>((done) => (left = done));
    const live: LiveChannel = {
      token: 'secret',
      joined: (send) => send({ type: 'scenes', list: [] }),
      heard: (message) => heard.push(message),
      left: () => left(),
    };
    running = await liveLocalServer.serve({ ...site(), live });
    const own = running.address;

    for (const [wrong, connection] of Object.entries({
      token: join('/live?token=other', { origin: own }),
      route: join('/?token=secret', { origin: own }),
      host: join('/live?token=secret', { origin: own, headers: { host: 'evil.example' } }),
      origin: join('/live?token=secret', { origin: 'http://evil.example' }),
      'no origin': join('/live?token=secret', {}),
    })) {
      expect(await connection.said, wrong).toEqual(['refused 403']);
    }

    const first = join('/live?token=secret', { origin: own });
    await first.told;
    const second = join('/live?token=secret', { origin: own });
    expect(await second.said).toEqual([
      {
        type: 'state',
        state: 'problem',
        message: expect.stringContaining('already open in another tab'),
      },
      expect.stringContaining('closed 1008 This page is already open'),
    ]);

    first.socket.send('not json');
    first.socket.send(JSON.stringify({ type: 'restart' }));
    first.socket.close();
    await gone;
    expect(heard).toEqual([{ type: 'restart' }]);

    // With the first gone, the next page is let in, and stopping the server drops it.
    const next = join('/live?token=secret', { origin: own });
    await next.told;
    running.stop();
    await running.stopped;
    expect((await next.said)[0]).toEqual({ type: 'scenes', list: [] });
  });

  it('a posed server answers on the pose port and refuses a pose that states none', async () => {
    const posed = posedLocalServer({ port: 4321 });
    expect((await posed.serve(site())).address).toBe('http://127.0.0.1:4321');
    expect(posed.refusals()).toEqual([]);
    expect(posed.watched()).toBe(true);
    expect(posedLocalServer({ port: 4321, watched: false }).watched()).toBe(false);

    const unposed = posedLocalServer(undefined);
    await unposed.serve(site());
    expect(unposed.refusals()).toHaveLength(1);
  });
});

describe.skipIf(process.platform === 'win32')('opening a link in the browser', () => {
  const link = 'https://app.sherlo.io/cli-login/lg7Qm2Xa';

  it('only a web link is opened, as one argument', async () => {
    const received = path.join(folder, 'received');
    browserThatRuns(`printf '%s|%s' "$#" "$1" > "${received}"`);

    for (const notAWebLink of [
      'file:///etc/passwd',
      'data:text/html,hello',
      'ftp://example.com/cli-login',
      'ms-settings:',
      '/cli-login/lg7Qm2Xa',
      '',
    ]) {
      await expect(liveBrowser.open(notAWebLink), notAWebLink).resolves.toBe(false);
    }
    expect(fs.existsSync(received)).toBe(false);

    // Characters a shell would act on stay part of the link, and what arrives is the parsed link.
    const rawLink = ` ${link}/a\tb?x=1&y=$(echo)|z;w`;
    await expect(liveBrowser.open(rawLink)).resolves.toBe(true);
    expect(fs.readFileSync(received, 'utf8')).toBe(`1|${new URL(rawLink).href}`);

    // With no BROWSER set, each platform's own opener gets the link whole, with no shell between.
    vi.stubEnv('BROWSER', '');
    expect(openerCommand(link, 'win32')).toEqual(['rundll32', 'url.dll,FileProtocolHandler', link]);
    expect(openerCommand(link, 'darwin')).toEqual(['open', link]);
    expect(openerCommand(link, 'linux')).toEqual(['xdg-open', link]);
  });

  it('a browser that fails or cannot start is reported as not opened', async () => {
    browserThatRuns('exit 3');
    await expect(liveBrowser.open(link)).resolves.toBe(false);

    vi.stubEnv('BROWSER', path.join(folder, 'no-such-browser'));
    await expect(liveBrowser.open(link)).resolves.toBe(false);
  });

  it('a browser that keeps running counts as opened and is not waited for', async () => {
    browserThatRuns('exec sleep 5');

    const startedAt = Date.now();
    await expect(liveBrowser.open(link)).resolves.toBe(true);
    expect(Date.now() - startedAt).toBeLessThan(3000);
  });
});

function site(report: Site['report'] = () => ({ captures: [] })): Site {
  return {
    pageFolder: path.join(folder, 'page'),
    capturesFolder: path.join(folder, 'captures'),
    report,
  };
}

async function serve(report?: Site['report']): Promise<void> {
  running = await liveLocalServer.serve(site(report));
}

async function get(route: string): Promise<{ status: number; body: string }> {
  const response = await fetch(`${running!.address}${route}`);
  return { status: response.status, body: await response.text() };
}

/** A page on the live channel: what it was told and how it ended. */
function join(route: string, options: { origin?: string; headers?: Record<string, string> }) {
  const socket = new WebSocket(`${running!.address.replace('http', 'ws')}${route}`, options);
  const heard: unknown[] = [];
  const told = new Promise<void>((done) => socket.once('message', () => done()));
  const said = new Promise<unknown[]>((done) => {
    socket.on('message', (data) => heard.push(JSON.parse(String(data))));
    socket.on('unexpected-response', (request, response) => {
      request.destroy();
      done([`refused ${response.statusCode}`]);
    });
    socket.on('error', () => {});
    socket.on('close', (code, reason) => done([...heard, `closed ${code} ${reason}`]));
  });
  return { socket, told, said };
}

/** Whether something accepts a connection at this address. */
function connects(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    const answer = (connected: boolean) => {
      socket.destroy();
      resolve(connected);
    };
    socket.setTimeout(300, () => answer(false));
    socket.on('connect', () => answer(true));
    socket.on('error', () => answer(false));
  });
}

/** Whether `promise` has settled by the time the event loop turns once. */
function hasSettled(promise: Promise<void>): Promise<boolean> {
  return Promise.race([
    promise.then(() => true),
    new Promise<boolean>((answer) => setImmediate(() => answer(false))),
  ]);
}

/** Point `BROWSER` at a shell script with this body. */
function browserThatRuns(scriptBody: string): void {
  const scriptPath = path.join(folder, 'browser.sh');
  fs.writeFileSync(scriptPath, `#!/bin/sh\n${scriptBody}\n`, { mode: 0o755 });
  vi.stubEnv('BROWSER', scriptPath);
}
