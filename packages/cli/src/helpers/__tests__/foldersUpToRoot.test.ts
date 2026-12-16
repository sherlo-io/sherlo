import path from 'path';
import { describe, expect, it } from 'vitest';
import foldersUpToRoot from '../foldersUpToRoot';

describe('the folders a search walks up through', () => {
  it('lists the folder, each folder above it and the root last', () => {
    const { root } = path.parse(process.cwd());
    const start = path.join(root, 'a', 'b');

    expect(foldersUpToRoot(start)).toEqual([start, path.join(root, 'a'), root]);
  });

  it('lists only the root for the root itself', () => {
    const { root } = path.parse(process.cwd());

    expect(foldersUpToRoot(root)).toEqual([root]);
  });
});
