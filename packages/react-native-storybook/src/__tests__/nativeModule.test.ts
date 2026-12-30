/**
 * What the SDK makes of the native module under it: none at all, a build of another version, and
 * what each build answers. Only React Native is faked.
 */

import {
  cpSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import {
  __getNativeErrors,
  __getPhoneCalls,
  __resetPhone,
  __resetSealedCoreNative,
  __setPhone,
  type PhoneSetup,
} from './__mocks__/react-native';

const SRC = path.resolve(__dirname, '..');
const { JS_MODULE_VERSION } = JSON.parse(
  readFileSync(path.join(SRC, 'sdk-compatibility.json'), 'utf8')
);

const DEFAULTS = {
  stabilization: {
    requiredMatches: 3,
    minScreenshotsCount: 3,
    intervalMs: 500,
    timeoutMs: 5_000,
    saveScreenshots: true,
    threshold: 0,
    includeAA: true,
  },
  scrollableFallbackDelayMs: 3000,
  storyRenderedTimeoutMs: 5000,
  paintBarrierTimeoutMs: 1000,
  paintBarrierPerScrollPart: true,
};

/** The phone a case lays, and the React Native the SDK will then import. */
async function layPhone(setup: PhoneSetup = {}) {
  __setPhone(setup);
  __resetSealedCoreNative();
  delete (globalThis as any).__SHERLO_CORE__;
  vi.resetModules();
  return (await import('react-native')) as any;
}

async function sherloModuleOn(setup: PhoneSetup = {}) {
  await layPhone(setup);
  return (await import('../SherloModule')).default;
}

afterEach(() => {
  __resetPhone();
  __resetSealedCoreNative();
  vi.restoreAllMocks();
});

it("with no native module every public call is safe and answers the app's defaults", async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  await layPhone({ absent: true });
  const SherloModule = (await import('../SherloModule')).default;
  const sdk = await import('../index');

  expect(sdk.isRunningVisualTests).toBe(false);
  expect(sdk.isStorybookMode).toBe(false);
  expect(() => sdk.openStorybook()).not.toThrow();

  expect(SherloModule.isTurboModule).toBe(false);
  expect(SherloModule.getMode()).toBe('default');
  expect(SherloModule.getNativeVersion()).toBeNull();
  expect(SherloModule.getLastState()).toBeUndefined();
  expect(SherloModule.getConfig()).toEqual(DEFAULTS);
  expect(SherloModule.getConfigOrDefault()).toEqual(DEFAULTS);
  expect(() => {
    SherloModule.sendNativeError('ERROR_CODE', 'message');
    SherloModule.openStorybook();
    SherloModule.toggleStorybook();
    SherloModule.notifyGetStorybookCalled();
  }).not.toThrow();
  expect(await SherloModule.isScrollable()).toEqual({ scrollable: false });
  expect((await SherloModule.scrollToCheckpoint(0, 0, 10)).reachedBottom).toBe(true);
  expect(await SherloModule.stabilize(3, 3, 500, 5000, true, 0, true)).toBe(true);
  expect(__getPhoneCalls()).toEqual([]);
});

it('a missing or old native version fails once, and an SDK older than the installed package warns', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const failing = [
    [null, 'Sherlo native version is missing. Required minimum: 3.0.0. Please rebuild the app.'],
    [
      '2.9.9',
      'Sherlo native version 2.9.9 is below the required minimum 3.0.0. Please rebuild the app.',
    ],
  ] as const;

  for (const [nativeVersion, message] of failing) {
    await layPhone({ constants: { nativeVersion } });
    const { default: check } = await import('../checkSdkCompatibility');

    expect([nativeVersion, check(), check()]).toEqual([nativeVersion, false, false]);
    expect(__getNativeErrors()).toEqual([['ERROR_SDK_COMPATIBILITY', message]]);
    const [, sent] = __getPhoneCalls().find(([name]) => name === 'sendNativeError')!;
    expect(JSON.parse(sent[2] as string)).toEqual({ jsVersion: JS_MODULE_VERSION, nativeVersion });
  }

  // The minimum names a plain version, and a prerelease of the same one meets it.
  for (const nativeVersion of ['3.0.0', '4.1.0', '3.0.1-beta.2', JS_MODULE_VERSION]) {
    await layPhone({ constants: { nativeVersion } });
    const { default: check } = await import('../checkSdkCompatibility');

    expect([nativeVersion, check()]).toEqual([nativeVersion, true]);
    expect(__getNativeErrors()).toEqual([]);
  }
  expect(warn).not.toHaveBeenCalled();

  // The installed package is a copy of this one, published later than the app was built.
  const installed = realpathSync(mkdtempSync(path.join(tmpdir(), 'sherlo-later-package-')));
  try {
    cpSync(SRC, path.join(installed, 'src'), {
      recursive: true,
      filter: (file) => !file.endsWith('__tests__'),
    });
    for (const folder of ['node_modules', 'mocking-engine']) {
      symlinkSync(path.resolve(SRC, '..', folder), path.join(installed, folder));
    }
    writeFileSync(
      path.join(installed, 'src/sdk-compatibility.json'),
      JSON.stringify({ REQUIRED_MIN_NATIVE_VERSION: '3.0.0', JS_MODULE_VERSION: '3.1.0' })
    );
    await layPhone({ constants: { nativeVersion: '3.0.0' } });
    const { default: check } = await import(
      /* @vite-ignore */ path.join(installed, 'src/checkSdkCompatibility/index.ts')
    );

    expect(check()).toBe(true);
    expect(warn.mock.calls).toEqual([
      [
        'Sherlo: this app was built with SDK 3.0.0, older than the installed package 3.1.0. Rebuild the app.',
      ],
    ]);
  } finally {
    rmSync(installed, { recursive: true, force: true });
  }
});

