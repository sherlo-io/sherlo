/**
 * `sherlo test` when the app build the service already holds can take the new bundle: what the
 * service is asked and told, when no new test starts, and when the app is built again instead.
 */
import path from 'path';
import type { Platform } from '@sherlo/api-types';
import { PROJECT_API_TOKEN_LENGTH } from '@sherlo/shared';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openOutsideWorld, type OutsideWorld } from '../../../__tests__/outsideWorld';
import type { ProjectFiles } from '../../../__tests__/outsideWorld/project';
import { buildSettingsDigest } from '../../../helpers/buildSettings';
import { parseStagedGateRefusal, stagedRun } from '..';
import { keysTheApiRejects } from './openBuildPlatformConfigKeys';

// Only the cases that read git facts make a repository; elsewhere git is not started to say none.
vi.mock('../../../helpers/runShellCommand/executeCommand', async (load) =>
  (await import('../../../__tests__/outsideWorld/gitOutsideRepository')).withoutGitStarts(load)
);

const TOKEN = `${'s'.repeat(PROJECT_API_TOKEN_LENGTH)}tm0000017`;
const IPHONE = { id: 'iphone.15', osVersion: '17' };
const PIXEL = { id: 'pixel.7', osVersion: '14' };

const APP_FILES: ProjectFiles = {
  'package.json': {
    name: 'my-app',
    main: 'index.js',
    dependencies: { 'react-native': '0.76.0', '@sherlo/react-native-storybook': '2.0.0' },
  },
  'app.json': {
    expo: { ios: { bundleIdentifier: 'com.my.app' }, android: { package: 'com.my.app.android' } },
  },
  'yarn.lock': 'react-native@0.76.0:\n  version "0.76.0"\n',
  '.gitignore': 'node_modules\n.sherlo\n',
  'src/Button.stories.tsx': 'export default { component: Button };\n',
  'android/gradle.properties': 'hermesEnabled=true\n',
  'ios/Podfile': 'use_react_native!(:hermes_enabled => true)\n',
  'node_modules/react-native/package.json': { name: 'react-native', version: '0.76.0' },
  'node_modules/@sherlo/react-native-storybook/package.json': {
    name: '@sherlo/react-native-storybook',
    version: '2.0.0',
  },
  'node_modules/@sherlo/react-native-storybook/index.js': '',
  'node_modules/@sherlo/react-native-storybook/ios/Resources/assets/sherlo-core.js': 'ios core',
  'node_modules/@sherlo/react-native-storybook/android/src/main/assets/sherlo-core.js': 'core',
};

let world: OutsideWorld;

beforeEach(async () => {
  world = await openOutsideWorld();
  process.env.SHERLO_TOKEN = TOKEN;
  gateAnswers(() => fast());
  offerSlots({ android: slots('android'), ios: slots('ios') });
  world.service.answer('openBuild', { build: { index: 12 } });
  bundlerMakes('android');
  bundlerMakes('ios');
});
afterEach(() => world.close());

const fast = (extra: object = {}) => ({ outcome: 'fast', diff: [], ...extra });

const REFUSED = { outcome: 'not-stageable', diff: [] };

/** The gate's answer to each question, from what the question says. */
const gateAnswers = (answer: (question: any) => object) =>
  world.service.answer('checkStagedGate', (variables: any) => answer(variables));

const slot = (name: string) => ({ s3Key: name, url: world.service.uploadUrl(name) });

const slots = (platform: Platform) => ({
  jsBundle: slot(`${platform}/bundle`),
  assets: slot(`${platform}/assets`),
  manifest: slot(`${platform}/module-map`),
  phoneSide: slot(`${platform}/phone-side`),
});

const offerSlots = (stagedPresignedUploadUrls: object) =>
  world.service.answer('getStagedUploadUrls', { stagedPresignedUploadUrls });

/** The project's bundler: writes the bundle and its module map, as the real one does. */
function bundlerMakes(platform: Platform) {
  world.programs.on('npx', {
    argsInclude: ['react-native bundle', `--platform ${platform}`],
    writes: [
      { afterFlag: '--bundle-output', content: `// the ${platform} bundle\n`.padEnd(20_000) },
      {
        path: 'node_modules/.cache/sherlo/module-manifest.json',
        content: JSON.stringify({
          version: 1,
          header: {},
          moduleHashes: { './src/Button.stories.tsx': platform },
          storyClosures: { './src/Button.stories.tsx': ['./src/Button.stories.tsx'] },
          storyCounts: { './src/Button.stories.tsx': 3 },
        }),
      },
    ],
  });
}

function app(config: object = {}, { git = false, files = {} as ProjectFiles } = {}) {
  return world.project(
    { ...APP_FILES, 'sherlo.config.json': { devices: [IPHONE, PIXEL], ...config }, ...files },
    { git, gradlew: true }
  );
}

/** A dependency named and never installed: the app build's fingerprint cannot be computed. */
const NOT_INSTALLED: ProjectFiles = {
  'package.json': { name: 'my-app', main: 'index.js', dependencies: { 'left-out': '1.0.0' } },
};

