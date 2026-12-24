import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const projectRoot = vi.hoisted(() => ({ path: "" }));
const workstationAnswers = vi.hoisted(() => ({
  addPackage: vi.fn(),
  sherloVersion: () => "3.0.1",
}));
const printedByPackageManager = vi.hoisted(() => ({ text: "" }));

vi.mock("../../../../helpers/getCwd", () => ({ default: () => projectRoot.path }));
vi.mock("../../../../helpers/reporting", () => ({ default: { captureException: vi.fn() } }));
vi.mock("../../../../helpers/spinner", () => ({
  default: () => {
    const spinner = { start: () => spinner, stop: () => spinner, fail: () => spinner };
    return spinner;
  },
}));
vi.mock("../../../../seams/workstation", () => ({ workstation: () => workstationAnswers }));
// The package manager itself: it fails after printing a warning, an error and more warnings.
vi.mock("../../../../helpers/runShellCommand/executeCommand", () => ({
  default: () =>
    Promise.reject(
      Object.assign(new Error("exit code 1"), { printed: printedByPackageManager.text }),
    ),
}));

import { runInstall } from "../../../../seams/liveInstall";
import { removeRunLogFolder } from "../../../../seams/__tests__/support/removeRunLogFolder";
import sherloSdk from "../../steps/sherloSdk";
import installSherlo from "../installSherlo";

let logFile: string | undefined;

beforeEach(async () => {
  projectRoot.path = await fs.promises.mkdtemp(path.join(os.tmpdir(), "sherlo-installs-test-"));
  await fs.promises.writeFile(path.join(projectRoot.path, "package-lock.json"), "{}", "utf-8");
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(async () => {
  vi.restoreAllMocks();
  workstationAnswers.addPackage.mockReset();
  removeRunLogFolder(logFile);
  logFile = undefined;
  await fs.promises.rm(projectRoot.path, { recursive: true, force: true });
});

describe("what setup installs, and what a failed install shows", () => {
  it("skips the SDK install when the installed version is the tool's own", async () => {
    await fs.promises.writeFile(
      path.join(projectRoot.path, "package.json"),
      JSON.stringify({ dependencies: { "@sherlo/react-native-storybook": "^3" } }),
      "utf-8",
    );
    const sdkFolder = path.join(projectRoot.path, "node_modules/@sherlo/react-native-storybook");
    await fs.promises.mkdir(sdkFolder, { recursive: true });
    await fs.promises.writeFile(
      path.join(sdkFolder, "package.json"),
      JSON.stringify({ name: "@sherlo/react-native-storybook", version: "3.0.1" }),
      "utf-8",
    );

    await sherloSdk();

    expect(workstationAnswers.addPackage).not.toHaveBeenCalled();
  });

  it("a failed install shows the package manager's error lines and writes the whole output to a log file", async () => {
    await fs.promises.writeFile(path.join(projectRoot.path, "package.json"), "{}", "utf-8");
    const warnings = Array.from({ length: 30 }, (_, index) => `npm warn deprecated tool-${index}`);
    printedByPackageManager.text = [
      ...warnings,
      "npm error code E404",
      "npm error 404 Not Found - GET https://registry.npmjs.org/@sherlo%2freact-native-storybook",
      "npm warn a late warning",
    ].join("\n");
    workstationAnswers.addPackage.mockImplementation(async ({ command, projectRoot: root }) =>
      runInstall({ command, projectRoot: root }),
    );

    const message = await installSherlo().then(
      () => "",
      (error: Error) => error.message,
    );
    logFile = /Full output: (\S+)/.exec(message)?.[1] ?? "";

    expect(message).toContain("npm error code E404");
    expect(message).toContain("npm error 404 Not Found");
    expect(fs.readFileSync(logFile ?? "", "utf8")).toBe(
      `$ npm i @sherlo/react-native-storybook@^3\n\n${printedByPackageManager.text}\n`,
    );
  });
});
