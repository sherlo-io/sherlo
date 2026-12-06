/**
 * The digest of a project's files that `sherlo bundle --keep-bundles` keys its kept bundles by
 * (../projectDigest): every file from the lockfile's folder down, but the folders that cannot
 * change a bundle. Real files in a temporary folder; nothing is faked.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { projectDigest } from '../projectDigest';

let root: string;
let treeRoot: string;
let projectRoot: string;

function write(relativePath: string, text: string, from = treeRoot) {
  const fullPath = path.join(from, relativePath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, text);
}

function digestNow(leaveOut: string[] = []): string {
  const digest = projectDigest({ projectRoot, leaveOut });
  if (!digest) throw new Error('Expected a digest');
  return digest.digest;
}

/** Whether writing `relativePath` changes the digest. */
function changesTheDigest(relativePath: string, leaveOut: string[] = []): boolean {
  const before = digestNow(leaveOut);
  write(relativePath, `changed ${Math.random()}\n`);
  return digestNow(leaveOut) !== before;
}

beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-project-digest-')));
  treeRoot = path.join(root, 'repo');
  projectRoot = path.join(treeRoot, 'apps', 'mobile');
  write('yarn.lock', '# lockfile\n');
  write('package.json', JSON.stringify({ workspaces: ['apps/*', 'packages/*'] }));
  write('apps/mobile/package.json', JSON.stringify({ main: 'index.js' }));
  write('apps/mobile/index.js', "import { Button } from 'ui';\n");
  write('packages/ui/index.js', 'export const Button = 1;\n');
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('the project digest', () => {
  it('a project with no lockfile above it has no digest', () => {
    fs.rmSync(path.join(treeRoot, 'yarn.lock'));

    expect(projectDigest({ projectRoot, leaveOut: [] })).toBeNull();
  });

  it('the digest starts at the folder of the nearest lockfile, so a sibling workspace is in it', () => {
    expect(projectDigest({ projectRoot, leaveOut: [] })?.treeRoot).toBe(treeRoot);
    expect(changesTheDigest('packages/ui/index.js')).toBe(true);
    expect(changesTheDigest('yarn.lock')).toBe(true);
  });

  it('a file git ignores, the expo folder and a dotenv file are in the digest', () => {
    write('.gitignore', '.env\nsecret.js\n.expo\n');

    expect(changesTheDigest('apps/mobile/secret.js')).toBe(true);
    expect(changesTheDigest('apps/mobile/.env')).toBe(true);
    expect(changesTheDigest('apps/mobile/.expo/settings.json')).toBe(true);
  });

  it('node_modules, git, the project sherlo folder, a left out folder and native build folders are not in the digest', () => {
    const out = path.join(projectRoot, 'out');
    write('apps/mobile/android/app/build.gradle', '// gradle\n');
    write('apps/mobile/ios/Podfile', '# pods\n');

    expect(changesTheDigest('node_modules/ui/index.js')).toBe(false);
    expect(changesTheDigest('apps/mobile/node_modules/x/index.js')).toBe(false);
    expect(changesTheDigest('.git/HEAD')).toBe(false);
    expect(changesTheDigest('apps/mobile/.sherlo/bundled/index.bundle')).toBe(false);
    expect(changesTheDigest('apps/mobile/out/android.bundle', [out])).toBe(false);
    expect(changesTheDigest('apps/mobile/android/app/build/outputs/app.apk')).toBe(false);
    expect(changesTheDigest('apps/mobile/android/.gradle/cache.bin')).toBe(false);
    expect(changesTheDigest('apps/mobile/android/app/.cxx/cmake.txt')).toBe(false);
    expect(changesTheDigest('apps/mobile/ios/build/app.o')).toBe(false);
    expect(changesTheDigest('apps/mobile/ios/Pods/Manifest.lock')).toBe(false);
  });

  it('a sherlo folder or a build folder that is not the project one nor a native one is in the digest', () => {
    expect(changesTheDigest('packages/ui/.sherlo/data.json')).toBe(true);
    expect(changesTheDigest('apps/mobile/build/generated.js')).toBe(true);
    expect(changesTheDigest('apps/mobile/android/app/src/main/AndroidManifest.xml')).toBe(true);
  });

  it('a renamed file changes the digest even when its bytes do not', () => {
    const before = digestNow();
    fs.renameSync(
      path.join(treeRoot, 'packages/ui/index.js'),
      path.join(treeRoot, 'packages/ui/main.js')
    );

    expect(digestNow()).not.toBe(before);
  });

  it('a linked folder is followed, and a link that loops back ends the walk', () => {
    const shared = path.join(root, 'shared');
    write('theme.js', 'export const color = 1;\n', shared);
    fs.symlinkSync(shared, path.join(projectRoot, 'shared'));
    fs.symlinkSync(projectRoot, path.join(projectRoot, 'loop'));

    const before = digestNow();
    write('theme.js', 'export const color = 2;\n', shared);

    expect(digestNow()).not.toBe(before);
  });

  it('a local package outside the tree that a manifest names by path is in the digest', () => {
    const outside = path.join(root, 'outside');
    write('lib/index.js', 'export default 1;\n', outside);
    write('kit.tgz', 'tarball-bytes', outside);
    write(
      'apps/mobile/package.json',
      JSON.stringify({
        dependencies: { lib: 'file:../../../outside/lib' },
        devDependencies: { kit: '../../../outside/kit.tgz' },
      })
    );

    let before = digestNow();
    write('lib/index.js', 'export default 2;\n', outside);
    expect(digestNow()).not.toBe(before);

    before = digestNow();
    write('kit.tgz', 'other-tarball-bytes', outside);
    expect(digestNow()).not.toBe(before);
  });

  it('the names the code reads from the environment are found', () => {
    write(
      'apps/mobile/config.ts',
      "export const url = process.env.API_URL;\nconst key = process.env['MAPS_KEY'];\n"
    );
    write('apps/mobile/notes.md', 'process.env.NOT_CODE\n');

    const digest = projectDigest({ projectRoot, leaveOut: [] });

    expect(digest?.environmentNames).toEqual(['API_URL', 'MAPS_KEY']);
  });
});
