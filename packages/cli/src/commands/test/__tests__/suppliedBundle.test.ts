/**
 * `sherlo test --emit-bundle-dir` bundles the app into a folder, and `sherlo test --bundle-dir`
 * sends that folder from a machine that never bundles: what is sent, and what is refused.
 */
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import type { Platform } from '@sherlo/api-types';
import { PROJECT_API_TOKEN_LENGTH } from '@sherlo/shared';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openOutsideWorld, type OutsideWorld } from '../../../__tests__/outsideWorld';
import type { ProjectFiles } from '../../../__tests__/outsideWorld/project';
import { stagedRun } from '..';

// The app here is no git repository, so git is not started to say so.
vi.mock('../../../helpers/runShellCommand/executeCommand', async (load) =>
  (await import('../../../__tests__/outsideWorld/gitOutsideRepository')).withoutGitStarts(load)
);

const TOKEN = `${'s'.repeat(PROJECT_API_TOKEN_LENGTH)}tm0000017`;
const IPHONE = { id: 'iphone.15', osVersion: '17' };
const PIXEL = { id: 'pixel.7', osVersion: '14' };
const GENERATED = '.rnstorybook/storybook.requires.ts';
const STORYBOOK_MAIN = '.rnstorybook/main.ts';

const lockfile = (versions: { reactNative: string; sdk: string }) =>
  [
    ['react-native', versions.reactNative],
    ['metro', '0.81.0'],
    ['@sherlo/react-native-storybook', versions.sdk],
  ]
    .map(([name, version]) => `"${name}@^${version}":\n  version "${version}"\n`)
    .join('\n');

const APP_FILES: ProjectFiles = {
  'package.json': {
    name: 'my-app',
    main: 'index.js',
    dependencies: { 'react-native': '0.76.0', '@sherlo/react-native-storybook': '2.0.0' },
  },
  'app.json': {
    expo: { ios: { bundleIdentifier: 'com.my.app' }, android: { package: 'com.my.app.android' } },
  },
  'yarn.lock': lockfile({ reactNative: '0.76.0', sdk: '2.0.0' }),
  'src/App.tsx': 'export default () => null;\n',
  'src/Button.stories.tsx': 'export default { component: Button };\n',
  [STORYBOOK_MAIN]: "export default { stories: ['../src/**/*.stories.tsx'] };\n",
  [GENERATED]: '// generated from main.ts\n',
  'android/gradle.properties': 'hermesEnabled=true\n',
  'ios/Podfile': 'use_react_native!(:hermes_enabled => true)\n',
  'node_modules/react-native/package.json': { name: 'react-native', version: '0.76.0' },
  // A binary only the bundling machine's system installs.
  'node_modules/@esbuild/darwin-arm64/package.json': {
    name: '@esbuild/darwin-arm64',
    version: '0.27.3',
  },
  'node_modules/@sherlo/react-native-storybook/package.json': {
    name: '@sherlo/react-native-storybook',
    version: '2.0.0',
  },
  'node_modules/@sherlo/react-native-storybook/index.js': '',
};

let world: OutsideWorld;
let project: string;
let folder: string;

beforeEach(async () => {
  world = await openOutsideWorld();
  process.env.SHERLO_TOKEN = TOKEN;
  folder = path.join(world.root, 'supplied');
  world.service.answer('checkStagedGate', { outcome: 'fast', diff: [] });
  world.service.answer('getStagedUploadUrls', {
    stagedPresignedUploadUrls: { android: slots('android'), ios: slots('ios') },
  });
  world.service.answer('openBuild', { build: { index: 12 } });
  bundlerMakes('android');
  bundlerMakes('ios');
});
afterEach(() => world.close());

const slot = (name: string) => ({ s3Key: name, url: world.service.uploadUrl(name) });

const slots = (platform: Platform) => ({
  jsBundle: slot(`${platform}/bundle`),
  assets: slot(`${platform}/assets`),
  manifest: slot(`${platform}/module-map`),
});

