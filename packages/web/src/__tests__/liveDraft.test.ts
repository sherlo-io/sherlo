import { describe, expect, it, vi } from 'vitest';
import { type Draft, sceneDrafts, watchDraft } from '../liveDraft.js';
import { project, write } from './liveProject.js';

const SCENES = `import { mockRequest, scenes } from '@sherlo/web/scenes';
import { name } from './name';
const json = { name, id: Math.random(), at: performance.now() };
export default scenes({
  scenes: { Home: { open: '/home', mocks: [mockRequest({ url: '/me', json })], ready: 'home' } },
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
    const mocks = async (steady: boolean) => ((await draft(steady)) as Draft).mocks;
    // What was written just before the first draft may still count as changed.
    await mocks(true);
    const first = await mocks(true);
    expect(first).toHaveLength(1);

    await write(root, 'App.tsx', 'export {};');
    expect(await mocks(true)).toEqual(first);

    await write(root, 'name.ts', `export const name = 'Bo';`);
    const second = await mocks(true);
    expect(second).not.toEqual(first);
    expect(await mocks(false)).not.toEqual(second);
  });

  it('forgets the kept scene on a draft that is not steady, even one that fails', async () => {
    const root = await project({
      'package.json': JSON.stringify({ type }),
      'sherlo.config.json': config({ devServer: 'http://localhost:3000' }),
      'name.ts': `export const name = 'Ada';`,
      'Home.scenes.ts': SCENES,
    });
    const draft = sceneDrafts(root, 'home--home');
    const mocks = async () => ((await draft(true)) as Draft).mocks;
    await mocks();
    const first = await mocks();
    expect(await mocks()).toEqual(first);

    await write(root, 'Home.scenes.ts', 'export default {');
    expect(await draft(false)).toHaveProperty('message');
    await write(root, 'Home.scenes.ts', SCENES);
    const again = await mocks();
    expect(again).toHaveLength(1);
    expect(again).not.toEqual(first);
  });
});

it('refuses an address without its scheme, and says how it is written', async () => {
  const root = await project({
    'name.ts': `export const name = 'Ada';`,
    'Home.scenes.ts': SCENES,
  });
  const messageWith = async (web: object): Promise<unknown> => {
    await write(root, 'sherlo.config.json', config(web));
    return sceneDrafts(root, 'home--home')(false);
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

it('tells an edit of code from one of a file a scene may read by itself', async () => {
  const root = await project({});
  const remake = vi.fn();
  const files = watchDraft(root, () => undefined, { remake, redraw: () => {} });
  // The system starts telling of edits a moment after the watch opens, and may tell of one twice.
  const answerAfterEditOf = (file: string, onlyCode: boolean): Promise<void> =>
    vi.waitFor(
      async () => {
        remake.mockClear();
        await write(root, file, '{}');
        await vi.waitFor(() => expect(remake).toHaveBeenCalled(), 400);
        expect(files.onlyCode()).toBe(onlyCode);
      },
      { timeout: 4_000, interval: 25 }
    );
  try {
    await answerAfterEditOf('answer.json', false);
    await answerAfterEditOf('App.tsx', true);
  } finally {
    files.stop();
  }
});
