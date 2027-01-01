import { expect, it } from 'vitest';
import { mockRequest } from '../scenes.js';
import { drawWebScene, type WebScene } from '../drawWebScene.js';
import { browser, drawRig, siteDir } from './fixtures/drawRig.js';

const MESSAGES = 'https://api.test/messages';

drawRig(`<!doctype html><p id="said" data-testid="loading">Loading</p><script>
fetch('${MESSAGES}').then((answer) => {
  said.textContent = answer.ok ? 'Messages' : 'Failed';
  said.dataset.testid = 'inbox';
});
</script>`);

const messages = mockRequest({ url: MESSAGES }, { body: [] });

const draw = (scene: Pick<WebScene, 'given' | 'differences' | 'ready'>) =>
  drawWebScene(browser, {
    siteDir,
    scene: { id: 'inbox--failed', name: 'Inbox/Failed', open: '/', play: [], ...scene },
    target: 'desktop',
  });

it('fails a scene whose difference the page never asked for', async () => {
  const { error, png } = await draw({
    given: [messages, mockRequest({ url: 'https://api.test/mesages' }, { status: 500 })],
    differences: [{ name: 'messagesFailed()', parts: [1] }],
    ready: { testID: 'inbox' },
  });
  expect(error).toEqual({
    kind: 'page-failed',
    message: expect.stringContaining('Scene "Inbox/Failed": messagesFailed() was never used.'),
  });
  expect(png.length).toBeGreaterThan(0);
});

it('draws a scene whose difference answered, over a mock of the same address', async () => {
  const { error, words } = await draw({
    given: [messages, mockRequest({ url: MESSAGES }, { status: 500 })],
    differences: [{ name: 'messagesFailed()', parts: [1] }],
    ready: { testID: 'inbox' },
  });
  expect(error).toBeUndefined();
  expect(words).toContain('Failed');
});

it('draws a loading scene, whose answer comes too late', async () => {
  const { error, words } = await draw({
    given: [messages, mockRequest({ url: MESSAGES }, { delayMs: 600_000 })],
    differences: [{ name: 'messagesLoading()', parts: [1] }],
    ready: { testID: 'loading', requestsIdle: false },
  });
  expect(error).toBeUndefined();
  expect(words).toContain('Loading');
});
