import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import config from "../config";

vi.mock("../../helpers/trackProgress", () => ({
  default: vi.fn(async ({ sessionId }) => ({ sessionId })),
}));

let projectDir: string;
let originalCwd: string;

beforeEach(() => {
  originalCwd = process.cwd();
  projectDir = fs.mkdtempSync(path.join(os.tmpdir(), "sherlo-default-device-test-"));
  process.chdir(projectDir);
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  process.chdir(originalCwd);
  fs.rmSync(projectDir, { recursive: true, force: true });
});

/** THE ONE DEVICE A NEW CONFIG NAMES. */
describe("config defaults", () => {
  it("a new config names the project and one device, Pixel 7 Pro on Android 13", async () => {
    await config({ sessionId: null, projectId: "k3j9x2ab/4" });

    const written = JSON.parse(
      fs.readFileSync(path.join(projectDir, "sherlo.config.json"), "utf-8"),
    );

    expect(written.projectId).toBe("k3j9x2ab/4");
    expect(written.devices).toEqual([{ id: "pixel.7.pro", osVersion: "13" }]);
  });
});
