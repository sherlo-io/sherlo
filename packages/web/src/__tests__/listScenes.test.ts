import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { listScenes } from '../listScenes.js';

let cwd: string;
const put = async (file: string, source: string): Promise<void> => {
  await mkdir(dirname(join(cwd, file)), { recursive: true });
  await writeFile(join(cwd, file), source);
};

beforeAll(async () => {
  cwd = await mkdtemp(join(tmpdir(), 'sherlo-web-'));
  const file = 'export default { scenes: { FirstSlide: {} } };';
  await put('Card.scenes.ts', file);
  await put('admin/Deck.scenes.ts', file);
  await put('shop/Deck.scenes.ts', file);
  await put('.sherlo/scenes/home/Home.scenes.ts', file);
  for (const skipped of ['node_modules/x', 'dist', '.hidden', '.sherlo/captures']) {
    await put(`${skipped}/Skipped.scenes.ts`, file);
  }
});
afterAll(() => rm(cwd, { recursive: true, force: true }));

describe('the scenes of a project', () => {
  it('go by screen and name, the folder in front where two screens share a name', async () => {
    const listed = await listScenes({ cwd });
    expect(listed.map(({ id, file, screen }) => [id, file, screen])).toEqual([
      ['home--first-slide', '.sherlo/scenes/home/Home.scenes.ts', 'Home'],
      ['card--first-slide', 'Card.scenes.ts', 'Card'],
      ['admin-deck--first-slide', 'admin/Deck.scenes.ts', 'admin/Deck'],
      ['shop-deck--first-slide', 'shop/Deck.scenes.ts', 'shop/Deck'],
    ]);
    expect(listed[0]!.name).toBe('FirstSlide');
  });
});
