import path from 'path';
import { describe, expect, it } from 'vitest';
import toPosixPath from '../toPosixPath';

describe('the forward-slash path of a file', () => {
  it('a path is written with forward slashes on every system', () => {
    expect(toPosixPath(path.join('a', 'b', 'c.ts'))).toBe('a/b/c.ts');
    expect(toPosixPath('a/b/c.ts')).toBe('a/b/c.ts');
  });
});
