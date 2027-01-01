import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import type { WebScene } from '../drawWebScene.js';
import { packScenes } from '../packScenes.js';
import { linkPackage } from './fixtures/linkPackage.js';

const DATA = `import { mockRequest } from '@sherlo/web/scenes';
export const messagesFailed = () => mockRequest({ url: 'https://api.test/messages' }, { status: 500 });
export const withMessages = (messages) => [messagesFailed(), mockRequest({ url: 'https://api.test/count' }, { body: messages })];`;

const scenesFile = (data: string) => `import { scenes } from '@sherlo/web/scenes';
import { messagesFailed, withMessages } from '${data}';
import * as messages from '${data}';
import { appMocks, signedIn } from '${data.replace('data/messages.mocks', 'app.mocks')}';
const failed = messagesFailed();
const ready = { testID: 'inbox' };
// Not the scenes of the file, though it has the same key.
const film = { scenes: [] };
export default scenes({
  scenes: {
    Filled: { given: [appMocks, signedIn()], ready },
    Failed: { given: [appMocks, signedIn(), messagesFailed()], ready },
    Empty: { given: [...appMocks, withMessages([])], ready },
    Held: { given: [failed, messages.messagesFailed()], ready },
    OwnPage: { open: { html: '<p data-testid="inbox">Hi</p>' }, given: [failed], ready },
  },
});`;

let cwd: string;
beforeEach(async () => {
  cwd = await mkdtemp(join(tmpdir(), 'sherlo-difference-'));
  await linkPackage(cwd);
  const files = {
    'package.json': '{ "name": "tool" }',
    'site/index.html': '<p data-testid="inbox">Inbox</p>',
    '.sherlo/scenes/app.mocks.ts': `import { mockRequest } from '@sherlo/web/scenes';
export const appMocks = [mockRequest({ url: 'https://api.test/a' }, {}), mockRequest({ url: 'https://api.test/b' }, {})];
export const signedIn = () => mockRequest({ url: 'https://api.test/me' }, {});`,
    '.sherlo/scenes/data/messages.mocks.ts': DATA,
    '.sherlo/scenes/Inbox/Inbox.scenes.ts': scenesFile('../data/messages.mocks'),
    'src/Chat.scenes.ts': scenesFile('../.sherlo/scenes/data/messages.mocks'),
  };
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(cwd, path)), { recursive: true });
    await writeFile(join(cwd, path), text);
  }
});
afterEach(() => rm(cwd, { recursive: true, force: true }));

it('packs what each scene takes from a data file, by name', async () => {
  const { scenesJson } = await packScenes({ cwd, siteDir: 'site' });
  const scenes = JSON.parse(scenesJson).scenes as WebScene[];
  const packed = Object.fromEntries(scenes.map(({ name, differences }) => [name, differences]));
  expect(packed).toEqual({
    'Inbox/Filled': undefined,
    'Inbox/Failed': [{ name: 'messagesFailed()', parts: [3] }],
    'Inbox/Empty': [{ name: 'withMessages()', parts: [2, 3] }],
    'Inbox/Held': [
      { name: 'messagesFailed()', parts: [0] },
      { name: 'messages.messagesFailed()', parts: [1] },
    ],
    'Inbox/OwnPage': undefined,
    // A scenes file outside .sherlo/scenes is not judged.
    'Chat/Filled': undefined,
    'Chat/Failed': undefined,
    'Chat/Empty': undefined,
    'Chat/Held': undefined,
    'Chat/OwnPage': undefined,
  });
});
