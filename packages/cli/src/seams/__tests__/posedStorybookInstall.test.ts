import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { posedWorkstation } from "../workstation";
import { removeRunLogFolder } from "./support/removeRunLogFolder";

let root = "";
let logFile: string | undefined;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "sherlo-posed-storybook-"));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

// The run's log folder is made once and kept for the whole run, so it goes after the last test.
afterAll(() => {
  removeRunLogFolder(logFile);
});

const posedInstall = (failed: { step: "installer" | "packages"; stdout: string; stderr: string }) =>
  posedWorkstation({
    install: { package: "@sherlo/react-native-storybook" },
    storybook: { wrote: { ".rnstorybook/index.ts": "export {};\n" }, failed },
  }).installStorybook({
    installerCommand: "installer",
    command: "install",
    projectRoot: root,
    pnpmSettingsFile: path.join(root, "pnpm-workspace.yaml"),
  });

describe("a posed Storybook install that fails, as the pose's workstation states it", () => {
  it("a failed installer throws as step installer, with the streams, and lays no file", async () => {
    const failure = await posedInstall({
      step: "installer",
      stdout: "working",
      stderr: "boom",
    }).catch(
      (error: unknown) => error as Error & { step: string; output: string; logFile: string },
    );
    logFile = (failure as { logFile: string }).logFile;

    expect(failure).toMatchObject({ step: "installer", output: "working\nboom" });
    expect(fs.existsSync(path.join(root, ".rnstorybook"))).toBe(false);
  });

  it("a failed install throws as step packages, with the files written first", async () => {
    const failure = await posedInstall({
      step: "packages",
      stdout: "",
      stderr: "npm error code E404",
    }).catch(
      (error: unknown) => error as Error & { step: string; output: string; logFile: string },
    );
    logFile = (failure as { logFile: string }).logFile;

    expect(failure).toMatchObject({ step: "packages", output: "npm error code E404" });
    expect(fs.existsSync(path.join(root, ".rnstorybook/index.ts"))).toBe(true);
  });
});
