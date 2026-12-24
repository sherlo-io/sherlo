/**
 * WHAT THE CONFIG STEP WRITES: the project, never a token, and the phone the app's lowest Android
 * picks. The step runs on a posed project folder, posed server calls and a posed workstation.
 */
import fs from "fs";
import path from "path";
import { format } from "util";
import { describe, expect, it, vi } from "vitest";
import {
  installProjectFiles,
  posedProjectFiles,
  type PosedFiles,
} from "../../../../seams/projectFiles";
import { installServerCalls, posedServerCalls } from "../../../../seams/serverCalls";
import {
  installWorkstation,
  posedWorkstation,
  type Workstation,
} from "../../../../seams/workstation";
import config from "../config";

const TEAM_ID = "k3j9x2ab";

describe("what the config step writes", () => {
  it("setup writes the project into the config and never a token", async () => {
    const created = await runConfigStep({ files: {}, projectToWrite: `${TEAM_ID}/4` });
    expect(created.config).toEqual({
      projectId: `${TEAM_ID}/4`,
      devices: [{ id: "pixel.7.pro", osVersion: "13" }],
    });
    expect(plain(created.printed)).toContain("Created config");
    expect(plain(created.printed)).toMatch(/Created config +sherlo\.config\.json$/m);

    // An older setup's token stays where it was, untouched; the project replaces the old one.
    const olderToken = `${"c".repeat(32)}${TEAM_ID}2`;
    const updated = await runConfigStep({
      files: {
        "sherlo.config.json": {
          token: olderToken,
          projectId: `${TEAM_ID}/2`,
          devices: [{ id: "pixel.7.pro", osVersion: "13" }],
        },
      },
      projectToWrite: `${TEAM_ID}/4`,
    });
    expect(updated.config).toEqual({
      token: olderToken,
      projectId: `${TEAM_ID}/4`,
      devices: [{ id: "pixel.7.pro", osVersion: "13" }],
    });
  });

  it("setup writes the project as projectId and no key called project", async () => {
    const created = await runConfigStep({ files: {}, projectToWrite: `${TEAM_ID}/4` });
    expect(created.config.projectId).toBe(`${TEAM_ID}/4`);
    expect(Object.keys(created.config)).not.toContain("project");
  });

  it("an app whose lowest Android is 14 gets an Android 14 phone in its config", async () => {
    const fromGradle = await runConfigStep({
      files: { "android/build.gradle": "buildscript {\n  ext {\n    minSdkVersion = 34\n  }\n}\n" },
      projectToWrite: `${TEAM_ID}/4`,
    });
    expect(fromGradle.config.devices).toEqual([{ id: "pixel.8", osVersion: "14" }]);

    const fromProperties = await runConfigStep({
      files: { "android/gradle.properties": "org.gradle.jvmargs=-Xmx2g\nminSdkVersion=34\n" },
      projectToWrite: `${TEAM_ID}/4`,
    });
    expect(fromProperties.config.devices).toContainEqual({ id: "pixel.8", osVersion: "14" });

    const expoApp = await runConfigStep({
      files: {
        "app.json": {
          expo: { plugins: [["expo-build-properties", { android: { minSdkVersion: 34 } }]] },
        },
      },
      projectToWrite: `${TEAM_ID}/4`,
    });
    expect(expoApp.config.devices).toContainEqual({ id: "pixel.8", osVersion: "14" });
  });

  it("an Expo app whose app.config sets its lowest Android to 14 gets an Android 14 phone in its config", async () => {
    const resolved = JSON.stringify({
      plugins: ["expo-router", ["expo-build-properties", { android: { minSdkVersion: 34 } }]],
    });
    for (const configFile of ["app.config.ts", "app.config.js"]) {
      const run = await runConfigStep({
        files: { [configFile]: "export default {};\n" },
        projectToWrite: `${TEAM_ID}/4`,
        expoConfig: resolved,
      });
      expect(run.config.devices).toEqual([{ id: "pixel.8", osVersion: "14" }]);
    }

    // An Expo command that fails never stops setup: the devices are today's.
    const failed = await runConfigStep({
      files: { "app.config.ts": "export default {};\n" },
      projectToWrite: `${TEAM_ID}/4`,
      expoConfig: new Error("expo is not installed"),
    });
    expect(failed.config.devices).toContainEqual({ id: "pixel.7.pro", osVersion: "13" });

    // The app.json plugins are read first: an app.config that spreads them needs no Expo command.
    const spreadFromAppJson = await runConfigStep({
      files: {
        "app.json": {
          expo: { plugins: [["expo-build-properties", { android: { minSdkVersion: 34 } }]] },
        },
        "app.config.js": "module.exports = ({ config }) => config;\n",
      },
      projectToWrite: `${TEAM_ID}/4`,
      expoConfig: new Error("expo is not installed"),
    });
    expect(spreadFromAppJson.config.devices).toEqual([{ id: "pixel.8", osVersion: "14" }]);

    const appJsonBeforeExpo = await runConfigStep({
      files: {
        "app.json": {
          expo: { plugins: [["expo-build-properties", { android: { minSdkVersion: 34 } }]] },
        },
        "app.config.js": "module.exports = ({ config }) => config;\n",
      },
      projectToWrite: `${TEAM_ID}/4`,
      expoConfig: JSON.stringify({
        plugins: [["expo-build-properties", { android: { minSdkVersion: 24 } }]],
      }),
    });
    expect(appJsonBeforeExpo.config.devices).toEqual([{ id: "pixel.8", osVersion: "14" }]);
  });

  it("an app whose lowest Android is 13 or below keeps the Pixel 7 Pro on Android 13", async () => {
    const keptDevices = [{ id: "pixel.7.pro", osVersion: "13" }];

    const apps: PosedFiles[] = [
      { "android/build.gradle": "ext {\n  minSdkVersion = 33\n}\n" },
      { "android/app/build.gradle": "defaultConfig {\n  minSdk 24\n}\n" },
      { "android/build.gradle": "ext {\n  minSdkVersion = rootProject.ext.min\n}\n" },
      {},
    ];
    for (const files of apps) {
      const run = await runConfigStep({ files, projectToWrite: `${TEAM_ID}/4` });
      expect(run.config.devices).toEqual(keptDevices);
    }
  });
});

