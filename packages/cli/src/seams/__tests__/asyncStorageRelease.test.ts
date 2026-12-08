import { gzipSync } from 'zlib';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const registry = vi.hoisted(() => ({
  answers: {} as Record<string, () => unknown>,
  asked: [] as string[],
  /** Each request's time limit, in the order asked. */
  timeLimits: [] as (number | undefined)[],
  /** The addresses that never answer: as node-fetch does, a request with a time limit then fails. */
  stalled: [] as string[],
}));
vi.mock('node-fetch', () => ({
  default: async (url: string, options?: { timeout?: number }) => {
    registry.asked.push(url);
    registry.timeLimits.push(options?.timeout);
    if (registry.stalled.includes(url)) {
      return new Promise((_, reject) => {
        if (options?.timeout) reject(new Error(`network timeout at: ${url}`));
      });
    }
    const answer = registry.answers[url];
    if (!answer) throw new Error(`no network for ${url}`);
    const body = answer();
    return {
      json: async () => body,
      // Exactly the buffer's own bytes: a pooled buffer's ArrayBuffer holds other data around it.
      arrayBuffer: async () => new Uint8Array(body as Buffer).buffer,
    };
  },
}));

import {
  fileEndingWith,
  iosMinimumOfPodspec,
  readAsyncStorageRelease,
} from '../asyncStorageRelease';

/** One tar block header plus the file's content padded to a block, as `npm pack` writes it. */
function tarOf(files: Record<string, string>): Buffer {
  const blocks = Object.entries(files).map(([name, content]) => {
    const header = Buffer.alloc(512);
    header.write(name, 0, 'utf8');
    header.write(`${content.length.toString(8).padStart(11, '0')}\0`, 124, 'utf8');
    const padded = Buffer.alloc(Math.ceil(content.length / 512) * 512);
    padded.write(content, 0, 'utf8');
    return Buffer.concat([header, padded]);
  });
  return Buffer.concat([...blocks, Buffer.alloc(1024)]);
}

const REGISTRY = 'https://registry.npmjs.org/@react-native-async-storage%2Fasync-storage';
const TARBALL = 'https://registry.npmjs.org/tarball.tgz';

beforeEach(() => {
  registry.answers = {};
  registry.asked = [];
  registry.timeLimits = [];
  registry.stalled = [];
});

describe('the iOS version a release of async-storage needs', () => {
  it('reads the first file of a tar archive whose path ends the way asked', () => {
    const tar = tarOf({
      'package/package.json': '{}',
      'package/RNCAsyncStorage.podspec': 'the podspec',
    });

    expect(fileEndingWith(tar, '.podspec')).toBe('the podspec');
    expect(fileEndingWith(tar, '.gradle')).toBeNull();
  });

  it('reads no file written after the end-of-archive blocks', () => {
    const tar = Buffer.concat([
      tarOf({ 'package/package.json': '{}' }),
      tarOf({ 'package/late.podspec': 'after the end' }),
    ]);

    expect(fileEndingWith(tar, '.podspec')).toBeNull();
  });

  it('asks the registry for the tarball only when the release names one', async () => {
    registry.answers[`${REGISTRY}/latest`] = () => ({ version: '3.0.2', dist: {} });

    expect(await readAsyncStorageRelease('latest')).toBeNull();
    expect(registry.asked).toEqual([`${REGISTRY}/latest`]);
  });

  it('reads the iOS version a podspec names, and none when it names none', () => {
    expect(iosMinimumOfPodspec('s.platforms = { :ios => "15.1", :osx => "11" }')).toBe('15.1');
    expect(iosMinimumOfPodspec("s.platforms = { :ios => '13.4' }")).toBe('13.4');
    expect(iosMinimumOfPodspec('s.name = "x"')).toBeNull();
  });

  it('answers the release version and the iOS minimum its podspec declares', async () => {
    registry.answers[`${REGISTRY}/latest`] = () => ({
      version: '3.0.2',
      dist: { tarball: TARBALL },
    });
    registry.answers[TARBALL] = () =>
      gzipSync(tarOf({ 'package/a.podspec': 's.platforms = { :ios => "15.0" }' }));

    expect(await readAsyncStorageRelease('latest')).toEqual({
      version: '3.0.2',
      iosMinimum: '15.0',
    });
  });

  it('answers null when the registry is out of reach, the answer is no release, or the podspec names no iOS', async () => {
    expect(await readAsyncStorageRelease('latest')).toBeNull();

    registry.answers[`${REGISTRY}/latest`] = () => ({ error: 'not found' });
    expect(await readAsyncStorageRelease('latest')).toBeNull();

    registry.answers[`${REGISTRY}/latest`] = () => ({
      version: '3.0.2',
      dist: { tarball: TARBALL },
    });
    registry.answers[TARBALL] = () => gzipSync(tarOf({ 'package/a.podspec': 's.name = "x"' }));
    expect(await readAsyncStorageRelease('latest')).toBeNull();
  });

  it('gives each request thirty seconds, and answers null when the registry stalls', async () => {
    registry.stalled = [`${REGISTRY}/latest`];
    expect(await readAsyncStorageRelease('latest')).toBeNull();

    registry.stalled = [TARBALL];
    registry.answers[`${REGISTRY}/latest`] = () => ({
      version: '3.0.2',
      dist: { tarball: TARBALL },
    });
    expect(await readAsyncStorageRelease('latest')).toBeNull();
    expect(registry.timeLimits).toEqual([30_000, 30_000, 30_000]);
  });
});
