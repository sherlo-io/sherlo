// A scene held open that is drawn again, or left while it is still being drawn.
import { describe, expect, it } from 'vitest';
import { edit, open, project, until } from './liveProject.js';

const PAGE = `<h1>Asks</h1><script>fetch('/api/user').catch(() => {})</script>`;

const scenesOf = (
  given: string
): string => `import { mockRequest, scenes } from '@sherlo/web/scenes';
const open = { html: ${JSON.stringify(PAGE)} };
const ready = { text: 'Asks', requestsIdle: false };
export default scenes({ scenes: { Own: { open, given: ${given}, ready } } });
`;

describe.concurrent('a scene held open', () => {
  it('tells a request no more once a mock for it is saved', async () => {
    const cwd = await project({ 'App.scenes.ts': scenesOf('[]') });
    const live = await open(cwd, 'app--own');
    await until(() => expect(live.of('gap').map((gap) => gap.address)).toEqual(['/api/user']));

    const mocked = scenesOf(`[mockRequest({ url: '/api/user' }, { body: {} })]`);
    await edit(cwd, 'App.scenes.ts', mocked, () => expect(live.shown()).toBe(2));
    const scene = live.of('scene').at(-1)!;
    expect(scene.description?.requests).toHaveLength(1);
    expect(live.told.slice(live.told.lastIndexOf(scene)).filter((m) => m.type === 'gap')).toEqual(
      []
    );
  });

  it('opens the next scene without waiting for one that never gets ready', async () => {
    const cwd = await project({
      'App.scenes.ts': `import { scenes } from '@sherlo/web/scenes';
const open = { html: '<h1>Here</h1>' };
const never = { text: 'Never', timeoutMs: 30_000 };
const ready = { text: 'Here' };
export default scenes({ scenes: { Stuck: { open, ready: never }, Next: { open, ready } } });
`,
    });
    const live = await open(cwd);
    live.receive({ type: 'open', sceneId: 'app--stuck' });
    await until(() => expect(live.of('scene').at(-1)?.description?.id).toBe('app--stuck'));
    live.receive({ type: 'open', sceneId: 'app--next' });
    await until(() => expect(live.shown()).toBe(1));
    expect(live.of('scene').at(-1)).toMatchObject({ sceneId: 'app--next' });
    expect(live.said('problem')).toEqual([]);
  });
});