/** The project's bundler: the bundle, a picture, and the module map beside them. */
function bundlerMakes(platform: Platform, { picture = true, moduleMap = true } = {}) {
  world.programs.on('npx', {
    argsInclude: ['react-native bundle', `--platform ${platform}`],
    writes: [
      { afterFlag: '--bundle-output', content: `// the ${platform} bundle\n`.padEnd(20_000) },
      ...(picture ? [{ afterFlag: '--assets-dest', path: 'logo.png', content: 'a picture' }] : []),
      ...(moduleMap
        ? [
            {
              path: 'node_modules/.cache/sherlo/module-manifest.json',
              content: JSON.stringify({
                version: 1,
                header: {
                  generatedFiles: {
                    [GENERATED]: { generatedBy: 'storybook', inputs: [STORYBOOK_MAIN] },
                  },
                },
                moduleHashes: {
                  'src/App.tsx': platform,
                  'src/Button.stories.tsx': platform,
                  [GENERATED]: platform,
                },
                storyClosures: { 'src/Button.stories.tsx': ['src/Button.stories.tsx'] },
              }),
            },
          ]
        : []),
    ],
  });
}

const app = (devices: object[] = [IPHONE]) =>
  (project = world.project({ ...APP_FILES, 'sherlo.config.json': { devices } }));

const push = (options: Record<string, unknown>) => world.run(() => stagedRun(options as never));
const emit = () => push({ emitBundleDir: folder });
const supply = () => push({ bundleDir: folder });

const inProject = (file: string) => path.join(project, file);
const inFolder = (file: string) => path.join(folder, file);
const sidecar = (platform: Platform) =>
  JSON.parse(fs.readFileSync(inFolder(`bundle-sidecar.${platform}.json`), 'utf8'));
const bundlerRuns = () => world.programs.calls('npx').filter(({ args }) => args.includes('bundle'));
const openedTest = () => world.service.requests('openBuild').at(-1)!.variables as any;
const uploaded = (name: string) => world.service.uploads.find((each) => each.name === name)!.body;

it('a supplied bundle is sent with no install', async () => {
  app();
  expect((await emit()).error).toBeUndefined();
  const bundled = bundlerRuns().length;

  // A bare checkout: nothing installed, and the generated file was never made.
  fs.rmSync(inProject('node_modules'), { recursive: true });
  fs.rmSync(inProject(GENERATED));
  const run = await supply();

  expect(run.error).toBeUndefined();
  expect(run.output).toContain(run.value!.url);
  expect(bundlerRuns()).toHaveLength(bundled);
  expect(openedTest().gateMetadata.ios).toEqual(sidecar('ios').gateMetadata);
  expect(openedTest().baseFingerprints.ios).toBe(sidecar('ios').baseFingerprint.hash);
});

it('an incomplete folder names every missing piece', async () => {
  app();

  const nowhere = await supply();
  expect(nowhere.error!.message).toContain('The supplied bundle directory does not exist');

  await emit();
  fs.rmSync(inFolder('module-manifest.ios.json'));
  fs.rmSync(inFolder('bundle-sidecar.ios.json'));
  const twoGone = (await supply()).error!.message;
  expect(twoGone).toContain('the module manifest: ');
  expect(twoGone).toContain('the sidecar: ');
  expect(twoGone).not.toContain('the bundle: ');

  fs.rmSync(inFolder('bundle.ios.js'));
  expect((await supply()).error!.message).toContain('the bundle: ');

  world.project({ ...APP_FILES, 'sherlo.config.json': { devices: [PIXEL] } });
  expect((await supply()).error!.message).toContain('has no complete android bundle');
  expect(world.service.uploads).toEqual([]);
});

it('a bundle that does not match is refused by field: every changed one at once', async () => {
  app();
  await emit();

  fs.appendFileSync(inFolder('bundle.ios.js'), '// changed by hand\n');
  fs.appendFileSync(inFolder('module-manifest.ios.json'), '\n');
  fs.rmSync(inFolder('assets.ios'), { recursive: true });
  fs.writeFileSync(inProject('src/App.tsx'), 'export default () => 1;\n');
  fs.rmSync(inProject('src/Button.stories.tsx'));
  fs.writeFileSync(inProject('babel.config.js'), 'module.exports = {};\n');
  fs.writeFileSync(inProject('yarn.lock'), lockfile({ reactNative: '0.77.0', sdk: '3.0.0' }));
  const run = await supply();

  expect(run.exitCode).toBe(1);
  for (const named of [
    'bundle does not match this project.',
    'bundle contents: ',
    'module manifest contents: ',
    'assets: the directory holds 0 asset(s), but its sidecar recorded 1',
    'React Native version: the bundle was built with 0.76.0, this project has 0.77.0',
    'Sherlo SDK protocol version: the bundle was built with 2.0.0, this project has 3.0.0',
    'Babel config: the bundle was built with none',
    'the packages resolved in yarn.lock differ',
    '~ react-native 0.76.0 -> 0.77.0',
    'app source: ',
    '~ src/App.tsx ',
    '-> missing',
  ]) {
    expect(run.error!.message).toContain(named);
  }
  // The fix is a new bundle folder, never an app file built by hand.
  expect(run.error!.message).not.toContain('--android <path>');
  expect(world.service.uploads).toEqual([]);
});

