// What the page of a scene held open asks for, and is told.
import { expect, it } from 'vitest';
import { edit, open, project, until, write } from './liveProject.js';

// Says where a tap landed and how wide the page is.
const PAGE = `<!doctype html><meta name="viewport" content="width=device-width"><p></p>
<style>button { position: fixed; left: 100px; top: 200px; width: 40px; height: 40px }</style>
<button onclick="fetch('https://tap.test/' + innerWidth).catch(() => {})">Tap</button>
<script>document.querySelector('p').textContent = 'Wide ' + innerWidth;</script>`;

const SCENES = `import { scenes } from '@sherlo/web/scenes';
const ready = { text: 'Tap', requestsIdle: false };
const open = { html: ${JSON.stringify(PAGE)} };
export default scenes({ scenes: { One: { open, ready }, Two: { open, ready } } });
`;

const BROKEN = `import { scenes } from '@sherlo/web/scenes';
throw new Error('boom');
`;

it('tells the problem of the drawn page again once a broken file is mended to the same scene', async () => {
  const scene = `import { scenes } from '@sherlo/web/scenes';
const ready = { text: 'Never', timeoutMs: 100, requestsIdle: false };
export default scenes({ scenes: { Late: { open: { html: '<h1>Late</h1>' }, ready } } });
`;
  const cwd = await project({ 'Page.scenes.ts': scene });
  const live = await open(cwd, 'page--late');
  const problems = () => live.said('problem').map((each) => /not ready|boom/.exec(each)?.[0]);
  await until(() => expect(problems()).toEqual(['not ready']));

  await edit(cwd, 'Page.scenes.ts', BROKEN, () =>
    expect(problems()).toEqual(['not ready', 'boom'])
  );
  const mended = ['not ready', 'boom', 'not ready'];
  await edit(cwd, 'Page.scenes.ts', scene, () => expect(problems()).toEqual(mended));
  expect(live.shown()).toBe(0);
});

it('draws a command for its two readers, and anew when its words are edited', async () => {
  const command = (word: string) => `import { scenes } from '@sherlo/web/scenes';
const open = { terminal: (reader) => reader + ' ${word}' };
const own = { text: 'agent ${word}', requestsIdle: false };
export default scenes({ scenes: {
  Passed: { open, ready: { requestsIdle: true } },
  Own: { open, ready: own },
} });
`;
  const cwd = await project({ 'App.scenes.ts': SCENES, 'Test.scenes.ts': command('first') });
  const live = await open(cwd);
  expect(live.of('scenes')[0].list).toContainEqual({
    id: 'test--passed',
    name: 'Passed',
    screen: 'Test',
    terminal: true,
  });

  live.receive({ type: 'open', sceneId: 'test--passed' });
  await until(() => expect(live.shown()).toBe(1));
  expect(live.of('scene').at(-1)).toMatchObject({ sceneId: 'test--passed', target: 'person' });

  live.receive({ type: 'target', target: 'agent' });
  await until(() => expect(live.shown()).toBe(2));
  expect(live.of('scene').at(-1)).toMatchObject({ target: 'agent' });

  await edit(cwd, 'Test.scenes.ts', command('second'), () => expect(live.shown()).toBe(3));

  // Ready only on the agent's own page, which the person's text would never make.
  live.receive({ type: 'open', sceneId: 'test--own' });
  await until(() => expect(live.shown()).toBe(4));
  expect(live.of('scene').at(-1)).toMatchObject({ sceneId: 'test--own', target: 'agent' });
  expect(live.said('problem')).toEqual([]);

  // A scene of a page has no readers: it is drawn at a size.
  live.receive({ type: 'open', sceneId: 'app--one' });
  await until(() => expect(live.shown()).toBe(5));
  expect(live.of('scene').at(-1)).toMatchObject({ sceneId: 'app--one', target: 'desktop' });
});

it('turns to a reader when an edit makes a command of a page, and back', async () => {
  const one = (way: string) => `import { scenes } from '@sherlo/web/scenes';
export default scenes({ scenes: { One: { open: ${way}, ready: { requestsIdle: true } } } });
`;
  const page = one(`{ html: '<h1>Page</h1>' }`);
  const cwd = await project({ 'Kind.scenes.ts': page });
  const live = await open(cwd, 'kind--one');
  await until(() => expect(live.shown()).toBe(1));
  expect(live.of('scene').at(-1)).toMatchObject({ target: 'desktop' });

  await edit(cwd, 'Kind.scenes.ts', one(`{ terminal: (reader) => 'for ' + reader }`), () =>
    expect(live.of('scene').at(-1)).toMatchObject({ target: 'person' })
  );
  await edit(cwd, 'Kind.scenes.ts', page, () =>
    expect(live.of('scene').at(-1)).toMatchObject({ target: 'desktop' })
  );
  expect(live.said('problem')).toEqual([]);
});

it('lists the scenes, opens what is asked, takes a tap, switches device and restarts', async () => {
  const cwd = await project({ 'App.scenes.ts': SCENES, 'Bad.scenes.ts': BROKEN });
  const live = await open(cwd);
  expect(live.of('scenes')[0].list).toEqual([
    { id: 'app--one', name: 'One', screen: 'App' },
    { id: 'app--two', name: 'Two', screen: 'App' },
    {
      id: 'bad--',
      name: 'Bad.scenes.ts',
      screen: 'Bad',
      error: expect.stringContaining('boom'),
    },
  ]);
  expect(live.of('frame')).toEqual([]);

  live.receive({ type: 'open', sceneId: 'app--two' });
  await until(() => expect(live.shown()).toBe(1));
  expect(live.of('scene').at(-1)).toMatchObject({ sceneId: 'app--two', target: 'desktop' });
  await until(() => expect(live.of('frame')[0]).toMatchObject({ width: 1280, height: 800 }));

  live.receive({ type: 'target', target: 'mobile' });
  await until(() => expect(live.shown()).toBe(2));
  await until(() => expect(live.of('frame').at(-1)).toMatchObject({ width: 390, height: 844 }));
  const at = { type: 'pointer', x: 120, y: 220, button: 'left' } as const;
  live.receive({ ...at, kind: 'down' });
  live.receive({ ...at, kind: 'up' });
  const tapped = () => live.of('gap').map((gap) => gap.address);
  await until(() => expect(tapped()).toEqual(['https://tap.test/390']));

  // Started from clean, so the tap is told anew.
  live.receive({ type: 'restart' });
  await until(() => expect(live.shown()).toBe(3));
  live.receive({ ...at, kind: 'down' });
  live.receive({ ...at, kind: 'up' });
  await until(() => expect(tapped()).toHaveLength(2));

  // A scene that does not exist is told once, whatever is then written into the project.
  live.receive({ type: 'open', sceneId: 'app--none' });
  await until(() => expect(live.said('problem')).toEqual(['No scene has the id "app--none"']));
  await write(cwd, 'output.log', 'No scene has the id "app--none"');
  await write(cwd, 'App.scenes.ts', SCENES + '// edited');
  await new Promise((done) => setTimeout(done, 400));
  expect(live.said('problem')).toHaveLength(1);
});
