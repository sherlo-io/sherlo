import { execFileSync } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WHERE_A_MOCK_GOES } from '../builtIn/scenes/index.js';
import { captureScene } from '../captureScene.js';
import { listScenes } from '../listScenes.js';
import { packScenes } from '../packScenes.js';
import { closeBrowser } from '../webScreen.js';
import { openProject } from './fixtures/openProject.js';

let cwd: string;
beforeAll(async () => {
  cwd = await openProject();
});
afterAll(async () => {
  await closeBrowser();
  await rm(cwd, { recursive: true, force: true });
});

const draw = (name: string, target: 'mobile' | 'desktop', file = `${name}-${target}`) =>
  captureScene({ cwd, sceneId: `app--${name}`, pngPath: join(cwd, `${file}.png`), target });
const picture = (file: string) => readFile(join(cwd, `${file}.png`));

describe('a scene opened on a built site', () => {
  it('loads from a file that imports "@sherlo/web/scenes"', async () => {
    expect((await listScenes({ cwd })).map((scene) => scene.id)).toEqual([
      'app--waiting',
      'app--no-team',
      'app--one-file',
    ]);
  });

  it('is signed in from storage, answered by operationName, and drawn the same twice', async () => {
    const [mobile, desktop] = await Promise.all([
      draw('waiting', 'mobile'),
      draw('waiting', 'desktop'),
      draw('waiting', 'mobile', 'mobile-again'),
      draw('waiting', 'desktop', 'desktop-again'),
    ]);
    for (const captured of [mobile, desktop]) {
      expect(captured).toMatchObject({ kind: 'scene', pageErrors: [] });
      expect(captured).toMatchObject({ isScrollable: true, hasDisabledScrollCapture: true });
      expect(captured.words).toEqual(
        expect.arrayContaining(['Signed in', 'Build 12: one change waiting', 'Team Plum'])
      );
    }
    expect((await picture('mobile-again')).equals(await picture('waiting-mobile'))).toBe(true);
    expect((await picture('desktop-again')).equals(await picture('waiting-desktop'))).toBe(true);
    // A png's width and height, from its header.
    const size = (png: Buffer) => [png.readUInt32BE(16), png.readUInt32BE(20)];
    expect(size(await picture('waiting-mobile'))).toEqual([780, 1688]);
    expect(size(await picture('waiting-desktop'))).toEqual([1280, 800]);
    const elements = await readFile(join(cwd, 'waiting-mobile.inspector.json'), 'utf8');
    expect(JSON.parse(elements)).toMatchObject({
      density: 2,
      viewHierarchy: { className: 'html', width: 780, height: 1688 },
    });
  });

  it('fails a request no mock answers, naming it', async () => {
    const captured = await draw('no-team', 'desktop');
    expect(captured.kind).toBe('never-reached');
    expect(captured.message).toBe(
      `no mock rule matches POST https://api.test/graphql getTeam. Add a mockRequest for it to the scene. ${WHERE_A_MOCK_GOES}`
    );
    expect((await picture('no-team-desktop')).length).toBeGreaterThan(0);
  });

  it('is packed with its site, without maps and .env files', async () => {
    const packed = await packScenes({ cwd });
    expect(packed.sceneNames).toEqual(['App/Waiting', 'App/NoTeam', 'App/OneFile']);
    const { version, scenes } = JSON.parse(packed.scenesJson);
    expect(version).toBe(2);
    expect(scenes[0].given.map((part: { kind: string }) => part.kind)).toEqual([
      'storage',
      'request',
      'request',
    ]);
    expect(scenes[2].open).toBe('/__sherlo/0.html');
    expect(scenes[2].figmaUrl).toBe('https://www.figma.com/design/abc?node-id=1-2');
    expect(scenes[0]).not.toHaveProperty('figmaUrl');
    expect(scenes[0].disableScrollCapture).toBe(true);
    expect(scenes[2]).not.toHaveProperty('disableScrollCapture');
    await writeFile(join(cwd, 'site.tar.gz'), packed.siteTarGz);
    const listed = execFileSync('tar', ['-tzf', join(cwd, 'site.tar.gz')], { encoding: 'utf8' });
    expect(listed.trim().split('\n').sort()).toEqual([
      '__sherlo/',
      '__sherlo/0.html',
      'build.html',
      'frame.html',
    ]);
  });

  it('is drawn in the theme and the locale asked for, and its device says so', async () => {
    await writeFile(
      join(cwd, 'src/Look.scenes.ts'),
      `import { scenes } from '@sherlo/web/scenes';
const html = \`<p></p><script>
  const isDark = matchMedia('(prefers-color-scheme: dark)').matches;
  document.querySelector('p').textContent = navigator.language + (isDark ? ' dark' : ' light');
</script>\`;
export default scenes({ scenes: { Told: { open: { html }, ready: { text: 'pl-PL dark' } } } });`
    );
    const captured = await captureScene({
      cwd,
      sceneId: 'look--told',
      pngPath: join(cwd, 'look.png'),
      theme: 'dark',
      locale: 'pl_PL',
    });
    expect(captured).toMatchObject({
      kind: 'scene',
      words: ['pl-PL dark'],
      device: { screenWidth: 1280, theme: 'dark', locale: 'pl_PL' },
    });
  });

  it('refuses to pack what a cloud run cannot do, all at once', async () => {
    await mkdir(join(cwd, 'more'));
    await writeFile(
      join(cwd, 'more/App.scenes.ts'),
      `import { mockRequest, scenes, startServer } from '@sherlo/web/scenes';
const server = startServer({ title: 'the shop', start: () => ({}) });
export default scenes({ scenes: {
  Waiting: { given: [server], ready: 'x' },
  Out: { open: '/build', given: [mockRequest.passthrough()], ready: 'x' },
} });`
    );
    const refused = await packScenes({ cwd }).catch((thrown: Error) => thrown.message);
    expect(refused).toContain(
      'Two scenes have the id app--waiting: ' +
        'Waiting in more/App.scenes.ts and Waiting in src/App.scenes.ts.'
    );
    expect(refused).toContain('starts a server (the shop)');
    expect(refused).toContain('Scene App/Out lets requests out with mockRequest.passthrough()');
  });
});