const rewriteSidecar = (change: object) =>
  fs.writeFileSync(
    inFolder('bundle-sidecar.ios.json'),
    JSON.stringify({ ...sidecar('ios'), ...change })
  );

it.each([
  [
    'a bundle made for the other platform',
    () => rewriteSidecar({ platform: 'android' }),
    'platform: the sidecar says this bundle was built for android',
  ],
  [
    'a sidecar from a newer CLI',
    () => rewriteSidecar({ sidecarVersion: 99 }),
    'declares version 99',
  ],
  [
    'a sidecar that cannot be read',
    () => fs.writeFileSync(inFolder('bundle-sidecar.ios.json'), 'not json'),
    'is not valid JSON',
  ],
  [
    'a module map that is not one',
    () => fs.writeFileSync(inFolder('module-manifest.ios.json'), '{}'),
    'is not a valid manifest',
  ],
  [
    'dependencies now read from another file',
    () => fs.rmSync(inProject('yarn.lock')),
    "read from yarn.lock, this project's from node_modules",
  ],
  [
    'an edited input of a generated file',
    () => fs.writeFileSync(inProject(STORYBOOK_MAIN), 'export default { stories: [] };\n'),
    '~ .rnstorybook/main.ts ',
  ],
])('a bundle that does not match is refused by field: %s', async (_case, spoil, named) => {
  app();
  await emit();

  spoil();
  const run = await supply();

  expect(run.error!.message).toContain(named);
  expect(world.service.uploads).toEqual([]);
});

it('a changed native base is only noted', async () => {
  app();
  await emit();
  const recorded = sidecar('ios').baseFingerprint.hash;

  expect((await supply()).output).not.toContain('different native base');

  fs.appendFileSync(inProject('ios/Podfile'), "pod 'Extra'\n");
  const run = await supply();

  expect(run.error).toBeUndefined();
  expect(run.output).toContain('built beside a different native base');
  expect(openedTest().baseFingerprints.ios).not.toBe(recorded);
  expect(world.service.requests('openBuild')).toHaveLength(2);
});

it('emitting needs a module map and replaces old output', async () => {
  app();
  bundlerMakes('ios', { moduleMap: false });
  const without = await emit();
  expect(without.error!.message).toContain('No module manifest was produced for the ios bundle.');

  bundlerMakes('ios');
  await emit();
  expect(fs.existsSync(inFolder('assets.ios/logo.png'))).toBe(true);

  bundlerMakes('ios', { picture: false });
  await emit();

  expect(fs.existsSync(inFolder('assets.ios/logo.png'))).toBe(false);
  expect((await supply()).error).toBeUndefined();
});

it('an emitted folder round-trips byte for byte', async () => {
  app([IPHONE, PIXEL]);
  const emitted = await emit();

  // Writing the folder asks the service nothing.
  expect(emitted.error).toBeUndefined();
  expect(world.service.requests()).toEqual([]);

  expect((await supply()).error).toBeUndefined();
  for (const platform of ['android', 'ios'] as const) {
    const bundle = fs.readFileSync(inFolder(`bundle.${platform}.js`));
    expect(bundle.toString()).toBe(`// the ${platform} bundle\n`.padEnd(20_000));
    expect(uploaded(`${platform}/bundle`).equals(bundle)).toBe(true);
    expect(zlib.gunzipSync(uploaded(`${platform}/module-map`))).toEqual(
      fs.readFileSync(inFolder(`module-manifest.${platform}.json`))
    );
    expect(uploaded(`${platform}/assets`).length).toBeGreaterThan(0);
  }
});
