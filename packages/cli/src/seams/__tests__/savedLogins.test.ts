/**
 * Where the CLI keeps a login: the machine's keychain, and an owner-only file when the keychain
 * does not answer.
 *
 * No case touches this machine's keychain or home folder: every keychain here is a fake, and the
 * file is written under a fresh temporary folder.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type Keychain,
  keyringKeychain,
  liveSavedLogins,
  macOsKeychain,
  performKeyringCall,
  type PendingLogin,
  runKeyringCallInChildProcess,
  savedLoginFilePath,
  savedLoginsKeptIn,
  type SecurityResult,
} from '../savedLogins';

const PROD = 'https://api.sherlo.io/graphql';
const STAGING = 'https://api.test.sherlo.io/graphql';

const ANNA = { token: 'sht_annatoken0000000000000000000000', email: 'anna@example.com' };
const BOB = { token: 'sht_bobtoken00000000000000000000000', email: 'bob@example.com' };

let configHome: string;

beforeEach(() => {
  configHome = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-saved-logins-'));
  vi.stubEnv('XDG_CONFIG_HOME', configHome);
  vi.stubEnv('HOME', configHome);
  // Lifted for the keychain cases; every one of them hands the store a fake keychain.
  vi.stubEnv('SHERLO_SAVED_LOGIN_STORE', undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  fs.rmSync(configHome, { recursive: true, force: true });
});

describe('the login file', () => {
  beforeEach(() => {
    vi.stubEnv('SHERLO_SAVED_LOGIN_STORE', 'file');
  });

  it('the login file is readable by its owner alone', () => {
    liveSavedLogins.save(PROD, ANNA);
    expect(permissionsOf(savedLoginFilePath())).toBe(0o600);
    expect(permissionsOf(path.dirname(savedLoginFilePath()))).toBe(0o700);

    // A file somebody loosened is replaced, and no new token is ever written into the old one.
    fs.chmodSync(savedLoginFilePath(), 0o644);
    const loosenedFile = fs.openSync(savedLoginFilePath(), 'r');
    try {
      liveSavedLogins.save(STAGING, BOB);
      expect(fs.readFileSync(loosenedFile, 'utf8')).not.toContain(BOB.token);
    } finally {
      fs.closeSync(loosenedFile);
    }
    expect(permissionsOf(savedLoginFilePath())).toBe(0o600);
    expect(fs.readdirSync(path.dirname(savedLoginFilePath()))).toEqual(['credentials.json']);

    // A removal rewrites the file the same way.
    fs.chmodSync(savedLoginFilePath(), 0o644);
    liveSavedLogins.remove(STAGING);
    expect(permissionsOf(savedLoginFilePath())).toBe(0o600);
  });

  it('each service address has its own login', () => {
    expect(liveSavedLogins.read(PROD)).toBeUndefined();

    liveSavedLogins.save(PROD, ANNA);
    expect(liveSavedLogins.read(STAGING)).toBeUndefined();

    liveSavedLogins.save(STAGING, BOB);
    expect(liveSavedLogins.read(PROD)).toEqual(ANNA);
    expect(liveSavedLogins.read(STAGING)).toEqual(BOB);

    liveSavedLogins.remove(STAGING);
    expect(liveSavedLogins.read(STAGING)).toBeUndefined();
    expect(liveSavedLogins.read(PROD)).toEqual(ANNA);

    expect(savedLoginFilePath()).toBe(path.join(configHome, 'sherlo', 'credentials.json'));
    const file = JSON.parse(fs.readFileSync(savedLoginFilePath(), 'utf8'));
    expect(Object.keys(file)).toEqual([PROD]);
    expect(Number.isNaN(Date.parse(file[PROD].savedAt))).toBe(false);

    vi.stubEnv('XDG_CONFIG_HOME', '');
    expect(savedLoginFilePath()).toBe(
      path.join(configHome, '.config', 'sherlo', 'credentials.json')
    );
  });
});

describe('the login in the keychain', () => {
  it('the file takes over when the keychain fails', () => {
    const printed = vi.spyOn(process.stdout, 'write');
    const printedError = vi.spyOn(process.stderr, 'write');
    const failing: Record<string, Keychain> = {
      'security exits with an error': macOsKeychain(() => ({
        exitCode: 1,
        output: '',
        errorOutput: 'no keychain',
      })),
      'security complains while exiting 0': macOsKeychain((args) =>
        args[0] === '-i'
          ? { exitCode: 0, output: '', errorOutput: 'User interaction is not allowed.' }
          : { exitCode: 44, output: '', errorOutput: '' }
      ),
      'the library does not load': keyringKeychain(() => {
        throw new Error("Cannot find module '@napi-rs/keyring-linux-x64-gnu'");
      }),
      'the library does not answer in time': keyringKeychain((call) =>
        runKeyringCallInChildProcess(call, 'setTimeout(() => undefined, 60_000)', 300)
      ),
    };

    for (const [failure, keychain] of Object.entries(failing)) {
      const logins = savedLoginsKeptIn(keychain);

      logins.save(PROD, ANNA);
      expect(fileEntries()[PROD], failure).toMatchObject(ANNA);
      expect(logins.read(PROD), failure).toEqual(ANNA);

      logins.remove(PROD);
      expect(fileEntries()[PROD], failure).toBeUndefined();
    }

    // A keychain that still reads but refuses to save loses its older entry, so that entry cannot
    // hide the newer login in the file.
    const locked = fakeLibraryKeychain();
    locked.save('sherlo', PROD, JSON.stringify(ANNA));
    vi.spyOn(locked, 'save').mockImplementation(refuse);
    const logins = savedLoginsKeptIn(locked);
    logins.save(PROD, BOB);
    expect(locked.read('sherlo', PROD)).toBeUndefined();
    expect(logins.read(PROD)).toEqual(BOB);

    expect(printed).not.toHaveBeenCalled();
    expect(printedError).not.toHaveBeenCalled();
  });

  it('the keychain is read first, and a save leaves only one copy', () => {
    const keychains = {
      macOS: fakeMacOsKeychain(),
      'Linux and Windows': fakeLibraryKeychain(),
    };

    for (const [name, keychain] of Object.entries(keychains)) {
      const logins = savedLoginsKeptIn(keychain);

      // A login an earlier run kept in the file counts while the keychain has none.
      writeFileEntries({ [PROD]: BOB, [STAGING]: BOB });
      expect(logins.read(PROD), name).toEqual(BOB);

      logins.save(PROD, ANNA);
      expect(Object.keys(fileEntries()), name).toEqual([STAGING]);

      writeFileEntries({ [PROD]: BOB });
      expect(logins.read(PROD), name).toEqual(ANNA);

      expect(logins.remove(PROD), name).toBe(true);
      expect(keychain.read('sherlo', PROD), name).toBeUndefined();
      expect(fileEntries()[PROD], name).toBeUndefined();
    }
  });

  it('a removal the keychain refuses is reported', () => {
    const keychain = fakeLibraryKeychain();
    keychain.save('sherlo', PROD, JSON.stringify(ANNA));
    vi.spyOn(keychain, 'remove').mockImplementation(refuse);
    const logins = savedLoginsKeptIn(keychain);

    expect(logins.remove(PROD)).toBe(false);
    expect(logins.read(PROD)).toEqual(ANNA);

    // A keychain that answers nothing at all holds nothing a later read could find.
    const silent: Keychain = { read: refuse, save: refuse, remove: refuse };
    expect(savedLoginsKeptIn(silent).remove(PROD)).toBe(true);
  });

  it('a non-ASCII email is read back whole', () => {
    const runs: SecurityRun[] = [];
    const logins = savedLoginsKeptIn(fakeMacOsKeychain(runs));
    const zoe = { token: ANNA.token, email: 'zoë.łukasz@例え.jp' };

    logins.save(PROD, zoe);

    // `security` answers anything outside ASCII as hex, so the kept value is plain ASCII.
    const secretAsHex = runs
      .find((run) => run.args[0] === '-i')!
      .input!.trim()
      .split(' ')
      .at(-1)!;
    expect(Buffer.from(secretAsHex, 'hex').toString('utf8')).toMatch(/^[\x20-\x7e]*$/);
    expect(logins.read(PROD)).toEqual(zoe);
  });

  it('a Linux login is asked of the store that survives a restart', () => {
    const optionsAsked: unknown[] = [];

    fakeLibraryKeychain(optionsAsked).save('sherlo', PROD, 'secret');

    expect(optionsAsked).toEqual([{ linux: { store: 'secret-service' } }]);
  });

  it('store=file never touches the keychain', () => {
    vi.stubEnv('SHERLO_SAVED_LOGIN_STORE', 'file');
    const keychain = fakeLibraryKeychain();
    const acts = [
      vi.spyOn(keychain, 'read'),
      vi.spyOn(keychain, 'save'),
      vi.spyOn(keychain, 'remove'),
    ];
    const logins = savedLoginsKeptIn(keychain);

    logins.save(PROD, ANNA);
    expect(logins.read(PROD)).toEqual(ANNA);
    logins.remove(PROD);
    logins.savePending(PROD, pendingUntil('2030-01-01T00:10:00.000Z'));
    logins.readPending(PROD);
    logins.removePending(PROD);

    for (const act of acts) expect(act).not.toHaveBeenCalled();
  });

  it('the token is never a program argument', () => {
    const runs: SecurityRun[] = [];
    const logins = savedLoginsKeptIn(fakeMacOsKeychain(runs));

    logins.save(PROD, ANNA);
    expect(logins.read(PROD)).toEqual(ANNA);

    for (const run of runs) expect(run.args.join(' ')).not.toContain(ANNA.token);
    const saveRun = runs.find((run) => run.args[0] === '-i')!;
    const secretAsHex = Buffer.from(JSON.stringify(ANNA), 'utf8').toString('hex');
    expect(saveRun.args).toEqual(['-i']);
    expect(saveRun.input).toBe(`add-generic-password -U -s sherlo -a ${PROD} -X ${secretAsHex}\n`);

    // The library runs in a child process, which gets the token on its input too.
    const echoWhatItGot = `
      const input = require('fs').readFileSync(0, 'utf8');
      const got = JSON.stringify({ args: process.argv, input });
      process.stdout.write(JSON.stringify({ secret: got }));
    `;
    const got = JSON.parse(
      runKeyringCallInChildProcess(
        { act: 'save', name: 'sherlo', account: PROD, secret: ANNA.token },
        echoWhatItGot
      )!
    );
    expect(got.args.join(' ')).not.toContain(ANNA.token);
    expect(got.input).toContain(ANNA.token);
  });

  it('an expired login is not used', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const pending = pendingUntil('2030-01-01T00:10:00.000Z');
    const silent: Keychain = { read: refuse, save: refuse, remove: refuse };

    for (const keychain of [fakeLibraryKeychain(), silent]) {
      vi.setSystemTime('2030-01-01T00:00:00.000Z');
      const logins = savedLoginsKeptIn(keychain);
      logins.savePending(PROD, pending);
      expect(logins.read(PROD)).toBeUndefined();

      vi.setSystemTime('2030-01-01T00:09:59.000Z');
      expect(logins.readPending(PROD)).toEqual(pending);

      vi.setSystemTime('2030-01-01T00:10:00.000Z');
      expect(logins.readPending(PROD)).toBeUndefined();

      // It was forgotten, so it stays gone even for an earlier clock.
      vi.setSystemTime('2030-01-01T00:00:00.000Z');
      expect(logins.readPending(PROD)).toBeUndefined();

      logins.savePending(PROD, pending);
      logins.removePending(PROD);
      expect(logins.readPending(PROD)).toBeUndefined();
    }
  });
});

type SecurityRun = { args: string[]; input?: string };

/** The macOS keychain over a `security` that keeps its entries in memory and records each run. */
function fakeMacOsKeychain(runs: SecurityRun[] = []): Keychain {
  const secrets = new Map<string, string>();
  const done = (output = ''): SecurityResult => ({ exitCode: 0, output, errorOutput: '' });

  return macOsKeychain((args, input) => {
    runs.push({ args, input });
    if (args[0] === '-i') {
      const [, , , name, , account, , secretAsHex] = input!.trim().split(' ');
      secrets.set(`${name} ${account}`, Buffer.from(secretAsHex, 'hex').toString('utf8'));
      return done();
    }

    const key = `${args[args.indexOf('-s') + 1]} ${args[args.indexOf('-a') + 1]}`;
    const secret = secrets.get(key);
    if (secret === undefined) return { exitCode: 44, output: '', errorOutput: 'not found' };
    if (args[0] === 'delete-generic-password') secrets.delete(key);
    return done(`${secret}\n`);
  });
}

