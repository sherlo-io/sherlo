/**
 * THE CONFIG STEP OF `sherlo init`: what it writes into `sherlo.config.json`, a file the customer
 * commits, and which phone it picks.
 *
 * The code runs for real against the faked outside world (`src/__tests__/outsideWorld`): the
 * service takes the progress report, and `npx` stands for Expo's own config command.
 */
import fs from 'fs';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { openOutsideWorld, type OutsideWorld } from '../../../../__tests__/outsideWorld';
import type { ProjectFiles } from '../../../../__tests__/outsideWorld/project';
import { config } from '..';

const PROJECT = 'k3j9x2ab/4';
const CONFIG_FILE = 'sherlo.config.json';
const ANDROID_13_PHONE = [{ id: 'pixel.7.pro', osVersion: '13' }];
const ANDROID_14_PHONE = [{ id: 'pixel.8', osVersion: '14' }];

let world: OutsideWorld;

beforeEach(async () => {
  world = await openOutsideWorld();
  world.service.answer('trackCliInit', { sessionId: 'session-1' });
});
afterEach(() => world.close());

it('the config gets the project and never a token', async () => {
  world.project();
  const created = await runConfigStep();

  expect(written()).toEqual({ projectId: PROJECT, devices: ANDROID_13_PHONE });
  expect(created.output).toMatch(/Created config +sherlo\.config\.json$/m);
  expect(created.output).not.toContain('Pixel');
  expect(created.output).not.toContain('token');

  // A token an older setup wrote stays in the customer's file, and never leaves the machine.
  const olderToken = `${'c'.repeat(32)}k3j9x2ab2`;
  world.project({
    [CONFIG_FILE]: { token: olderToken, projectId: 'k3j9x2ab/2', devices: ANDROID_13_PHONE },
  });
  await runConfigStep();

  expect(written()).toEqual({ token: olderToken, projectId: PROJECT, devices: ANDROID_13_PHONE });
  const reports = JSON.stringify(world.service.requests('trackCliInit').map((r) => r.variables));
  expect(reports).toContain('updated');
  expect(reports).not.toContain(olderToken);
});

it("a rerun keeps the customer's devices", async () => {
  const theirs = {
    projectId: 'k3j9x2ab/2',
    devices: [{ id: 'iphone.15', osVersion: '17.5' }],
    include: ['Button'],
  };
  world.project({ [CONFIG_FILE]: theirs });

  const updated = await runConfigStep();

  expect(written()).toEqual({ ...theirs, projectId: PROJECT });
  expect(updated.output).toContain('Updated config');

  // The same project: the file is not written again, so the customer's own layout stays.
  const layout = JSON.stringify({ ...theirs, projectId: PROJECT });
  fs.writeFileSync(CONFIG_FILE, layout);

  const again = await runConfigStep();

  expect(fs.readFileSync(CONFIG_FILE, 'utf8')).toBe(layout);
  expect(again.output).toContain('(already done)');
  expect(again.output).not.toContain('Updated config');

  // A file that names the project but holds no device still gets one.
  world.project({ [CONFIG_FILE]: { projectId: PROJECT, devices: [] } });
  await runConfigStep();

  expect(written().devices).toEqual(ANDROID_13_PHONE);
});

const lowestAndroidPlugin = (minSdkVersion: number) => [
  'expo-build-properties',
  { android: { minSdkVersion } },
];
const APP_JSON_34 = { expo: { plugins: [lowestAndroidPlugin(34)] } };
const APP_CONFIG = 'export default {};\n';
const RESOLVED_34 = JSON.stringify({ plugins: ['expo-router', lowestAndroidPlugin(34)] });

it.each<{ case: string; files: ProjectFiles; expo?: string; phone: typeof ANDROID_13_PHONE }>([
  { case: 'a plain app', files: {}, phone: ANDROID_13_PHONE },
  {
    case: '33 in build.gradle',
    files: { 'android/build.gradle': 'ext {\n  minSdkVersion = 33\n}\n' },
    phone: ANDROID_13_PHONE,
  },
  {
    case: '24 in the app build.gradle',
    files: { 'android/app/build.gradle': 'defaultConfig {\n  minSdk 24\n}\n' },
    phone: ANDROID_13_PHONE,
  },
  {
    case: 'a value that is no number',
    files: { 'android/build.gradle': 'ext {\n  minSdkVersion = rootProject.ext.min\n}\n' },
    phone: ANDROID_13_PHONE,
  },
  {
    case: '34 in build.gradle',
    files: { 'android/build.gradle': 'buildscript {\n  ext {\n    minSdkVersion = 34\n  }\n}\n' },
    phone: ANDROID_14_PHONE,
  },
  {
    case: '34 in gradle.properties',
    files: { 'android/gradle.properties': 'org.gradle.jvmargs=-Xmx2g\nminSdkVersion=34\n' },
    phone: ANDROID_14_PHONE,
  },
  { case: '34 in app.json', files: { 'app.json': APP_JSON_34 }, phone: ANDROID_14_PHONE },
  {
    case: '34 in app.config.ts',
    files: { 'app.config.ts': APP_CONFIG },
    expo: RESOLVED_34,
    phone: ANDROID_14_PHONE,
  },
  {
    case: '34 in app.config.js',
    files: { 'app.config.js': APP_CONFIG },
    expo: RESOLVED_34,
    phone: ANDROID_14_PHONE,
  },
  {
    case: 'an app.config Expo cannot read',
    files: { 'app.config.ts': APP_CONFIG },
    phone: ANDROID_13_PHONE,
  },
  {
    case: "app.json's plugins are read before app.config",
    files: { 'app.json': APP_JSON_34, 'app.config.js': APP_CONFIG },
    expo: JSON.stringify({ plugins: [lowestAndroidPlugin(24)] }),
    phone: ANDROID_14_PHONE,
  },
])('the default device follows the lowest Android: $case', async ({ files, expo, phone }) => {
  world.project(files);
  world.programs.on('npx', expo ? { stdout: expo } : { stderr: 'expo is not installed', code: 1 });

  const run = await runConfigStep();

  expect(run.error).toBeUndefined();
  expect(written().devices).toEqual(phone);
});

it('a web app gets no devices, a rerun leaves its file, and devices it has stay', async () => {
  world.project();
  await runConfigStep({ needsDevices: false });
  expect(written()).toEqual({ projectId: PROJECT });

  const layout = fs.readFileSync(CONFIG_FILE, 'utf8');
  const again = await runConfigStep({ needsDevices: false });
  expect(again.output).toContain('(already done)');
  expect(fs.readFileSync(CONFIG_FILE, 'utf8')).toBe(layout);

  world.project({ [CONFIG_FILE]: { projectId: 'k3j9x2ab/2', devices: ANDROID_14_PHONE } });
  await runConfigStep({ needsDevices: false });
  expect(written()).toEqual({ projectId: PROJECT, devices: ANDROID_14_PHONE });
});

function runConfigStep(options: { needsDevices?: boolean } = {}) {
  return world.run(() => config({ sessionId: null, projectId: PROJECT, ...options }));
}

function written(): Record<string, unknown> {
  return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
}
