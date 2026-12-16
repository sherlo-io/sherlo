import os from "os";
import { describe, expect, it } from "vitest";
import runShellCommand from "../runShellCommand";

/** A real command that writes a line to stderr, then one to stdout, then one to stderr, and fails. */
const COMMAND = `node -e "process.stderr.write('first\\n'); setTimeout(() => { process.stdout.write('second\\n'); setTimeout(() => { process.stderr.write('third\\n'); process.exit(1); }, 50); }, 50);"`;

/** A real command that writes the two bytes of "ż" to stdout in two separate writes, and fails. */
const SPLIT_CHARACTER = `node -e "process.stdout.write(Buffer.from([0xc5])); setTimeout(() => { process.stdout.write(Buffer.from([0xbc])); setTimeout(() => process.exit(1), 50); }, 50);"`;

describe("what a failed command printed", () => {
  it("keeps both streams in the order the command wrote them", async () => {
    const failure = (await runShellCommand({
      command: COMMAND,
      projectRoot: os.tmpdir(),
      keepPrintedOrder: true,
    }).catch((error: unknown) => error)) as { printed?: string; stdout?: string; stderr?: string };

    expect(failure.printed).toBe("first\nsecond\nthird");
    expect(failure.stdout).toBe("second");
    expect(failure.stderr).toBe("first\nthird");
  });

  it("says nothing was printed when a command fails silently", async () => {
    const failure = (await runShellCommand({
      command: 'node -e "process.exit(1)"',
      projectRoot: os.tmpdir(),
      keepPrintedOrder: true,
    }).catch((error: unknown) => error)) as { printed?: string };

    expect(failure.printed).toBeUndefined();
  });

  it("keeps no second copy of the output for a caller that does not ask for it", async () => {
    const failure = (await runShellCommand({ command: COMMAND, projectRoot: os.tmpdir() }).catch(
      (error: unknown) => error,
    )) as { printed?: string; stderr?: string };

    expect(failure.printed).toBeUndefined();
    expect(failure.stderr).toBe("first\nthird");
  });

  it("keeps a character whole when its bytes arrive in two pieces of raw output", async () => {
    const failure = (await runShellCommand({
      command: SPLIT_CHARACTER,
      projectRoot: os.tmpdir(),
      encoding: "buffer",
      keepPrintedOrder: true,
    }).catch((error: unknown) => error)) as { printed?: string };

    expect(failure.printed).toBe("ż");
  });
});
