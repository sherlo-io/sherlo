import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const projectRoot = vi.hoisted(() => ({ path: '' }));
vi.mock('../../../../seams/getCwd', () => ({ default: () => projectRoot.path }));
vi.mock('../../../../seams/storybookFolder', () => ({ default: () => '.rnstorybook' }));

import someAppFile from '../someAppFile';

function appWith(files: string[]): void {
  projectRoot.path = fs.mkdtempSync(path.join(os.tmpdir(), 'some-app-file-'));
  for (const name of files) {
    fs.mkdirSync(path.dirname(path.join(projectRoot.path, name)), { recursive: true });
    fs.writeFileSync(path.join(projectRoot.path, name), '');
  }
}

const isStory = (filePath: string): boolean => filePath.endsWith('.stories.tsx');

afterEach(() => {
  fs.rmSync(projectRoot.path, { recursive: true, force: true });
});

describe('the search for a file of the app', () => {
  it('finds a matching file two folders down and skips node_modules', () => {
    appWith(['node_modules/pkg/Button.stories.tsx', 'src/components/Button.stories.tsx']);
    const seen: string[] = [];
    expect(
      someAppFile((filePath) => {
        seen.push(path.relative(projectRoot.path, filePath));
        return isStory(filePath);
      })
    ).toBe(true);
    expect(seen).toEqual(['src/components/Button.stories.tsx']);
  });

  it('finds nothing in the git, native and Storybook folders', () => {
    appWith([
      '.git/a.stories.tsx',
      'ios/a.stories.tsx',
      'android/a.stories.tsx',
      '.rnstorybook/a.stories.tsx',
      'src/ios/a.stories.tsx',
    ]);
    expect(someAppFile(isStory)).toBe(false);
  });
});