/** The Linux and Windows keychain over a library that keeps its entries in memory. */
function fakeLibraryKeychain(optionsAsked: unknown[] = []): Keychain {
  const secrets = new Map<string, string>();
  class Entry {
    private key: string;
    constructor(name: string, account: string, options: unknown) {
      this.key = `${name} ${account}`;
      optionsAsked.push(options);
    }
    getPassword = () => secrets.get(this.key) ?? null;
    setPassword = (secret: string) => void secrets.set(this.key, secret);
    deletePassword = () => secrets.delete(this.key);
  }
  const library = { Entry } as unknown as typeof import('@napi-rs/keyring');

  return keyringKeychain((call) => performKeyringCall(library, call));
}

function refuse(): never {
  throw new Error('the keychain refused');
}

function pendingUntil(expiresAt: string): PendingLogin {
  return {
    loginId: 'login-1',
    pollSecret: 'poll-secret-1',
    authorizeUrl: 'https://app.sherlo.io/cli-login/login-1',
    expiresAt,
  };
}

function writeFileEntries(entries: Record<string, { token: string; email: string }>): void {
  fs.mkdirSync(path.dirname(savedLoginFilePath()), { recursive: true, mode: 0o700 });
  fs.writeFileSync(savedLoginFilePath(), JSON.stringify(entries), { mode: 0o600 });
}

function fileEntries(): Record<string, unknown> {
  if (!fs.existsSync(savedLoginFilePath())) return {};
  return JSON.parse(fs.readFileSync(savedLoginFilePath(), 'utf8'));
}

/** A file's permission bits: the last three octal digits of its mode. */
function permissionsOf(filePath: string): number {
  return fs.statSync(filePath).mode % 0o1000;
}
