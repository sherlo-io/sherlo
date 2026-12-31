/**
 * `sherlo open` on a web project, with a pretend `@sherlo/web` in the project: what the page is
 * told, the lines the command prints, how each ending exits, and that the scenes are closed whatever
 * ends the command. The server is the real one; the page it serves and the browser are stand-ins.
 */
import fs from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { openOutsideWorld, type OutsideWorld } from '../../../__tests__/outsideWorld';
import {
  forgetScenesFlag,
  installBrowser,
  installLocalServer,
  liveLocalServer,
  WEB_PACKAGE_INSTALL_LINE,
} from '../../../seams';
import { decideScenesBeforeCommands, openSceneOptions } from '../../shared/sceneOptions';
import open from '..';

const PRETEND_PACKAGE = `
import fs from 'fs';

export const openSceneStream = async ({ cwd, sceneId, tell, signal }) => {
  if (sceneId === 'cart--slow') {
    setTimeout(() => process.emit('SIGTERM'));
    await new Promise((resolve) => signal.addEventListener('abort', resolve));
    fs.writeFileSync(cwd + '/closed', String(sceneId));
    return { kind: 'cannot-open', message: 'Stopped before the scene opened' };
  }
  if (sceneId === 'cart--gone') return { kind: 'no-such-scene', message: 'No scene cart--gone' };

  const scenes = { type: 'scenes', list: [{ id: 'cart--full', name: 'Full', screen: 'Cart' }] };
  const shown = (message) => ({ type: 'state', state: 'shown', message });
  const gap = { type: 'gap', method: 'GET', address: '/cart', message: 'No mock: GET /cart' };
  tell(scenes);
  if (sceneId) {
    tell({ type: 'state', state: 'loading' });
    tell(gap);
    tell(shown('2 views match text "Buy"'));
  }

  const heard = [];
  const receive = (input) => {
    heard.push(input.type);
    fs.writeFileSync(cwd + '/heard', heard.join(' '));
    tell(gap);
    tell(shown('3 views match text "Buy"'));
    tell({ type: 'state', state: 'problem', message: 'tap "Buy" found nothing' });
    process.emit('SIGINT');
  };
  const join = () => {
    tell(scenes);
    if (sceneId) tell(shown('2 views match text "Buy"'));
  };
  const close = async () => fs.writeFileSync(cwd + '/closed', String(sceneId));
  return { kind: 'opened', receive, join, close };
};
`;

const BROWSER = {
  browser: 'chromium',
  browserVersion: '1',
  screenWidth: 390,
  screenHeight: 844,
  scale: 2,
};

let world: OutsideWorld;
let undo: (() => void)[];

beforeEach(async () => {
  world = await openOutsideWorld();
  undo = [];
  forgetScenesFlag();
  world.savedLogins({ [world.service.url]: { token: 'token', email: 'team@sherlo.io' } });
  world.service.answer('listTeams', [{ id: 'k3j9x2ab', featureFlags: { webApps: true } }]);
});

afterEach(async () => {
  for (const restore of undo) restore();
  forgetScenesFlag();
  await world.close();
});

function webProject(packageCode = PRETEND_PACKAGE): string {
  const root = world.project({
    'package.json': { name: 'shop', dependencies: { '@sherlo/web': '*' } },
    'sherlo.config.json': { projectId: 'k3j9x2ab/4' },
    'node_modules/@sherlo/web/package.json': JSON.stringify({
      type: 'module',
      exports: { '.': { default: './index.js' } },
    }),
    'node_modules/@sherlo/web/index.js': packageCode,
    '.sherlo/captures/2026-11-01T09-00-00.000Z_cart--full/record.json': {
      kind: 'scene',
      web: true,
      sceneId: 'cart--full',
    },
    '.sherlo/captures/2026-11-01T09-00-00.000Z_cart--full/screen.png': 'the picture',
    '.sherlo/captures/2026-11-01T09-00-00.000Z_cart--full/device.json': BROWSER,
    'page/index.html': '<title>Review</title>',
  });
  undo.push(
    installLocalServer({
      ...liveLocalServer,
      pageFolder: () => path.join(root, 'page'),
      watched: () => true,
    })
  );
  return root;
}

/** The person's browser: a page that connects, sends one input and hears until the server ends. */
function page(): { addresses: string[]; heard: any[] } {
  const seen = { addresses: [] as string[], heard: [] as any[] };
  undo.push(
    installBrowser({
      open: async (address) => {
        seen.addresses.push(address);
        const { host, origin, hash } = new URL(address);
        const socket = new WebSocket(`ws://${host}/live?${hash.slice(1)}`, { origin });
        socket.on('message', (data) => {
          seen.heard.push(JSON.parse(String(data)));
          // Once the page is told what it missed, the person does one thing.
          if (seen.heard.length === 1) socket.send(JSON.stringify({ type: 'restart' }));
        });
        await new Promise((resolve) => socket.on('close', resolve));
        return true;
      },
    })
  );
  return seen;
}

