// The sealed core keeps its own words for a scene's play (../sealedCore/seam), under a contract
// that changes only with its number. The shared scene types say the same, and neither may move
// alone.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';

const SCENES = path.resolve(__dirname, '../builtIn/scenes');
const SEAM = path.resolve(__dirname, '../sealedCore/seam');

/** Every line but the last holds, or is an error the line above it expects. */
const COMPARED = `
import type { PlayResult, PlayStep } from '${SCENES}';
import type { ScenePlayMissing, ScenePlayOutcome, ScenePlayStep } from '${SEAM}';

type Same<A, B> = [A, B] extends [B, A] ? true : false;
type KeysOf<Step> = Step extends unknown ? keyof Step : never;
type Verbs<Step> = Exclude<KeysOf<Step>, 'direction'>;
type SwipeOf<Step> = Extract<Step, { swipe: unknown }>;
type FullPlay = Exclude<ScenePlayOutcome, { missing: unknown }>;

// A ready step names no view, so the core hears nothing of it.
export const steps: Same<Verbs<ScenePlayStep>, Exclude<Verbs<PlayStep>, 'ready'>> = true;
export const missing: Same<Verbs<ScenePlayMissing>, Exclude<Verbs<PlayStep>, 'ready' | 'open'>> =
  true;
export const directions: Same<
  SwipeOf<ScenePlayStep>['direction'],
  SwipeOf<PlayStep>['swipe']['direction']
> = true;
export const tooEarly: Same<FullPlay['readyTooEarly'], PlayResult['readyTooEarly']> = true;

// @ts-expect-error a step only one side knows
export const oneMore: Same<Verbs<ScenePlayStep> | 'drag', Exclude<Verbs<PlayStep>, 'ready'>> = true;
// @ts-expect-error the same, the other way round
export const oneLess: Same<Verbs<ScenePlayStep>, Verbs<PlayStep>> = true;

// One error nobody expects: its report proves the check reached this file.
export const control: number = nobodyDeclaredThis;
`;

it('the shared scene types and the words of the sealed core say the same', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-scene-seam-'));
  fs.writeFileSync(path.join(root, 'compared.ts'), COMPARED);
  const compilerOptions = {
    noEmit: true,
    strict: true,
    target: 'ES2018',
    module: 'ESNext',
    moduleResolution: 'bundler',
    skipLibCheck: true,
    types: [],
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
