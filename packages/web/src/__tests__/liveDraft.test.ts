import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { type Draft, sceneDrafts } from '../liveDraft.js';
import { project, write } from './liveProject.js';

const SCENES = `import { mockRequest, scenes } from '@sherlo/web/scenes';
import { name } from './name';
const json = { name, id: Math.random(), at: performance.now() };
export default scenes({
  scenes: { Home: { open: '/home', given: [mockRequest({ url: '/me' }, { body: json })], ready: 'home' } },
});
`;

const config = (web: object) => JSON.stringify({ web });

describe.each(['commonjs', 'module'])('a draft in a %s project', (type) => {
  it('keeps the time and the random values while the files of the scene are the same', async () => {
    const root = await project({
      'package.json': JSON.stringify({ type }),
      'sherlo.config.json': config({ devServer: 'http://localhost:3000' }),
      'name.ts': `export const name = 'Ada';`,
      'Home.scenes.ts': SCENES,
    });
    const draft = sceneDrafts(root, 'home--home');
    const given = async () => ((await draft()) as Draft).given;
    // What was written just before the first draft may still count as changed.
    await given();
    const first = await given();
    expect(first).toHaveLength(1);

    await write(root, 'App.tsx', 'export {};');
    expect(await given()).toEqual(first);

    await write(root, 'name.ts', `export const name = 'Bo';`);
    expect(await given()).not.toEqual(first);
  });

  it('takes the scene again once a file it reads by itself is another', async () => {
    const root = await project({
      'package.json': JSON.stringify({ type }),
      'sherlo.config.json': config({ devServer: 'http://localhost:3000' }),
      'app.css': 'h1 { color: red }',
    });
    const css = JSON.stringify(join(root, 'app.css'));
    await write(
      root,
      'Home.scenes.ts',
      `import { readFileSync } from 'node:fs';
import { mockRequest, scenes } from '@sherlo/web/scenes';
const json = { css: readFileSync(${css}, 'utf8'), at: performance.now() };
export default scenes({
  scenes: { Home: { open: '/home', given: [mockRequest({ url: '/me' }, { body: json })], ready: 'home' } },
});
`
    );
    const draft = sceneDrafts(root, 'home--home');
    const given = async () => ((await draft()) as Draft).given;
    await given();
    const first = await given();
    expect(await given()).toEqual(first);

    // As long as before: only a value of it differs.
    await write(root, 'app.css', 'h1 { color: tan }');
    const second = await given();
    expect(second).not.toEqual(first);
    // The new scene itself may count as changed once more, as above.
    const third = await given();
    expect(await given()).toEqual(third);
  });

  it('takes the scene again once a file it only looks for is there', async () => {
    const root = await project({
      'package.json': JSON.stringify({ type }),
      'sherlo.config.json': config({ devServer: 'http://localhost:3000' }),
    });
    const at = (path: string) => JSON.stringify(join(root, path));
    await write(
      root,
      'Home.scenes.ts',
      `import { existsSync, statSync } from 'node:fs';
import { mockRequest, scenes } from '@sherlo/web/scenes';
const json = {
  own: existsSync(${at('own.json')}),
  other: statSync(${at('other.json')}, { throwIfNoEntry: false }) !== undefined,
  at: performance.now(),
};
export default scenes({
  scenes: { Home: { open: '/home', given: [mockRequest({ url: '/me' }, { body: json })], ready: 'home' } },
});
`
    );
    const draft = sceneDrafts(root, 'home--home');
    const given = async () => ((await draft()) as Draft).given;
    await given();
    let kept = await given();
    expect(await given()).toEqual(kept);

    for (const file of ['own.json', 'other.json']) {
      await write(root, file, '{}');
      expect(await given()).not.toEqual(kept);
      kept = await given();
      expect(await given()).toEqual(kept);
    }
  });
});