const read = (root: string, file: string) => fs.readFileSync(path.join(root, file), 'utf8');

describe('sherlo open on a web project', () => {
  it('puts a picture in the default look first, and names the look of another', async () => {
    const root = webProject();
    const dark = path.join(root, '.sherlo/captures/2026-11-02T09-00-00.000Z_cart--full_dark');
    fs.mkdirSync(dark);
    const record = { kind: 'scene', web: true, sceneId: 'cart--full', theme: 'dark' };
    fs.writeFileSync(path.join(dark, 'record.json'), JSON.stringify(record));
    fs.writeFileSync(path.join(dark, 'device.json'), JSON.stringify({ ...BROWSER, theme: 'dark' }));
    fs.writeFileSync(path.join(dark, 'screen.png'), 'the dark picture');
    const seen = page();

    await world.run(() => open({ scene: 'cart--full' }));

    expect(seen.heard[0].list[0].pictures).toEqual([
      { target: 'mobile', url: expect.stringContaining('2026-11-01') },
      { target: 'mobile', theme: 'dark', url: expect.stringContaining('2026-11-02') },
    ]);
  });

  it('names the reader of a picture of what a command printed', async () => {
    const root = webProject();
    const agent = path.join(root, '.sherlo/captures/2026-11-02T09-00-00.000Z_cart--full_agent');
    fs.mkdirSync(agent);
    const record = { kind: 'scene', web: true, sceneId: 'cart--full', target: 'agent' };
    fs.writeFileSync(path.join(agent, 'record.json'), JSON.stringify(record));
    fs.writeFileSync(
      path.join(agent, 'device.json'),
      JSON.stringify({ ...BROWSER, screenWidth: 880, screenHeight: 560 })
    );
    fs.writeFileSync(path.join(agent, 'screen.png'), 'the printed text');
    const seen = page();

    await world.run(() => open({ scene: 'cart--full' }));

    expect(seen.heard[0].list[0].pictures).toContainEqual({
      target: 'agent',
      url: expect.stringContaining('2026-11-02'),
    });
  });

  it('serves the page, passes both sides on and prints each thing until it is stopped', async () => {
    const root = webProject();
    const seen = page();

    const run = await world.run(() => open({ scene: 'cart--full' }));

    expect(run.exitCode).toBe(130);
    expect(seen.addresses[0]).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/#token=[0-9a-f]{32}$/);
    expect(run.output).toContain(`cart--full is open in the browser at ${seen.addresses[0]}`);
    expect(seen.heard[0]).toEqual({
      type: 'scenes',
      project: 'shop',
      list: [
        {
          id: 'cart--full',
          name: 'Full',
          screen: 'Cart',
          pictures: [
            {
              target: 'mobile',
              url: 'data/pictures/2026-11-01T09-00-00.000Z_cart--full.png',
            },
          ],
        },
      ],
    });
    expect(read(root, 'heard')).toBe('restart');
    const said = [
      '2 views match text "Buy"',
      'drawn again',
      '3 views match text "Buy"',
      'tap "Buy" found nothing',
    ].map((words) => run.output.indexOf(words));
    expect(said).not.toContain(-1);
    expect(said).toEqual([...said].sort((a, b) => a - b));
    expect(run.output.split('drawn again')).toHaveLength(2);
    expect(run.output.split('No mock: GET /cart')).toHaveLength(2);
    expect(read(root, 'closed')).toBe('cart--full');
  });

  it('shows all scenes when none is named', async () => {
    const root = webProject();
    const seen = page();

    const run = await world.run(() => open({}));

    expect(run.output).toContain(`Your scenes are open in the browser at ${seen.addresses[0]}`);
    expect(read(root, 'closed')).toBe('undefined');
  });

  it('stays while the page is open when nobody watches, and ends once it is closed', async () => {
    const root = webProject();
    const isClosed = () => fs.existsSync(path.join(root, 'closed'));
    const nextTurn = () => new Promise((resolve) => setImmediate(resolve));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let wasOpenAfterAnHour = false;
    let hasEnded = false;
    undo.push(
      () => vi.useRealTimers(),
      installLocalServer({
        ...liveLocalServer,
        pageFolder: () => path.join(root, 'page'),
        watched: () => false,
      }),
      installBrowser({
        open: async (address) => {
          const { host, origin, hash } = new URL(address);
          const socket = new WebSocket(`ws://${host}/live?${hash.slice(1)}`, { origin });
          socket.once('message', async () => {
            vi.advanceTimersByTime(60 * 60_000);
            await nextTurn();
            wasOpenAfterAnHour = !isClosed();
            socket.close();
            while (!hasEnded) {
              vi.advanceTimersByTime(1_000);
              await nextTurn();
            }
          });
          return true;
        },
      })
    );

    const run = await world.run(() => open({ scene: 'cart--full' }));
    hasEnded = true;

    expect(run.exitCode).toBe(0);
    expect(wasOpenAfterAnHour).toBe(true);
    expect(isClosed()).toBe(true);
  });

  it('ends after a minute when nobody watches and no page ever opens', async () => {
    const root = webProject();
    const isClosed = () => fs.existsSync(path.join(root, 'closed'));
    const nextTurn = () => new Promise((resolve) => setImmediate(resolve));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let wasOpenBeforeTheMinute = false;
    undo.push(
      () => vi.useRealTimers(),
      installLocalServer({
        ...liveLocalServer,
        pageFolder: () => path.join(root, 'page'),
        watched: () => false,
      }),
      installBrowser({
        open: async () => {
          vi.advanceTimersByTime(59_000);
          await nextTurn();
          wasOpenBeforeTheMinute = !isClosed();
          vi.advanceTimersByTime(1_000);
          return true;
        },
      })
    );

    const run = await world.run(() => open({ scene: 'cart--full' }));

    expect(run.exitCode).toBe(0);
    expect(wasOpenBeforeTheMinute).toBe(true);
    expect(isClosed()).toBe(true);
  });

  it('says so when the browser does not open, and serves on until stopped', async () => {
    webProject();
    undo.push(
      installBrowser({
        open: async () => {
          setTimeout(() => process.emit('SIGINT', 'SIGINT'));
          return false;
        },
      })
    );

    const run = await world.run(() => open({ scene: 'cart--full' }));

    expect(run.exitCode).toBe(130);
    expect(run.output).toContain('The browser did not open');
  });

  it('stops a scene still opening, and prints no refusal of it', async () => {
    const root = webProject();

    const run = await world.run(() => open({ scene: 'cart--slow' }));

    expect(run.exitCode).toBe(143);
    expect(run.output).not.toContain('Stopped before');
    expect(read(root, 'closed')).toBe('cart--slow');
  });

  it("ends on a block with the package's reason when the named scene cannot be shown", async () => {
    webProject();

    const run = await world.run(() => open({ scene: 'cart--gone' }));

    expect(run.exitCode).toBe(1);
    expect(run.output.split('No scene cart--gone')).toHaveLength(2);
  });

  it('asks to update a package too old to open a scene', async () => {
    webProject('export const listScenes = async () => [];');

    const run = await world.run(() => open({ scene: 'cart--full' }));

    expect(run.error?.message).toContain('too old to open a scene');
    expect(run.error?.message).toContain(WEB_PACKAGE_INSTALL_LINE);
  });

  it('shows the captures when none is named and the package is too old to open a scene', async () => {
    webProject('export const listScenes = async () => [];');
    const opened: string[] = [];
    undo.push(
      installBrowser({
        open: async (address) => {
          opened.push(address);
          setTimeout(() => process.emit('SIGINT', 'SIGINT'));
          return true;
        },
      })
    );

    const run = await world.run(() => open({}));

    expect(run.error).toBeUndefined();
    expect(run.output).toContain(opened[0]);
    expect(run.output).toContain('1 captured');
    expect(run.output).not.toContain('Your scenes are open');
  });

  it('says how to install a package that is listed and not installed', async () => {
    world.project({
      'package.json': { dependencies: { '@sherlo/web': '*' } },
      'sherlo.config.json': { projectId: 'k3j9x2ab/4' },
    });

    const run = await world.run(() => open({ scene: 'cart--full' }));

    expect(run.error?.message).toContain('could not be loaded from this project');
    expect(run.error?.message).toContain(WEB_PACKAGE_INSTALL_LINE);
  });

  it('installs the published package under the name it is imported by', () => {
    expect(WEB_PACKAGE_INSTALL_LINE).toBe(
      'npm install --save-dev @sherlo/web@npm:@sherlo-io/web@dev'
    );
  });

  it('asks for a scene when given a story', async () => {
    webProject();

    const run = await world.run(() => open({ story: 'cart--full' }));

    expect(run.error?.message).toContain(
      'no stories to open with `--story`: name a scene with `--scene <id>`'
    );
    expect(run.error?.message).toContain('npx sherlo capture --list');
  });

  it.each([
    ['--wait', { wait: true }],
    ['--port', { port: '8082' }],
    ['--timeout', { timeout: '5' }],
  ])('refuses %s, which is about an app', async (option, passed) => {
    const root = webProject();

    const run = await world.run(() => open({ scene: 'cart--full', ...passed }));

    expect(run.error?.message).toContain(`\`${option}\` does not apply to a run in a browser.`);
    expect(fs.existsSync(path.join(root, 'closed'))).toBe(false);
  });

  it('lists --scene for a web project of a team with scenes off', async () => {
    webProject();

    await world.run(() => decideScenesBeforeCommands(['open']));

    expect(openSceneOptions()).toEqual(['scene']);
  });
});
