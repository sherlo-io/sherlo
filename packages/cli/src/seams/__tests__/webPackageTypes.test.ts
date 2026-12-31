/**
 * The CLI loads `@sherlo/web` from the project and never depends on it, so it keeps its own words
 * for what that package answers (../webApp). They say the same as the package's source.
 */
import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { expect, it } from 'vitest';

const REPO_ROOT = path.resolve(__dirname, '../../../../..');
const WEB = path.join(REPO_ROOT, 'packages/web/src/index');
const CLI_SOURCE = path.resolve(__dirname, '../..');

/** Every line but the last holds, or is an error the line above it expects. */
const COMPARED = `
import type * as web from '${WEB}';
import type { LiveScene, WebCapture, WebDevice, WebPackage } from '${CLI_SOURCE}/seams/webApp';
import type { LiveSceneNews } from '${CLI_SOURCE}/render/openedScene';

type KeysOf<T> = T extends unknown ? keyof T : never;
// The keys on their own too: a missing optional one passes as assignable.
type Same<A, B> = [A, B, KeysOf<A>, KeysOf<B>] extends [B, A, KeysOf<B>, KeysOf<A>] ? true : false;

export const captures: Same<WebCapture, web.WebCapture> = true;
export const devices: Same<WebDevice, web.WebDevice> = true;
export const liveScenes: Same<LiveScene, web.LiveScene> = true;
export const news: Same<LiveSceneNews, web.LiveSceneNews> = true;
export const loaded = (exported: typeof web): Required<WebPackage> => exported;

// @ts-expect-error an optional field only one side knows
export const oneLess: Same<Omit<WebCapture, 'warnings'>, web.WebCapture> = true;
// @ts-expect-error a kind only one side knows
export const oneMore: Same<LiveSceneNews | { kind: 'closed' }, web.LiveSceneNews> = true;

// One error nobody expects: its report proves the check reached this file.
export const control: number = nobodyDeclaredThis;
`;

it("the CLI's words for the web package and the package's own exports say the same", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-web-types-'));
  fs.writeFileSync(path.join(root, 'compared.ts'), COMPARED);
  const compilerOptions = {
    noEmit: true,
    strict: true,
    target: 'ES2022',
    lib: ['ES2023', 'DOM', 'DOM.Iterable'],
    module: 'ESNext',
    moduleResolution: 'bundler',
    skipLibCheck: true,
    typeRoots: [path.dirname(path.dirname(require.resolve('@types/node/package.json')))],
    types: ['node'],
  };
  fs.writeFileSync(
    path.join(root, 'tsconfig.json'),
    JSON.stringify({ compilerOptions, files: ['compared.ts'] })
  );
  const tsc = path.join(path.dirname(require.resolve('typescript/package.json')), 'bin', 'tsc');

  const run = spawnSync(process.execPath, [tsc, '-p', root, '--pretty', 'false'], {
    encoding: 'utf8',
  });
  fs.rmSync(root, { recursive: true, force: true });

  expect(run.stdout.split('\n').filter((line) => line.includes('compared.ts('))).toEqual([
    expect.stringContaining("Cannot find name 'nobodyDeclaredThis'"),
  ]);
});