/** Run the config step in a project folder laid out from `files`, and read back what it wrote. */
async function runConfigStep({
  files,
  projectToWrite,
  expoConfig = new Error("no Expo command in this test"),
}: {
  files: PosedFiles;
  projectToWrite: string;
  /** What the stand-in for Expo's config command answers: the JSON text, or the error it fails with. */
  expoConfig?: string | Error;
}) {
  const folder = posedProjectFiles(files);
  const api = posedServerCalls([
    { call: "trackCliInit", with: { event: "5_config" }, answer: { sessionId: "init-session-1" } },
  ]);
  const standIn: Workstation = {
    ...posedWorkstation(undefined),
    readExpoConfig: () =>
      typeof expoConfig === "string" ? Promise.resolve(expoConfig) : Promise.reject(expoConfig),
  };
  const uninstall = [
    installProjectFiles(folder),
    installServerCalls(api),
    installWorkstation(standIn),
  ];

  try {
    const { printed, refusal } = await capturePrinted(() =>
      config({ sessionId: null, projectId: projectToWrite }),
    );
    expect(refusal).toBeUndefined();

    const written = fs.readFileSync(path.join(folder.root(), "sherlo.config.json"), "utf8");

    return { printed, config: JSON.parse(written) as Record<string, unknown> };
  } finally {
    for (const undo of uninstall.reverse()) undo();
    folder.remove();
  }
}

/** Run `body`, and answer everything it printed through the console, and how it ended. */
async function capturePrinted<Result>(body: () => Promise<Result>) {
  let printed = "";
  const record = (...args: unknown[]) => {
    printed += `${format(...args)}\n`;
  };
  const logSpy = vi.spyOn(console, "log").mockImplementation(record);
  const warnSpy = vi.spyOn(console, "warn").mockImplementation(record);

  let refusal: string | undefined;
  try {
    await body();
  } catch (error) {
    refusal = plain((error as Error).message)
      .replace(/^(AUTH )?ERROR: /, "")
      .trimEnd();
  } finally {
    logSpy.mockRestore();
    warnSpy.mockRestore();
  }

  return { printed, refusal };
}

/** Text with its colour taken off, for a case about words rather than styling. */
function plain(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\x1b\[[0-9;]*[A-Za-z]/g, "");
}
