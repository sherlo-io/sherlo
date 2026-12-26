/**
 * Minimal react-native stub for Vitest.
 * react-native/index.js uses Flow syntax (`import typeof`) that Vite/Rollup
 * cannot parse. This stub provides the subset of RN APIs used by SDK source files.
 *
 * __setNativeMode() / __resetNativeMode() allow tests to control the mode returned
 * by SherloModule.getMode() when the real SherloModule is loaded via require()
 * (not a vi.mock override).
 *
 * The app's connection is native code's: sendMessage keeps every message the JavaScript sends, and
 * dialBundler every address it asks native code to dial, on globalThis so they persist across
 * module resets (__getSentMessages, __getDialedAddresses). __emitMessageFromTheConnection plays a
 * message the connection brings, to whoever listens through NativeEventEmitter.
 */
import { createElement, type ReactNode } from 'react';
import { fakeSealedCoreSource, seamThisSdkSpeaks } from './fakeSealedCore';

/** A View that draws as a host element named View, keeping its props for a test to read. */
export function View(props: { children?: ReactNode } & Record<string, unknown>) {
  return createElement('View', props);
}

export { fakeSealedCoreSource };

function getMode(): string {
  return (globalThis as any).__sherloTestNativeMode || 'default';
}

/** Every message the JavaScript sent over the connection, as sent (parsed from its JSON). */
export function __getSentMessages(): Array<Record<string, any>> {
  return ((globalThis as any).__sherloTestSentMessages ?? []).map((json: string) =>
    JSON.parse(json)
  );
}

/** Every address the JavaScript asked native code to dial. */
export function __getDialedAddresses(): string[] {
  return (globalThis as any).__sherloTestDialedAddresses ?? [];
}

export function __resetConnection(): void {
  (globalThis as any).__sherloTestSentMessages = [];
  (globalThis as any).__sherloTestDialedAddresses = [];
  (globalThis as any).__sherloTestMessageListeners = [];
}

type EventListening = { eventName: string; listener: (messageJson: string) => void };

/**
 * Bring one message over the connection, as native code raises its `SherloMessage` event - or the
 * event named, which only the listeners of that name hear, as a real emitter has it.
 */
export function __emitMessageFromTheConnection(
  message: Record<string, unknown>,
  eventName = 'SherloMessage'
): void {
  const listenings: EventListening[] = (globalThis as any).__sherloTestMessageListeners ?? [];
  // A copy, as a real emitter has: a listener that stops itself must not skip the next one.
  [...listenings]
    .filter((listening) => listening.eventName === eventName)
    .forEach(({ listener }) => listener(JSON.stringify(message)));
}

export class NativeEventEmitter {
  constructor(_nativeModule?: unknown) {}

  addListener(eventName: string, listener: (messageJson: string) => void) {
    const listenings: EventListening[] = ((globalThis as any).__sherloTestMessageListeners ??= []);
    const listening = { eventName, listener };
    listenings.push(listening);
    return {
      remove: () => {
        listenings.splice(listenings.indexOf(listening), 1);
      },
    };
  }
}

export const LogBox = {
  ignoreAllLogs: (ignore?: boolean) => {
    ((globalThis as any).__sherloTestLogBoxIgnored ??= []).push(ignore);
  },
};

export function __setNativeMode(mode: string): void {
  (globalThis as any).__sherloTestNativeMode = mode;
}

export function __resetNativeMode(): void {
  (globalThis as any).__sherloTestNativeMode = 'default';
}

export function __getAppendFileCalls(): Array<[string, string]> {
  return (globalThis as any).__sherloTestAppendFileCalls;
}

export function __resetAppendFileCalls(): void {
  (globalThis as any).__sherloTestAppendFileCalls = [];
}

const _config = JSON.stringify({
  stabilization: {
    requiredMatches: 3,
    minScreenshotsCount: 3,
    intervalMs: 500,
    timeoutMs: 5000,
    threshold: 0,
    includeAA: true,
  },
});

