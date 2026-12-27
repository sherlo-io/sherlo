import { execFileSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { afterAll } from "vitest";

/**
 * macOS checks each new program file the first time it starts, which takes far longer than the
 * start itself, so a test file writes this one script once and each case tells it what to do
 * through the environment.
 */
let scriptFolder: string | undefined;

function writeScript(): string {
  const realGit = execFileSync("which", ["git"], { encoding: "utf8" }).trim();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sherlo-fake-git-"));
  const script = [
    "#!/bin/sh",
    'if [ "$1" = "$FAKE_GIT_SUBCOMMAND" ]; then',
    `  echo "$GIT_TERMINAL_PROMPT|$GIT_ASKPASS" > "${path.join(dir, "env.log")}"`,
    '  eval "$FAKE_GIT_ON"',
    "fi",
    `exec "${realGit}" "$@"`,
    "",
  ].join("\n");
  fs.writeFileSync(path.join(dir, "git"), script, { mode: 0o755 });
  return dir;
}

afterAll(() => {
  if (scriptFolder) fs.rmSync(scriptFolder, { recursive: true, force: true });
  scriptFolder = undefined;
});

/**
 * Puts a git first on PATH that logs the prompt-off environment of every `subcommand` call to a
 * file, runs `onSubcommand` (a shell line) for it, then runs the real git. Call remove() to take it
 * off PATH.
 */
export default function fakeGit(
  subcommand: string,
  onSubcommand = ":",
): { envLog: string; remove: () => void } {
  const savedPath = process.env.PATH;
  const dir = (scriptFolder ??= writeScript());
  const envLog = path.join(dir, "env.log");
  fs.rmSync(envLog, { force: true });
  process.env.FAKE_GIT_SUBCOMMAND = subcommand;
  process.env.FAKE_GIT_ON = onSubcommand;
  process.env.PATH = `${dir}${path.delimiter}${savedPath}`;
  return {
    envLog,
    remove: () => {
      process.env.PATH = savedPath;
      delete process.env.FAKE_GIT_SUBCOMMAND;
      delete process.env.FAKE_GIT_ON;
    },
  };
}
