import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const app = vi.hoisted(() => ({ root: '' }));
vi.mock('../../../../seams/getCwd', () => ({ default: () => app.root }));
vi.mock('../hasStoriesOfItsOwn', () => ({ firstStoryFile: () => null }));
vi.mock('../../requirements/getDeclaredPackageVersion', () => ({ default: async () => null }));
vi.mock('../rootComponentFile', () => ({
  default: async () => ({ found: true, file: 'lib/App.tsx' }),
}));

import folderForStories from '../folderForStories';

beforeEach(() => {
  app.root = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-folder-for-stories-'));
});

afterEach(() => {
  fs.rmSync(app.root, { recursive: true, force: true });
});

describe('the folder the stories are loaded from', () => {
  it('is src when the app has a src folder', async () => {
    fs.mkdirSync(path.join(app.root, 'src'));
    expect(await folderForStories()).toBe('src');
  });

  it('is the folder of the root component when src is a file, not a folder', async () => {
    fs.writeFileSync(path.join(app.root, 'src'), '');
    expect(await folderForStories()).toBe('lib');
  });
});