/**
 * What native code's loadCore() answers when it picked `source` (null: it found no core), from
 * `origin`, naming `version` as the core's header does.
 */
export function nativePickOf(
  source: string | null,
  origin: 'shipped' | 'override' = 'shipped',
  version: string | null = null
): string {
  if (source === null) {
    return JSON.stringify({
      source: null,
      origin: 'none',
      version: null,
      reason: 'no shipped core in the SDK',
    });
  }
  return JSON.stringify({ source, origin, version, reason: null });
}

/**
 * The native side's loadCore for the next import: a function to answer with, or null for a
 * native build that has no loader at all. Kept on globalThis, like the mode, so it survives
 * vi.resetModules(). Unset, every suite runs against the fake core (./fakeSealedCore), shipped.
 */
export function __setNativeLoadCore(loadCore: (() => string) | null): void {
  (globalThis as any).__sherloTestNativeLoadCore = loadCore;
}

/** The native version the next import reports (unset: 2.0.0). */
export function __setNativeVersion(version: string): void {
  (globalThis as any).__sherloTestNativeVersion = version;
}

/** The C core's version native code reports (unset: none, as outside testing mode). */
export function __setNativeCompiledCoreVersion(version: string): void {
  (globalThis as any).__sherloTestNativeCompiledCoreVersion = version;
}

/** Every sendNativeError call, as [errorCode, message]. */
export function __getNativeErrors(): Array<[string, string]> {
  return (globalThis as any).__sherloTestNativeErrors ?? [];
}

export function __resetSealedCoreNative(): void {
  delete (globalThis as any).__sherloTestNativeLoadCore;
  delete (globalThis as any).__sherloTestNativeVersion;
  delete (globalThis as any).__sherloTestNativeCompiledCoreVersion;
  (globalThis as any).__sherloTestNativeErrors = [];
}

function defaultLoadCore(): string {
  return nativePickOf(fakeSealedCoreSource(seamThisSdkSpeaks()));
}

const standardSherloModule = {
  get loadCore() {
    const chosen = (globalThis as any).__sherloTestNativeLoadCore;
    if (chosen === null) return undefined;
    return chosen ?? defaultLoadCore;
  },
  getConstants: () => ({
    mode: getMode(),
    config: _config,
    lastState: '',
    nativeVersion: (globalThis as any).__sherloTestNativeVersion ?? '2.0.0',
    compiledCoreVersion: (globalThis as any).__sherloTestNativeCompiledCoreVersion ?? null,
  }),
  sendMessage: (messageJson: string) => {
    const sent: string[] = ((globalThis as any).__sherloTestSentMessages ??= []);
    sent.push(messageJson);
  },
  dialBundler: (address: string) => {
    const dialed: string[] = ((globalThis as any).__sherloTestDialedAddresses ??= []);
    dialed.push(address);
  },
  sendNativeError: (errorCode: string, message: string) => {
    (globalThis as any).__sherloTestNativeErrors = [...__getNativeErrors(), [errorCode, message]];
  },
  openStorybook: () => {},
  closeStorybook: () => {},
  toggleStorybook: () => {},
  openTesting: () => {},
  isScrollable: () => Promise.resolve({ scrollable: false }),
  scrollToCheckpoint: () =>
    Promise.resolve({
      reachedBottom: true,
      appliedIndex: 0,
      appliedOffsetPx: 0,
      viewportPx: 0,
      contentPx: 0,
    }),
  stabilize: () => Promise.resolve(true),
  getInspectorData: () => Promise.resolve('{}'),
  notifyGetStorybookCalled: () => {},
};

export const NativeModules: Record<string, any> = {
  get SherloModule() {
    const laid = (globalThis as any).__sherloTestPhone;
    return laid ? laid.module : standardSherloModule;
  },
};

/** What a test says about the phone under the JavaScript. Lay it before importing the SDK. */
export type PhoneSetup = {
  /** Merged over the constants the stub's native module reports. */
  constants?: Record<string, unknown>;
  /** Methods of the native module, over or beside the stub's own. */
  methods?: Record<string, (...args: any[]) => unknown>;
  /** A build with no Sherlo native module at all. */
  absent?: boolean;
};

