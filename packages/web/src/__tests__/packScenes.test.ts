import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { WebScene } from '../drawWebScene.js';
import { packScenes, pagesOf } from '../packScenes.js';
import type { Reader } from '../terminalPage.js';
import { linkPackage } from './fixtures/linkPackage.js';

let cwd: string;
beforeEach(async () => {
  cwd = await mkdtemp(join(tmpdir(), 'sherlo-pack-'));
  await linkPackage(cwd);
  await writeFile(join(cwd, 'package.json'), '{ "name": "tool" }');
});
afterEach(() => rm(cwd, { recursive: true, force: true }));

it('packs a command as one page for each of its readers', async () => {
  await writeFile(
    join(cwd, 'Run.scenes.ts'),
    `import { scenes } from '@sherlo/web/scenes';
const open = { terminal: (reader) => reader + ' ran' };
export default scenes({ scenes: { Passed: { open, ready: { requestsIdle: true } } } });`
  );
  const { scenesJson, siteTarGz } = await packScenes({ cwd });
  const [scene] = JSON.parse(scenesJson).scenes as WebScene[];
  const site = join(cwd, 'packed');
  await mkdir(site);
  await writeFile(join(cwd, 'site.tar.gz'), siteTarGz);
  execFileSync('tar', ['-xzf', join(cwd, 'site.tar.gz'), '-C', site]);
  const page = (path: string) => readFile(join(site, path), 'utf8');
  expect(await page(scene.open)).toContain('<div class="line">person ran</div>');
  expect(await page(scene.openAsAgent!)).toContain('<div class="line">agent ran</div>');
});

it('renders one command at a time, also after one that failed', async () => {
  const told: string[] = [];
  const command = (name: string) => ({
    terminal: async (reader: Reader) => {
      told.push(`${name} ${reader} starts`);
      await new Promise((done) => setTimeout(done, 10));
      told.push(`${name} ${reader} ends`);
      if (name === 'broken') throw new Error('boom');
      return name;
    },
  });
  const [broken, fine] = await Promise.allSettled([
    pagesOf(command('broken')),
    pagesOf(command('fine')),
  ]);
  expect([broken.status, fine.status]).toEqual(['rejected', 'fulfilled']);
  expect(told).toEqual(
    ['broken person', 'fine person', 'fine agent'].flatMap((render) => [
      `${render} starts`,
      `${render} ends`,
    ])
  );
});

it('gives up on a command that never ends, and renders the next one', async () => {
  vi.useFakeTimers();
  try {
    const both = Promise.allSettled([
      pagesOf({ terminal: () => new Promise<string>(() => {}) }),
      pagesOf({ terminal: () => 'fine' }),
    ]);
    await vi.advanceTimersByTimeAsync(30_000);
    const [stuck, fine] = await both;
    expect(stuck).toMatchObject({
      reason: new Error('its terminal function did not finish in 30 s'),
    });
    expect(fine.status).toBe('fulfilled');
  } finally {
    vi.useRealTimers();
  }
});