// Values that differ between loads in ways two loads right after each other need not show.
const VARYING = `import { randomBytes, randomInt } from 'node:crypto';
import { mockRequest, scenes } from '@sherlo/web/scenes';
const json = {
  exp: Math.floor(Date.now() / 1000) + 3600,
  token: randomBytes(24).toString('base64'),
  name: Array.from({ length: randomInt(1, 4) }, () => 'Ada').join(' '),
};
export default scenes({
  scenes: { Home: { open: '/home', given: [mockRequest({ url: '/me' }, { body: json })], ready: 'home' } },
});
`;

it('keeps a time in seconds and random texts, loaded more than a second apart', async () => {
  const root = await project({
    'sherlo.config.json': config({ devServer: 'http://localhost:3000' }),
    'Home.scenes.ts': VARYING,
  });
  let now = Date.now() + 1000;
  const clock = vi.spyOn(Date, 'now').mockImplementation(() => now);
  const draft = sceneDrafts(root, 'home--home');
  const given = async () => ((await draft()) as Draft).given;
  const first = await given();
  for (const file of ['App.tsx', 'Menu.tsx', 'api.ts']) {
    now += 1100;
    await write(root, file, 'export {};');
    expect(await given()).toEqual(first);
  }
  clock.mockRestore();
});

it('takes the scene again once a folder it lists or a file it looked for is another', async () => {
  const root = await project({
    'package.json': JSON.stringify({ type: 'module' }),
    'sherlo.config.json': config({ devServer: 'http://localhost:3000' }),
    'users/ada.json': '"Ada"',
    'teams/core.json': '"Core"',
  });
  const at = (path: string) => JSON.stringify(join(root, path));
  await write(
    root,
    'Home.scenes.ts',
    `import { readdir as listed } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { mockRequest, scenes } from '@sherlo/web/scenes';
const users = await readdir(${at('users')});
const own = await readFile(${at('own.json')}, 'utf8').catch(() => 'none');
const teams = await promisify(listed)(${at('teams')});
const json = { users, own, teams, at: performance.now() };
export default scenes({
  scenes: { Home: { open: '/home', given: [mockRequest({ url: '/me' }, { body: json })], ready: 'home' } },
});
`
  );
  const draft = sceneDrafts(root, 'home--home');
  const given = async () => ((await draft()) as Draft).given;
  await given();
  let kept = await given();
  expect(await given()).toEqual(kept);

  for (const file of ['users/bo.json', 'own.json', 'teams/web.json']) {
    await write(root, file, '"Bo"');
    expect(await given()).not.toEqual(kept);
    // What was written just before a draft may still count as changed.
    kept = await given();
    expect(await given()).toEqual(kept);
  }
});

it('takes the scene again once a folder within one it lists, or a file it only asks about, is another', async () => {
  const root = await project({
    'package.json': JSON.stringify({ type: 'module' }),
    'sherlo.config.json': config({ devServer: 'http://localhost:3000' }),
    'users/new/ada.json': '"Ada"',
    'teams/core.json': '"Core"',
  });
  const at = (path: string) => JSON.stringify(join(root, path));
  await write(
    root,
    'Home.scenes.ts',
    `import { lstatSync, opendirSync, readdirSync } from 'node:fs';
import { access, stat } from 'node:fs/promises';
import { mockRequest, scenes } from '@sherlo/web/scenes';
const users = readdirSync(${at('users')}, { recursive: true });
const teams = opendirSync(${at('teams')});
const names = [teams.readSync()?.name, teams.readSync()?.name];
teams.closeSync();
const isThere = (asked) => asked.then(() => true, () => false);
const asked = [await isThere(access(${at('one.json')})), await isThere(stat(${at('two.json')}))];
const linked = lstatSync(${at('three.json')}, { throwIfNoEntry: false }) !== undefined;
const json = { users, names, asked, linked, at: performance.now() };
export default scenes({
  scenes: { Home: { open: '/home', given: [mockRequest({ url: '/me' }, { body: json })], ready: 'home' } },
});
`
  );
  const draft = sceneDrafts(root, 'home--home');
  const given = async () => ((await draft()) as Draft).given;
  await given();
  let kept = await given();
  expect(await given()).toEqual(kept);

  for (const file of [
    'users/new/bo.json',
    'teams/web.json',
    'one.json',
    'two.json',
    'three.json',
  ]) {
    await write(root, file, '"Bo"');
    expect(await given()).not.toEqual(kept);
    // What was written just before a draft may still count as changed.
    kept = await given();
    expect(await given()).toEqual(kept);
  }
});

