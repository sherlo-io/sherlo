import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { drawWebScene } from '../drawWebScene.js';
import { browser, drawRig, siteDir } from './fixtures/drawRig.js';

drawRig('<!doctype html><p data-testid="done">index</p>');

it('opens a route with no file on index.html, and still fails a fetch of one', async () => {
  const scene = { id: 'spa', name: 'Path/Spa', given: [], play: [] };
  const routed = await drawWebScene(browser, {
    siteDir,
    scene: { ...scene, open: '/inbox', ready: 'done' },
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
    "no mock rule matches GET https://site.test/api/items. Add a mockRequest for it to the scene. Put each mock in .sherlo/scenes/data/<thing>.mocks.ts. One that every scene of a screen needs is then listed in the screen's <Screen>/<Screen>.mocks.ts."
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