/** `npx sherlo test`, on the road that sends only a bundle. */
const push = (options: Record<string, unknown> = {}) =>
  world.run(() => stagedRun(options as never));

const variablesOf = (operation: string): any[] =>
  world.service.requests(operation).map(({ variables }) => variables);

const openedTest = () => variablesOf('openBuild').at(-1);

/** The questions asked once the bundles exist, so they can name them. */
const bundleQuestions = () => variablesOf('checkStagedGate').filter(({ bundleHash }) => bundleHash);

it('the request holds only what the API takes', async () => {
  offerSlots({ ios: slots('ios'), android: { jsBundle: slot('android/bundle') } });
  app({}, { git: true });

  const run = await push({ gitBranch: 'release', message: 'a message' });

  expect(run.error).toBeUndefined();
  const request = openedTest();
  expect(keysTheApiRejects(request.buildRunConfig.ios)).toEqual([]);
  expect(keysTheApiRejects(request.buildRunConfig.android)).toEqual([]);
  expect(request.buildRunConfig.ios).toMatchObject({
    jsBundleS3Key: 'ios/bundle',
    manifestS3Key: 'ios/module-map',
    phoneSideS3Key: 'ios/phone-side',
    bundleSizeMb: expect.any(Number),
    bundleHash: expect.any(String),
  });
  expect(request.buildRunConfig.ios).not.toHaveProperty('baseReference');
  expect(request.buildRunConfig.android).toMatchObject({ jsBundleS3Key: 'android/bundle' });
  expect(request.buildRunConfig.android).not.toHaveProperty('manifestS3Key');
  expect(request.buildRunConfig.android).not.toHaveProperty('phoneSideS3Key');
  expect(request.message).toBe('a message');
  expect(request.gitInfo).toMatchObject({ branchName: 'release', commitName: 'first commit' });
  expect(Object.keys(request.baseFingerprints).sort()).toEqual(['android', 'ios']);
  expect(Object.keys(request.gateMetadata).sort()).toEqual(['android', 'ios']);
});

it('the same code is not tested twice', async () => {
  const answerSameCode = (indexOf: Partial<Record<Platform, number>>) =>
    gateAnswers(({ platform, bundleHash }) =>
      fast(bundleHash ? { sameCodeBuildIndex: indexOf[platform as Platform] } : {})
    );
  app();

  answerSameCode({ ios: 5, android: 5 });
  const same = await push();

  expect(same.error).toBeUndefined();
  expect(same.output).toContain(
    'Nothing changed since the last test on this branch, so no new test started. See that test: '
  );
  expect(same.value!.url).toContain('5');
  expect(same.output).toContain(same.value!.url);
  expect(world.service.uploads).toEqual([]);
  expect(variablesOf('openBuild')).toEqual([]);

  // Platforms that name different tests, or one that names none, are tested as usual.
  answerSameCode({ ios: 5, android: 6 });
  await push();
  answerSameCode({ ios: 5 });
  const oneNamed = await push();

  expect(oneNamed.output).not.toContain('Nothing changed');
  expect(variablesOf('openBuild')).toHaveLength(2);

  // A job of a split run still joins it: the other job may have changed.
  answerSameCode({ ios: 5 });
  world.service.answer('joinBuild', { build: { index: 7 }, waitingFor: ['android'] });
  const splitJob = await push({ platform: 'ios', runId: 'one-ci-run' });

  expect(splitJob.error).toBeUndefined();
  expect(splitJob.output).not.toContain('Nothing changed');
  const [joined] = variablesOf('joinBuild');
  expect(joined.buildRunConfig.ios.bundleHash).toBe(bundleQuestions().at(-1).bundleHash);
});

it('the same-code question carries the test scope', async () => {
  const buildSettings = { env: { API_URL: 'https://staging.example.com' } };
  const scope = { include: ['Button'], exclude: ['Card'] };
  app({ devices: [IPHONE], ...scope, build: buildSettings }, { git: true });

  await push();

  const probes = variablesOf('checkStagedGate').filter(({ bundleHash }) => !bundleHash);
  expect(probes).toHaveLength(1);
  expect(probes[0]).not.toHaveProperty('gitBranch');
  const ios = bundleQuestions().find(({ platform }) => platform === 'ios');
  expect(ios).toMatchObject({
    gitBranch: 'main',
    include: ['Button'],
    exclude: ['Card'],
    devices: openedTest().buildRunConfig.ios.devices,
    buildSettingsDigest: buildSettingsDigest(buildSettings, 'ios'),
  });
  expect(ios.buildSettingsDigest).not.toBe(buildSettingsDigest({}, 'ios'));
  expect(openedTest().buildSettingsDigests.ios).toBe(ios.buildSettingsDigest);

  app({ devices: [IPHONE] });
  await push();

  expect(bundleQuestions().at(-1)).toMatchObject({ include: [], exclude: [] });
});

