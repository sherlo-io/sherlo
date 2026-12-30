// The drawing code as one file for sherlo-api's web shooter. From the checkout's root:
//   node packages/web/scripts/bundleDraw.mjs <out file>
// Never minified and never with keepNames: functions are sent into the page as text, and the
// helpers those add (such as __name) are not there.
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const [outfile] = process.argv.slice(2);
if (!outfile) throw new Error('Say where to write the bundle: bundleDraw.mjs <out file>');

await build({
  entryPoints: [fileURLToPath(new URL('../src/drawWebScene.ts', import.meta.url))],
  outfile,
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node20',
  packages: 'external',
  banner: {
    js: [
      '// WORKAROUND: a built copy, because @sherlo/web is never published. Do not edit.',
      '// Built from sherlo packages/web by: node packages/web/scripts/bundleDraw.mjs <this file>',
    ].join('\n'),
  },
});
