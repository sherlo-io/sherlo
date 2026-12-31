// @sherlo/web in a made-up project, from its source: a built one may be older than the test.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function linkPackage(root: string): Promise<void> {
  const folder = join(root, 'node_modules/@sherlo/web');
  await mkdir(folder, { recursive: true });
  const manifest = { name: '@sherlo/web', type: 'module', exports: { './scenes': './scenes.js' } };
  await writeFile(join(folder, 'package.json'), JSON.stringify(manifest));
  const source = new URL('../../scenes.ts', import.meta.url).href;
  await writeFile(join(folder, 'scenes.js'), `export * from ${JSON.stringify(source)};\n`);
}