export function __setPhone(setup: PhoneSetup = {}): void {
  (globalThis as any).__sherloTestPhoneCalls = [];
  (globalThis as any).__sherloTestPhone = { module: setup.absent ? null : phoneOf(setup) };
}

/** Every native method asked of the laid phone, as [name, arguments], in order. */
export function __getPhoneCalls(): Array<[string, unknown[]]> {
  return ((globalThis as any).__sherloTestPhoneCalls ??= []);
}

export function __resetPhone(): void {
  delete (globalThis as any).__sherloTestPhone;
  (globalThis as any).__sherloTestPhoneCalls = [];
}

function phoneOf(setup: PhoneSetup): Record<string, any> {
  // Descriptors, not a spread: loadCore is a getter and must stay one.
  const phone: Record<string, any> = Object.defineProperties(
    {},
    {
      ...Object.getOwnPropertyDescriptors(standardSherloModule),
      ...Object.getOwnPropertyDescriptors(setup.methods ?? {}),
    }
  );
  const standardConstants = phone.getConstants;
  phone.getConstants = () => ({ ...standardConstants(), ...setup.constants });
  Object.keys(phone)
    .filter((name) => name !== 'getConstants' && name !== 'loadCore')
    .forEach((name) => {
      const method = phone[name];
      phone[name] = (...args: unknown[]) => {
        __getPhoneCalls().push([name, args]);
        return method(...args);
      };
    });
  return phone;
}

/** Every Alert.alert call, as [title, message]. */
export function __getAlerts(): Array<[string, string | undefined]> {
  return (globalThis as any).__sherloTestAlerts ?? [];
}

export function __resetAlerts(): void {
  (globalThis as any).__sherloTestAlerts = [];
}

export const Alert = {
  alert: (title: string, message?: string): void => {
    (globalThis as any).__sherloTestAlerts = [...__getAlerts(), [title, message]];
  },
};

/** AppRegistry: the wrapper component provider a test reads back with __getWrapperComponentProvider. */
let wrapperComponentProvider: (() => unknown) | undefined;
export const AppRegistry = {
  setWrapperComponentProvider: (provider: () => unknown): void => {
    wrapperComponentProvider = provider;
  },
};
export function __getWrapperComponentProvider(): (() => unknown) | undefined {
  return wrapperComponentProvider;
}
export function __resetWrapperComponentProvider(): void {
  wrapperComponentProvider = undefined;
}

/** The phone: iOS, at the version its `Version` names, as React Native reads it from UIDevice. */
export const Platform = { OS: 'ios', Version: '26.2' };

/** Linking.openURL: what a test makes of the link (reject for one no app takes). */
let openURLImplementation: (url: string) => Promise<void> = async () => {};
export function __setOpenURL(implementation: (url: string) => Promise<void>): void {
  openURLImplementation = implementation;
}
export const Linking = { openURL: (url: string) => openURLImplementation(url) };
export const DevSettings = {
  addMenuItem: (_label: string, _cb: () => void): void => {},
};
export const TurboModuleRegistry = {
  getEnforcing: <T>(_name: string): T | null => null,
  /** A module a test laid in NativeModules, as React Native's registry falls back to them. */
  get: <T>(name: string): T | null => NativeModules[name] ?? null,
};
export type TurboModule = Record<string, unknown>;

type DeviceListener = (event: any) => void;
const deviceListeners = new Map<string, Set<DeviceListener>>();

/** React Native's RCTDeviceEventEmitter: one listener set per event name. */
export const DeviceEventEmitter = {
  addListener(eventName: string, listener: DeviceListener) {
    if (!deviceListeners.has(eventName)) deviceListeners.set(eventName, new Set());
    deviceListeners.get(eventName)!.add(listener);
    return { remove: () => deviceListeners.get(eventName)?.delete(listener) };
  },
  emit(eventName: string, event: unknown): void {
    deviceListeners.get(eventName)?.forEach((listener) => listener(event));
  },
};
