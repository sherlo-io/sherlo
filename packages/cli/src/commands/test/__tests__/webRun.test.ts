/**
 * The browser road of `sherlo test`: a web project with its team's flag on is packed, uploaded and
 * opened on the web devices listed, both screens when none is; a React Native project never takes it. `@sherlo/web` is a
 * pretend one in the project's node_modules.
 */
import { gzipSync } from 'zlib';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { openOutsideWorld, type OutsideWorld } from '../../../__tests__/outsideWorld';
import { forgetScenesFlag } from '../../../seams';
import test from '..';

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
    scenesJson: '{"version":2,"scenes":[]}',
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

const DEFAULT_DEVICES = ['web.mobile', 'web.desktop'].map((id) => ({
  id,
  osVersion: '1',
  osTheme: 'light',
  osLocale: 'en_US',
}));
const PHONE = { id: 'iphone.15.pro', osVersion: '17' };
const PHONES_LINE = 'Left out, as this run is in a browser: ';

/** Run the test on a web project whose config lists `devices`. */
async function testOn(
  devices: unknown,
  options: Parameters<typeof test>[0] = {},
  files: Record<string, string> = {}
) {
  world.project(
    {
      'package.json': { dependencies: { '@sherlo/web': '1.0.0' } },
      'sherlo.config.json': { projectId: 'k3j9x2ab/4', web: { site: 'out' }, devices },
      ...WEB_PACKAGE_FILES,
      ...files,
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
  const run = await world.run(() => test(options));
  const sent = world.service.requests('openBuild')[0]?.variables as any;
  return { said: `${run.output}${run.error}`, sent: sent?.buildRunConfig.web.devices };
}

it('sends the listed screens in their looks, each once', async () => {
  const { said, sent } = await testOn([
    { id: 'web.desktop' },
    { id: 'web.desktop', osVersion: '1', theme: 'light', locale: 'en_US' },
    { id: 'web.desktop', theme: 'dark' },
    { id: 'web.mobile', theme: 'dark', locale: 'pl_PL' },
  ]);

  expect(sent).toEqual([
    { id: 'web.desktop', osVersion: '1', osTheme: 'light', osLocale: 'en_US' },
    { id: 'web.desktop', osVersion: '1', osTheme: 'dark', osLocale: 'en_US' },
    { id: 'web.mobile', osVersion: '1', osTheme: 'dark', osLocale: 'pl_PL' },
  ]);
  expect(said).not.toContain(PHONES_LINE);
});

it('leaves phones out in one line, and takes both screens when only phones are listed', async () => {
  const { said, sent } = await testOn([PHONE]);

  expect(sent).toEqual(DEFAULT_DEVICES);
  expect(said.split(`${PHONES_LINE}iphone.15.pro`)).toHaveLength(2);
});

it('takes `--devices` in place of the devices of the config', async () => {
  const { sent } = await testOn([{ id: 'web.mobile' }], {
    devices: '[{"id":"web.desktop","theme":"dark"}]',
  } as Parameters<typeof test>[0]);

  expect(sent).toEqual([{ id: 'web.desktop', osVersion: '1', osTheme: 'dark', osLocale: 'en_US' }]);
});

it.each([
  [{ theme: 'blue' }, 'Invalid device theme "blue" in config'],
  [{ locale: 'pl' }, 'Invalid device locale "pl" in config'],
  [{ locale: 'xx_XX' }, 'Unknown device locale "xx_XX" in config'],
  [{ locale: 'pl_XX' }, 'Unknown device locale "pl_XX" in config'],
  [{ fontScale: '0' }, 'has a `fontScale`, which a browser does not take'],
  [{ osVersion: '2' }, 'Unsupported OS version "2" for device "web.mobile" in config'],
  [{ id: 'web.tablet' }, 'Unknown device ID in config: "web.tablet"'],
])('refuses a web device with %o before any upload', async (wrong, refusal) => {
  const { said, sent } = await testOn([{ id: 'web.mobile', ...wrong }]);

  expect(said).toContain(refusal);
  expect(sent).toBeUndefined();
  expect(world.service.uploads).toEqual([]);
});

const MIXED_PACK = {
  'node_modules/@sherlo/web/index.js': `export async function packScenes() {
  const scenes = [{ id: 'cart--full' }, { id: 'cli--help', openAsAgent: '/agent' }];
  return {
    scenesJson: JSON.stringify({ version: 2, scenes }),
    siteTarGz: Buffer.from('${SITE}', 'base64'),
    sceneNames: ['cart/full', 'cli/help'],
  };
}
export async function closeBrowser() {}
`,
};

it('opens a test of both kinds of scene when each has a device', async () => {
  const { sent } = await testOn([{ id: 'web.desktop' }, { id: 'web.agent' }], {}, MIXED_PACK);

  expect(sent.map(({ id }: { id: string }) => id)).toEqual(['web.desktop', 'web.agent']);
});

it.each([
  ['web.desktop', 'terminal scenes: cli--help.', '"web.person" or "web.agent"'],
  ['web.person', 'page scenes: cart--full.', '"web.mobile" or "web.desktop"'],
])('refuses a run on %s alone before any upload', async (id, names, toAdd) => {
  const { said, sent } = await testOn([{ id }], {}, MIXED_PACK);

  expect(said).toContain(names);
  expect(said).toContain(toAdd);
  expect(sent).toBeUndefined();
  expect(world.service.uploads).toEqual([]);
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
