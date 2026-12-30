/**
 * The browser road of `sherlo test`: a web project with its team's flag on is packed, uploaded and
 * opened on the two fixed devices; a React Native project never takes it. `@sherlo/web` is a
 * pretend one in the project's node_modules.
 */
import { gzipSync } from 'zlib';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { openOutsideWorld, type OutsideWorld } from '../../../__tests__/outsideWorld';
import { forgetScenesFlag } from '../../../seams';
import test from '../test';

const SITE = gzipSync('pages').toString('base64');

const WEB_PACKAGE_FILES = {
  'node_modules/@sherlo/web/package.json': {
    name: '@sherlo/web',
    version: '1.0.0',
    type: 'module',
    exports: { '.': './index.js' },
  },
  'node_modules/@sherlo/web/index.js': `export async function packScenes() {
  return {
    scenesJson: '{"version":1,"scenes":[]}',
    siteTarGz: Buffer.from('${SITE}', 'base64'),
    sceneNames: ['BuildReview/OneChangeWaiting'],
  };
}
export async function closeBrowser() {}
`,
};

let world: OutsideWorld;

beforeEach(async () => {
  world = await openOutsideWorld();
  world.savedLogins({ [world.service.url]: { token: 'sherlo_user_web', email: 'a@acme.example' } });
  world.service.answer('listTeams', [{ id: 'k3j9x2ab', featureFlags: { webApps: true } }]);
  forgetScenesFlag();
});

afterEach(async () => {
  forgetScenesFlag();
  await world.close();
});

it('packs, uploads and opens the test on the two browser devices', async () => {
  world.project(
    {
      'package.json': { dependencies: { '@sherlo/web': '1.0.0' } },
      // Named by `--config` alone: the road must ask about the team of this file's project.
      'web.config.json': { projectId: 'k3j9x2ab/4', web: { site: 'out' } },
      ...WEB_PACKAGE_FILES,
    },
    { git: true }
  );
  world.service.answer('getStagedUploadUrls', {
    stagedPresignedUploadUrls: {
      web: {
        site: { s3Key: 'staged/site', url: world.service.uploadUrl('site') },
        scenes: { s3Key: 'staged/scenes', url: world.service.uploadUrl('scenes') },
      },
    },
  });
  world.service.answer('openBuild', {
    build: { index: 7, runStatus: 'in-progress' },
    buildRun: { config: {} },
  });

  const run = await world.run(() => test({ config: 'web.config.json' }));

  expect(run.error).toBeUndefined();
  expect(run.output).not.toContain('Unsupported property');
  expect(world.service.uploads.map(({ name }) => name)).toEqual(['site', 'scenes']);
  expect(world.service.requests('openBuild')[0].variables).toMatchObject({
    buildRunConfig: {
      web: {
        devices: [
          { id: 'web.mobile', osVersion: '1', osTheme: 'light', osLocale: 'en_US' },
          { id: 'web.desktop', osVersion: '1', osTheme: 'light', osLocale: 'en_US' },
        ],
        siteS3Key: 'staged/site',
        scenesS3Key: 'staged/scenes',
      },
    },
  });
});

it.each([
  [
    'more scenes than a run takes',
    `throw new Error('101 scenes: a run takes at most 100');`,
    '101 scenes: a run takes at most 100',
  ],
  [
    'no scenes',
    `return { scenesJson: '{}', siteTarGz: Buffer.from(''), sceneNames: [] };`,
    'No scenes were found in this project.',
  ],
])('refuses a project with %s before any upload', async (_case, packing, refusal) => {
  world.project(
    {
      'package.json': { dependencies: { '@sherlo/web': '1.0.0' } },
      'sherlo.config.json': { projectId: 'k3j9x2ab/4', web: { site: 'out' } },
      ...WEB_PACKAGE_FILES,
      'node_modules/@sherlo/web/index.js': `export async function packScenes() { ${packing} }
export async function closeBrowser() {}
`,
    },
    { git: true }
  );

  const run = await world.run(() => test({}));

  expect(run.error?.message).toContain(refusal);
  expect(world.service.requests('getStagedUploadUrls')).toEqual([]);
  expect(world.service.uploads).toEqual([]);
});

it('takes a project token with no saved login, and says it when the service refuses web', async () => {
  world.project(
    {
      'package.json': { dependencies: { '@sherlo/web': '1.0.0' } },
      'sherlo.config.json': { projectId: 'k3j9x2ab/4', web: { site: 'out' } },
      ...WEB_PACKAGE_FILES,
    },
    { git: true }
  );
  world.savedLogins({});
  process.env.SHERLO_TOKEN = `${'b'.repeat(32)}k3j9x2ab4`;
  world.service.refuse('getStagedUploadUrls', {
    errorType: 'Error',
    message: 'featureNotEnabledForTeam',
  });

  const run = await world.run(() => test({}));

  expect(`${run.output}${run.error}`).toContain("Web apps are not on for this project's team.");
  expect(`${run.output}${run.error}`).not.toContain('UNEXPECTED');
  expect(world.service.requests('getStagedUploadUrls')).toHaveLength(1);
  expect(world.service.requests('listTeams')).toEqual([]);
});

it('refuses a web app of a team with web apps off, with no word about devices', async () => {
  world.project(
    {
      'package.json': { dependencies: { '@sherlo/web': '1.0.0' } },
      'sherlo.config.json': { projectId: 'k3j9x2ab/4' },
    },
    { git: true }
  );
  world.service.answer('listTeams', [{ id: 'k3j9x2ab', featureFlags: { webApps: false } }]);

  const run = await world.run(() => test({}));

  expect(`${run.output}${run.error}`).toContain('Web scenes are off for this run');
  expect(`${run.output}${run.error}`).not.toContain('devices');
});

it('never takes a React Native project, and refuses a web device in its config', async () => {
  world.project(
    {
      'package.json': { dependencies: { 'react-native': '0.76.0' } },
      'sherlo.config.json': {
        projectId: 'k3j9x2ab/4',
        devices: [{ id: 'web.mobile', osVersion: '1' }],
      },
    },
    { git: true }
  );

  const run = await world.run(() => test({}));

  expect(`${run.output}${run.error}`).toContain('Unknown device ID in config: "web.mobile"');
  expect(world.service.requests('getStagedUploadUrls')).toEqual([]);
  expect(world.service.requests('listTeams')).toEqual([]);
});
