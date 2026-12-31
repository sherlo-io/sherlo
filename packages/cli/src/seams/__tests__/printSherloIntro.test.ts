import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openOutsideWorld, type OutsideWorld } from '../../__tests__/outsideWorld';
import { INTRO_TAGLINE, WEB_INTRO_TAGLINE } from '../../render';
import printSherloIntro from '../printSherloIntro';

let world: OutsideWorld;

beforeEach(async () => {
  world = await openOutsideWorld();
  vi.stubEnv('SKIP_INTRO', '');
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await world.close();
});

it.each([
  ['a web app', { '@sherlo/web': '1.0.0' }, WEB_INTRO_TAGLINE],
  ['a mobile app', { 'react-native': '0.76.0' }, INTRO_TAGLINE],
  ['both in one', { 'react-native': '0.76.0', '@sherlo/web': '1.0.0' }, INTRO_TAGLINE],
])('the logo of %s carries its own tagline', async (_case, dependencies, tagline) => {
  world.project({ 'package.json': { dependencies } });

  const run = await world.run(async () => printSherloIntro());

  expect(run.output).toContain(tagline);
});