it('mode and native version are read on both architectures', async () => {
  const turbo = { getSherloConstants: () => ({ mode: 'testing', nativeVersion: '3.2.0' }) };
  const oldConstants = { mode: 'storybook', nativeVersion: '3.1.0' };
  const rows = [
    { registered: turbo, constants: { mode: undefined }, expected: ['testing', '3.2.0', true] },
    { registered: null, constants: oldConstants, expected: ['storybook', '3.1.0', false] },
    {
      registered: { getSherloConstants: () => ({}), getConstants: () => oldConstants },
      constants: {},
      expected: ['storybook', '3.1.0', true],
    },
  ];

  for (const { registered, constants, expected } of rows) {
    const reactNative = await layPhone({ constants });
    reactNative.TurboModuleRegistry.getEnforcing = () => registered;
    const SherloModule = (await import('../SherloModule')).default;

    expect([
      SherloModule.getMode(),
      SherloModule.getNativeVersion(),
      SherloModule.isTurboModule,
    ]).toEqual(expected);
  }
});

it('an older native build locks or leaves focus by platform and who drives', async () => {
  const rows = [
    ['says it locks', 'ios', { fieldsTakeFocus: false, driver: 'capture' }, false],
    ['says it leaves focus alone', 'ios', { fieldsTakeFocus: true, driver: 'runner' }, true],
    ['iOS with a runner, before the answer', 'ios', { driver: 'runner' }, false],
    ['iOS before the driver was named', 'ios', {}, false],
    ['iOS with a capture, before the answer', 'ios', { driver: 'capture' }, true],
    ['Android before the answer', 'android', { driver: 'runner' }, true],
  ] as const;

  for (const [build, os, constants, takesFocus] of rows) {
    const reactNative = await layPhone({ constants });
    reactNative.Platform.OS = os;
    const SherloModule = (await import('../SherloModule')).default;

    expect([build, SherloModule.fieldsTakeFocus()]).toEqual([build, takesFocus]);
  }
});

it('nothing on disk gives the default config, and an empty last state is none', async () => {
  const bare = await sherloModuleOn({ constants: { config: null } });
  expect(() => bare.getConfig()).toThrow('Config is undefined');
  expect(bare.getConfigOrDefault()).toEqual(DEFAULTS);

  const config = { stabilization: { requiredMatches: 7 } };
  const lastState = { nextSnapshot: { viewId: 'a--b' } };
  const written = await sherloModuleOn({
    constants: { config: JSON.stringify(config), lastState: JSON.stringify(lastState) },
  });
  expect(written.getConfig()).toEqual(config);
  expect(written.getConfigOrDefault()).toEqual(config);
  expect(written.getLastState()).toEqual(lastState);

  for (const empty of ['', '{}']) {
    const SherloModule = await sherloModuleOn({ constants: { lastState: empty } });
    expect([empty, SherloModule.getLastState()]).toEqual([empty, undefined]);
  }
});

it('a native build without tap answers null, so the step presses another way', async () => {
  const without = await sherloModuleOn();
  expect(await without.tap(10, 20, 150)).toBeNull();

  const answer = { reachedReact: true, hitTag: 7, hitClass: 'RCTViewComponentView', missing: [] };
  const rows = [
    ['tap', [10, 20, 150], answer],
    ['openStorybook', [], undefined],
  ] as const;

  for (const [method, args, answered] of rows) {
    const SherloModule = await sherloModuleOn({ methods: { [method]: () => answered } });

    expect(await (SherloModule as any)[method](...args)).toEqual(answered);
    expect(__getPhoneCalls()).toContainEqual([method, args]);
  }
});

it('a restart into testing hands native the story and the settings', async () => {
  const SherloModule = await sherloModuleOn();
  const config = SherloModule.getConfigOrDefault();

  SherloModule.openTesting(undefined, config);
  SherloModule.openTesting('comp--story', config);

  expect(__getPhoneCalls()).toEqual([
    ['openTesting', ['', JSON.stringify(config)]],
    ['openTesting', ['comp--story', JSON.stringify(config)]],
  ]);
});
