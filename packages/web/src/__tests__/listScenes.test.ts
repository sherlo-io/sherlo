import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { listScenes, listScenesAndBroken, loadScenes } from '../listScenes.js';

const SCENES = `export default { scenes: {
  Item2Full: { ready: 'slide' }, Empty: { ready: 'slide' } } };`;

let cwd: string;
const put = async (file: string, source = SCENES): Promise<void> => {
  await mkdir(dirname(join(cwd, file)), { recursive: true });
  await writeFile(join(cwd, file), source);
};

beforeAll(async () => {
  cwd = await mkdtemp(join(tmpdir(), 'sherlo-web-'));
  await put('Card.scenes.ts');
  await put('admin/SignIn.scenes.ts');
  await put('.sherlo/scenes/home/Home.scenes.ts');
  for (const skipped of ['node_modules/x', 'dist', '.hidden', '.sherlo/captures']) {
    await put(`${skipped}/Skipped.scenes.ts`);
  }
});
afterAll(() => rm(cwd, { recursive: true, force: true }));

describe('the scenes of a project', () => {
  it('go by the file and the name as on a phone, with no folder in front', async () => {
    const listed = await listScenes({ cwd });
    expect(listed.map(({ id, name, file }) => [id, name, file])).toEqual([
      ['home--item-2-full', 'Item2Full', '.sherlo/scenes/home/Home.scenes.ts'],
      ['home--empty', 'Empty', '.sherlo/scenes/home/Home.scenes.ts'],
      ['card--item-2-full', 'Item2Full', 'Card.scenes.ts'],
      ['card--empty', 'Empty', 'Card.scenes.ts'],
      ['signin--item-2-full', 'Item2Full', 'admin/SignIn.scenes.ts'],
      ['signin--empty', 'Empty', 'admin/SignIn.scenes.ts'],
    ]);
  });

  it('are shown under their folders, which are no part of the id', async () => {
    await put('dist/nested/.sherlo/scenes/Project/Build/Comments/BuildComments.scenes.ts');
    const listed = await listScenes({ cwd: join(cwd, 'dist/nested') });
    expect(listed.map(({ id, screen }) => [id, screen])).toEqual([
      ['buildcomments--item-2-full', 'Project/Build/Comments'],
      ['buildcomments--empty', 'Project/Build/Comments'],
    ]);
  });

  it('are marked where they draw what a command printed', async () => {
    await put(
      'dist/terminal/Test.scenes.ts',
      `export default { scenes: {
        Passed: { open: { terminal: () => 'ok' }, ready: 'ok' }, Page: { ready: 'x' } } };`
    );
    const listed = await listScenes({ cwd: join(cwd, 'dist/terminal') });
    expect(listed.map(({ name, terminal }) => [name, terminal])).toEqual([
      ['Passed', true],
      ['Page', undefined],
    ]);
  });

  it.each([
    ['full', `{ ready: 'x' }`, 'has a name that is not PascalCase, as "OutOfDate" is'],
    ['Full', `{ open: 'cart', ready: 'x' }`, 'opens "cart": a path starts with one "/"'],
    [
      'Full',
      `{ given: [{ kind: 'module' }], ready: 'x' }`,
      'has a "given" part that a web page cannot start from: it takes mockRequest, mockClock, mockRandom, browserStorage and startServer',
    ],
    [
      'Full',
      `{ open: { html: '' }, given: { kind: 'server' }, ready: 'x' }`,
      'opens a page of its own and starts a server: use one or the other',
    ],
  ])('are refused, naming the file, where %s is %s', async (name, scene, wrong) => {
    // Under a folder no other test lists: a plain object, which no helper of the package saw.
    const file = 'dist/wrong/Cart.scenes.ts';
    await put(file, `export default { scenes: { ${name}: ${scene} } };`);
    await expect(loadScenes(cwd, file)).rejects.toThrow(
      `Scene file ${file}: scene ${name} ${wrong}.`
    );
  });

  it('are listed without a broken file, which is told with its error', async () => {
    await put('Broken.scenes.ts', 'export default {');
    const { scenes, broken } = await listScenesAndBroken({ cwd });
    expect(scenes).toHaveLength(6);
    expect(broken).toEqual([
      {
        file: 'Broken.scenes.ts',
        screen: 'Broken',
        error: expect.stringContaining('Could not load Broken.scenes.ts'),
      },
    ]);
    await expect(listScenes({ cwd })).rejects.toThrow('Could not load Broken.scenes.ts');
    await rm(join(cwd, 'Broken.scenes.ts'));
  });

  it('are refused where two have one id, naming both files', async () => {
    await put('shop/Card.scenes.ts');
    await expect(listScenes({ cwd })).rejects.toThrow(
      'Two scenes have the id card--item-2-full: ' +
        'Item2Full in Card.scenes.ts and Item2Full in shop/Card.scenes.ts.'
    );
  });
});