it('takes the scene again once a file it reads through a stream or a handle is another', async () => {
  const root = await project({
    'package.json': JSON.stringify({ type: 'module' }),
    'sherlo.config.json': config({ devServer: 'http://localhost:3000' }),
    'streamed.txt': 'Ada',
    'handled.txt': 'Ada',
    'opened.txt': 'Ada',
  });
  const at = (path: string) => JSON.stringify(join(root, path));
  await write(
    root,
    'Home.scenes.ts',
    `import { closeSync, createReadStream, createWriteStream, openSync, readFileSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { finished } from 'node:stream/promises';
import { mockRequest, scenes } from '@sherlo/web/scenes';
let streamed = '';
for await (const part of createReadStream(${at('streamed.txt')}, 'utf8')) streamed += part;
const handle = await open(${at('handled.txt')});
const handled = await handle.readFile('utf8');
await handle.close();
const descriptor = openSync(${at('opened.txt')}, 'r');
const opened = readFileSync(descriptor, 'utf8');
closeSync(descriptor);
// Written anew at each load: taken for a read, it would never let the scene be kept.
await finished(createWriteStream(${at('log.txt')}).end(String(performance.now())));
const json = { streamed, handled, opened, at: performance.now() };
export default scenes({
  scenes: { Home: { open: '/home', given: [mockRequest({ url: '/me' }, { body: json })], ready: 'home' } },
});
`
  );
  const draft = sceneDrafts(root, 'home--home');
  const given = async () => ((await draft()) as Draft).given;
  await given();
  let kept = await given();
  expect(await given()).toEqual(kept);
  expect(draft.dependsOn(join(root, 'log.txt'))).toBe(false);

  for (const file of ['streamed.txt', 'handled.txt', 'opened.txt']) {
    expect.soft(draft.dependsOn(join(root, file)), file).toBe(true);
    await write(root, file, 'Bo');
    expect.soft(await given(), file).not.toEqual(kept);
    // What was written just before a draft may still count as changed.
    kept = await given();
    expect(await given()).toEqual(kept);
  }
});

it('draws a page of its own with the given list of the same load', async () => {
  const root = await project({
    'Home.scenes.ts': `import { mockRequest, scenes } from '@sherlo/web/scenes';
const id = String(Math.random());
const given = [mockRequest({ url: '/users/' + id }, { body: {} })];
export default scenes({ scenes: { Home: { open: { html: () => id }, given, ready: 'home' } } });
`,
  });
  const draft = sceneDrafts(root, 'home--home');
  for (let load = 0; load < 3; load += 1) {
    const { html, given } = (await draft()) as Draft;
    expect(JSON.stringify(given)).toContain(html);
  }
});

it('refuses an address without its scheme, and says how it is written', async () => {
  const root = await project({
    'name.ts': `export const name = 'Ada';`,
    'Home.scenes.ts': SCENES,
  });
  const messageWith = async (web: object): Promise<unknown> => {
    await write(root, 'sherlo.config.json', config(web));
    return sceneDrafts(root, 'home--home')();
  };
  const devServer = 'http://localhost:3000';
  expect(await messageWith({ devServer, hotReload: 'localhost:24678' })).toEqual({
    kind: 'cannot-open',
    message:
      'web.hotReload in sherlo.config.json is "localhost:24678": write the whole address, as "ws://localhost:24678"',
  });
  expect(await messageWith({ devServer: 'localhost:3000' })).toEqual({
    kind: 'cannot-open',
    message:
      'web.devServer in sherlo.config.json is "localhost:3000": write the whole address, as "http://localhost:3000"',
  });
  expect(await messageWith({ devServer, hotReload: 'ws://localhost:24678' })).toMatchObject({
    hotReload: 'ws://localhost:24678',
  });
});
