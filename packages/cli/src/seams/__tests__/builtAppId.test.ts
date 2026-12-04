/**
 * Tests for builtAppIdOf: the app's id read out of a built app - an iOS `.app` folder's Info.plist,
 * binary or XML, and an APK's binary manifest - and no id, never an error, from an app that names
 * none. The APK is answered by `unzip -p` the way the CLI asks it; nothing else runs.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildAxmlWithMetaData } from '../../helpers/fingerprint/__tests__/support/axmlManifest';

const mocks = vi.hoisted(() => ({ runShellCommand: vi.fn() }));
vi.mock('../../helpers/runShellCommand', () => ({ default: mocks.runShellCommand }));

import { builtAppIdOf, bundleIdentifierInPlist } from '../builtAppId';

let projectRoot: string;

beforeEach(() => {
  projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'built-app-id-'));
  mocks.runShellCommand.mockReset().mockRejectedValue(new Error('no shell in test'));
});

afterEach(() => {
  fs.rmSync(projectRoot, { recursive: true, force: true });
});

/** A built iOS app folder whose Info.plist is `infoPlist`. */
function anIosApp(infoPlist: Buffer | string): string {
  const app = path.join(projectRoot, 'Acme.app');
  fs.mkdirSync(app, { recursive: true });
  fs.writeFileSync(path.join(app, 'Info.plist'), infoPlist);
  return app;
}

/** An APK whose AndroidManifest.xml is `manifest`: `unzip -p` answers it, nothing else does. */
function anApk(manifest: Buffer): string {
  const apk = path.join(projectRoot, 'app-release.apk');
  mocks.runShellCommand.mockImplementation(async ({ command }: { command: string }) => {
    if (command === `unzip -p "${apk}" "AndroidManifest.xml"`) return manifest;
    throw new Error('no shell in test');
  });
  return apk;
}

/**
 * A binary plist (`bplist00`) whose top object is a dictionary of ASCII strings, laid as Xcode
 * writes one: the objects, a one-byte offset table, then the 32-byte trailer.
 */
function binaryPlist(dictionary: Record<string, string>): Buffer {
  const asciiString = (text: string): Buffer =>
    Buffer.concat([
      Buffer.from(text.length < 15 ? [0x50 | text.length] : [0x5f, 0x10, text.length]),
      Buffer.from(text, 'latin1'),
    ]);
  const keys = Object.keys(dictionary);
  const count = keys.length;
  // Object 0 is the dictionary; then its keys, then its values.
  const references = [
    ...keys.map((_, index) => 1 + index),
    ...keys.map((_, index) => 1 + count + index),
  ];
  const objects = [
    Buffer.from([0xd0 | count, ...references]),
    ...keys.map(asciiString),
    ...Object.values(dictionary).map(asciiString),
  ];
  const offsets: number[] = [];
  let at = 8;
  for (const object of objects) {
    offsets.push(at);
    at += object.length;
  }
  const trailer = Buffer.alloc(32);
  trailer.writeUInt8(1, 6);
  trailer.writeUInt8(1, 7);
  trailer.writeBigUInt64BE(BigInt(objects.length), 8);
  trailer.writeBigUInt64BE(0n, 16);
  trailer.writeBigUInt64BE(BigInt(at), 24);
  return Buffer.concat([
    Buffer.from('bplist00', 'latin1'),
    ...objects,
    Buffer.from(offsets),
    trailer,
  ]);
}

function xmlPlist(dictionary: Record<string, string>): string {
  const entries = Object.entries(dictionary)
    .map(([key, value]) => `\t<key>${key}</key>\n\t<string>${value}</string>`)
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0">\n<dict>\n${entries}\n</dict>\n</plist>\n`;
}

describe('the app id a built app carries', () => {
  it('the bundle identifier is read from a built iOS app whose Info.plist is binary', async () => {
    const app = anIosApp(binaryPlist({ CFBundleName: 'Acme', CFBundleIdentifier: 'io.acme.app' }));

    expect(await builtAppIdOf('ios', app, projectRoot)).toBe('io.acme.app');
  });

  it('the bundle identifier is read from a built iOS app whose Info.plist is XML', async () => {
    const app = anIosApp(xmlPlist({ CFBundleName: 'Acme', CFBundleIdentifier: 'io.acme.app' }));

    expect(await builtAppIdOf('ios', app, projectRoot)).toBe('io.acme.app');
  });

  it('the package is read from a built Android app', async () => {
    const apk = anApk(buildAxmlWithMetaData([], { packageName: 'io.acme.app' }));

    expect(await builtAppIdOf('android', apk, projectRoot)).toBe('io.acme.app');
  });

  it('a built app that names no id gives no id and throws nothing', async () => {
    const iosApp = anIosApp(binaryPlist({ CFBundleName: 'Acme' }));
    const apk = anApk(buildAxmlWithMetaData([]));

    expect(await builtAppIdOf('ios', iosApp, projectRoot)).toBeUndefined();
    expect(await builtAppIdOf('android', apk, projectRoot)).toBeUndefined();
    expect(
      await builtAppIdOf('ios', path.join(projectRoot, 'Missing.app'), projectRoot)
    ).toBeUndefined();
    expect(bundleIdentifierInPlist(Buffer.from('bplist00 cut short', 'latin1'))).toBeUndefined();
  });

  it('of an app packed with a nested app, the host app id is read, whichever plist comes first', () => {
    const nested = binaryPlist({ CFBundleIdentifier: 'io.acme.app.watchkitapp' });
    const host = binaryPlist({ CFBundleIdentifier: 'io.acme.app' });

    expect(bundleIdentifierInPlist(Buffer.concat([nested, host]))).toBe('io.acme.app');
  });
});
