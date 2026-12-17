/**
 * A LIVE INSTALL THAT FAILS: the live workstation throws everything the package manager printed
 * and writes it, under the command that ran, into setup's own log file.
 */
import fs from "fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { removeRunLogFolder } from "./support/removeRunLogFolder";
import { liveWorkstation } from "../workstation";
import type { InstallFailure } from "../installFailures";

const shell = vi.hoisted(() => ({
  options: [] as { timeoutMs?: number; keepPrintedOrder?: boolean }[],
}));

vi.mock("../../helpers/runShellCommand/executeCommand", () => ({
  default: (options: { timeoutMs?: number; keepPrintedOrder?: boolean }) => {
    shell.options.push(options);
    return Promise.reject(
      Object.assign(new Error("exit code 1"), { stdout: "Resolving packages", stderr: "ERR 404" }),
    );
  },
}));

let logFile: string | undefined;

afterEach(() => {
  removeRunLogFolder(logFile);
});

/** Add the SDK through the live workstation, whose install always fails here; its failure. */
async function failedSdkInstall(): Promise<InstallFailure> {
  const failure = (await liveWorkstation
    .addPackage({
      packageSpec: "@sherlo/react-native-storybook",
      command: "yarn add @sherlo/react-native-storybook",
      projectRoot: "/nowhere",
    })
    .catch((error: unknown) => error)) as InstallFailure;
  logFile = failure.logFile;
  return failure;
}

describe("a live install that fails", () => {
  it("throws what the package manager printed and keeps it in the log file under its command", async () => {
    const failure = await failedSdkInstall();

    expect(failure.output).toBe("Resolving packages\nERR 404");
    expect(fs.readFileSync(failure.logFile, "utf8")).toBe(
      "$ yarn add @sherlo/react-native-storybook\n\nResolving packages\nERR 404\n",
    );
  });

  it("asks for the output in the order printed, and stops an install that hangs past twenty minutes", async () => {
    shell.options = [];
    await failedSdkInstall();

    expect(shell.options).toMatchObject([{ keepPrintedOrder: true, timeoutMs: 20 * 60_000 }]);
  });
});
