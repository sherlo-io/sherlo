/**
 * NO UNIT TEST OF THE CLI STARTS A REAL `npx`. This file is a setup file of every one (see
 * `vitest.config.ts`): it makes an `npx` start in the test's process through `spawn`, `exec` or
 * `execFile` fail at once, because a posed `sherlo test` otherwise spends its time waiting on them.
 * The blocking `spawnSync`, `execSync` and `execFileSync` are not replaced. A test whose subject is
 * what `npx` would answer runs its own stub (see `crossCommandDeterminism.test.ts`).
 *
 * MEASURED: of the 305 catalogue poses, 43 (all `sherlo test` ones) took about 0.85 s each and the
 * other 262 about 25 ms each, and a heavy pose used 20 ms of CPU: the rest was real `npx` starts
 * (`npx react-native config` for each platform, from `@expo/fingerprint`, and the `npx expo ...`
 * autolinking reads of the base fingerprint) in the posed project folder. That folder holds no
 * install, so they fail and the fingerprint reads no autolinked modules; a full run of the folder
 * queues dozens of these starts on the same cores, and a file with a few of them goes over its
 * five seconds. The library starts them itself, so no mock of ours can reach them: the start is
 * replaced where it is made, in `child_process`.
 *
 * A start of `npx` becomes a start of the system's `false`, which exits 1, as `npx` ends in the
 * posed folder. It is a small program: a Node started in its place costs tens of milliseconds, and
 * a file of posed pushes starts hundreds. Every other command (the `git` reads) runs as it does.
 * The committed screens still hold: the catalogue compares the bytes.
 *
 * `OUTSIDE_WORLD_NPX=1`, read at each start, lets `npx` through: the faked outside world
 * (`src/__tests__/outsideWorld`) sets it, and only it, having placed a script of its own named
 * `npx` first on `PATH`.
 */
import { createRequire } from 'module';

const childProcess = createRequire(import.meta.url)('child_process') as Record<string, unknown>;
const FAILS_AT_ONCE = '/usr/bin/false';

const startsNpx = (file: unknown): boolean =>
  process.env.OUTSIDE_WORLD_NPX !== '1' && (file === 'npx' || String(file).startsWith('npx '));

for (const name of ['spawn', 'execFile'] as const) {
  const original = childProcess[name] as (...args: unknown[]) => unknown;

  childProcess[name] = (file: unknown, ...rest: unknown[]) => {
    if (!startsNpx(file)) return original(file, ...rest);

    const [argsOrOptions, ...others] = rest;
    const options = Array.isArray(argsOrOptions) ? others : rest;
    return original(FAILS_AT_ONCE, [], ...options);
  };
}

const originalExec = childProcess.exec as (...args: unknown[]) => unknown;

childProcess.exec = (command: unknown, ...rest: unknown[]) =>
  startsNpx(command)
    ? (childProcess.execFile as (...args: unknown[]) => unknown)(FAILS_AT_ONCE, [], ...rest)
    : originalExec(command, ...rest);
