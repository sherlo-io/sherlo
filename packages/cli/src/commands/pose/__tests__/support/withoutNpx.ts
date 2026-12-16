/**
 * A POSED `sherlo test` SPENDS ITS TIME WAITING ON `npx`, and importing this file takes that wait
 * away: it makes every `npx` start in the test's process fail at once.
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
 * A start of `npx` becomes a start of this Node that exits 1, which is how `npx` ends in the posed
 * folder. Every other command (the `git` reads) runs as it does. The committed screens still hold:
 * the catalogue compares the bytes.
 */
import { createRequire } from "module";

const childProcess = createRequire(import.meta.url)("child_process") as Record<string, unknown>;
const FAILS_AT_ONCE = ["-e", "process.exit(1)"];

const startsNpx = (file: unknown): boolean => file === "npx" || String(file).startsWith("npx ");

for (const name of ["spawn", "execFile"] as const) {
  const original = childProcess[name] as (...args: unknown[]) => unknown;

  childProcess[name] = (file: unknown, ...rest: unknown[]) => {
    if (!startsNpx(file)) return original(file, ...rest);

    const [argsOrOptions, ...others] = rest;
    const options = Array.isArray(argsOrOptions) ? others : rest;
    return original(process.execPath, FAILS_AT_ONCE, ...options);
  };
}

const originalExec = childProcess.exec as (...args: unknown[]) => unknown;

childProcess.exec = (command: unknown, ...rest: unknown[]) =>
  startsNpx(command)
    ? (childProcess.execFile as (...args: unknown[]) => unknown)(
        process.execPath,
        FAILS_AT_ONCE,
        ...rest,
      )
    : originalExec(command, ...rest);
