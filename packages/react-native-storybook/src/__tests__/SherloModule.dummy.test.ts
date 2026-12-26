/**
 * Tests for the dummy SherloModule fallback.
 * When the native module is absent (TurboModule=null, NativeModules.SherloModule=undefined),
 * the SDK must not crash and must return safe defaults so customer apps stay functional.
 */

vi.mock('../isExpoGo', () => ({ default: true }));

import { __getPhoneCalls, __setPhone } from './__mocks__/react-native';

let SherloModule: typeof import('../SherloModule').default;
beforeAll(async () => {
  __setPhone({ absent: true });
  vi.resetModules();
  SherloModule = (await import('../SherloModule')).default;
});

describe('SherloModule dummy (no native module)', () => {
  it('getMode() returns "default"', () => {
    expect(SherloModule.getMode()).toBe('default');
  });

  it('getNativeVersion() returns null', () => {
    expect(SherloModule.getNativeVersion()).toBeNull();
  });

  it('getLastState() returns undefined', () => {
    expect(SherloModule.getLastState()).toBeUndefined();
  });

  it('getConfig() returns an object with stabilization defaults', () => {
    const config = SherloModule.getConfig();
    expect(config).toBeDefined();
    expect(config.stabilization).toBeDefined();
    expect(typeof config.stabilization.requiredMatches).toBe('number');
  });

  it('getConfigOrDefault() returns the same defaults, and never throws', () => {
    expect(() => SherloModule.getConfigOrDefault()).not.toThrow();
    expect(SherloModule.getConfigOrDefault()).toEqual(SherloModule.getConfig());
  });

  it('sendNativeError() does not throw', () => {
    expect(() => SherloModule.sendNativeError('ERROR_CODE', 'message')).not.toThrow();
  });

  it('openStorybook() does not throw', () => {
    expect(() => SherloModule.openStorybook()).not.toThrow();
  });

  it('toggleStorybook() does not throw', () => {
    expect(() => SherloModule.toggleStorybook()).not.toThrow();
  });

  it('isScrollable() resolves to non-scrollable', async () => {
    const result = await SherloModule.isScrollable();
    expect(result.scrollable).toBe(false);
  });

  it('scrollToCheckpoint() resolves with reachedBottom=true', async () => {
    const result = await SherloModule.scrollToCheckpoint(0, 0, 10);
    expect(result.reachedBottom).toBe(true);
  });

  it('stabilize() resolves to true', async () => {
    const result = await SherloModule.stabilize(3, 3, 500, 5000, true, 0.0, true);
    expect(result).toBe(true);
  });

  it('notifyGetStorybookCalled() does not throw', () => {
    expect(() => SherloModule.notifyGetStorybookCalled()).not.toThrow();
  });

  it('isTurboModule is false', () => {
    expect(SherloModule.isTurboModule).toBe(false);
  });
});

describe('the fake phone under the JavaScript', () => {
  it('asks a laid method and records the call', async () => {
    const openStorybook = vi.fn();
    __setPhone({ methods: { openStorybook }, constants: { mode: 'testing' } });
    vi.resetModules();
    const Linked = (await import('../SherloModule')).default;

    expect(Linked.getMode()).toBe('testing');
    Linked.openStorybook();
    expect(openStorybook).toHaveBeenCalledTimes(1);
    expect(__getPhoneCalls()).toContainEqual(['openStorybook', []]);
  });
});