it("the server's refusal is read as sent", () => {
  const read = (message: string) => parseStagedGateRefusal({ message });

  expect(read('STAGED_GATE_REFUSAL|full-build-needed|android|engineClass,assetInventory')).toEqual({
    outcome: 'full-build-needed',
    platform: 'android',
    diff: ['engineClass', 'assetInventory'],
  });
  expect(read('STAGED_GATE_REFUSAL|full-build-needed|ios|sdkProtocolVersion')!.diff).toEqual([
    'sdkProtocolVersion',
  ]);
  for (const empty of [
    'STAGED_GATE_REFUSAL|not-stageable|ios|',
    'STAGED_GATE_REFUSAL|not-stageable|ios',
  ]) {
    expect(read(empty)).toEqual({ outcome: 'not-stageable', platform: 'ios', diff: [] });
  }
  expect(parseStagedGateRefusal('STAGED_GATE_REFUSAL|not-stageable|ios')).not.toBeNull();
  for (const other of [{ message: 'Something|else|with|pipes' }, {}, undefined, null, 42]) {
    expect(parseStagedGateRefusal(other)).toBeNull();
  }
});

it('a refused bundle goes on to an app build', async () => {
  const javaHome = path.join(world.root, 'jdk');
  process.env.JAVA_HOME = javaHome;
  world.programs.placeIn(path.join(javaHome, 'bin'), 'java');
  world.programs.on('java', { stderr: 'openjdk version "17.0.1"' });
  world.programs.on('gradlew', { stderr: 'the gradle build broke', code: 1 });
  const gradleRuns = () => world.programs.calls('gradlew').length;
  app({ devices: [PIXEL] });

  // Refused before anything is bundled.
  gateAnswers(() => REFUSED);
  const atOnce = await push();
  expect(atOnce.exitCode).not.toBe(0);
  expect(gradleRuns()).toBe(1);
  expect(world.programs.calls('npx').filter(({ args }) => args.includes('bundle'))).toEqual([]);

  // Refused once the service sees the bundle, outside a repository: git is asked once.
  gateAnswers(({ bundleHash }) => (bundleHash ? REFUSED : fast()));
  app({ devices: [PIXEL] }, { git: false });
  const afterBundling = await push();
  expect(gradleRuns()).toBe(2);
  expect(afterBundling.output.split('not a git repository')).toHaveLength(2);

  // Refused when the test is opened.
  gateAnswers(() => fast());
  world.service.refuse('openBuild', {
    errorType: 'BadRequest',
    message: 'STAGED_GATE_REFUSAL|full-build-needed|android|engineClass',
  });
  app({ devices: [PIXEL] });
  await push();
  expect(gradleRuns()).toBe(3);

  // No fingerprint can be computed: the login is checked before the long build.
  app({ devices: [PIXEL] }, { files: NOT_INSTALLED });
  const questions = variablesOf('checkStagedGate').length;
  const notAccepted = { errorType: 'Unauthorized', message: 'the login is not accepted' };
  world.service.refuse('getNextBuildInfo', notAccepted);
  const badLogin = await push();
  expect(badLogin.error!.message).toContain(notAccepted.message);
  expect(gradleRuns()).toBe(3);
  world.service.answer('getNextBuildInfo', { nextBuildIndex: 12, binariesInfo: {} });
  await push();
  expect(gradleRuns()).toBe(4);
  expect(variablesOf('checkStagedGate')).toHaveLength(questions);
});

it('an error from the service stops the run and builds no app', async () => {
  world.service.refuse('checkStagedGate', {
    errorType: 'Unauthorized',
    message: 'Invalid token',
  });
  app();

  const run = await push();

  expect(run.exitCode).not.toBe(0);
  expect(run.output).not.toContain('native-needed');
  expect(world.programs.calls('gradlew')).toEqual([]);
  expect(world.programs.calls('npx').filter(({ args }) => args.includes('bundle'))).toEqual([]);
  expect(world.service.requests('openBuild')).toEqual([]);
});

it("a person's login uses the project of the config", async () => {
  delete process.env.SHERLO_TOKEN;
  const token = 'sht_stagedlogintoken00000000000000';
  world.savedLogins({ [world.service.url]: { email: 'anna@example.com', token } });
  app({ projectId: 'k3j9x2ab/4' });

  const run = await push();

  expect(run.error).toBeUndefined();
  expect(openedTest()).toMatchObject({ teamId: 'k3j9x2ab', projectIndex: 4 });
  expect(world.service.requests('openBuild')[0].headers.authorization).toContain(token);
});

it('--bundle-dir and --emit-bundle-dir are not taken together', async () => {
  app();

  const run = await push({ bundleDir: 'in', emitBundleDir: 'out' });

  expect(run.error!.message).toContain('`--bundle-dir` accepts a prebuilt bundle');
  expect(world.service.requests()).toEqual([]);
  expect(world.programs.calls('npx')).toEqual([]);
});
