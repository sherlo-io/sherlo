/**
 * `sherlo test` in EAS mode: what stops a project EAS cannot build, and what travels to Expo's
 * machine before the builds start. Which ignore rules keep the hand-over file out of EAS's upload
 * is ./easHandOver.test.ts's table.
 *
 * The command runs for real over a project folder, against the faked outside world
 * (`src/__tests__/outsideWorld`): the `eas` program and the service answer.
 */
import fs from "fs";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openOutsideWorld, type OutsideWorld } from "../../../../__tests__/outsideWorld";
import type { ProjectFiles } from "../../../../__tests__/outsideWorld/project";
import { test as sherloTest } from "../..";

const PROJECT_TOKEN = "posetokenposetokenposetokenpose1tm0000017";
const TICKET = "sbt_theticketoftest1";
const ANDROID = { id: "pixel.7", osVersion: "14" };
const IOS = { id: "iphone.15", osVersion: "17" };

const HOOK_SCRIPTS = {
  "eas-build-on-complete": "sherlo eas-build-on-complete",
  "eas-build-on-cancel": "sherlo eas-build-on-complete",
};
const PROFILE = {
  distribution: "internal",
  env: { SHERLO_BUILD: "storybook" },
  android: { buildType: "apk" },
  ios: { simulator: true },
};
const DEPENDENCIES = { "react-native": "0.76.0", "@sherlo/react-native-storybook": "2.0.0" };
const PACKAGE_JSON = {
  name: "my-app",
  main: "index.js",
  dependencies: DEPENDENCIES,
  scripts: HOOK_SCRIPTS,
  devDependencies: { sherlo: "^3.0.0" },
};

let world: OutsideWorld;

beforeEach(async () => {
  world = await openOutsideWorld();
  world.programs.on("eas", { argsInclude: "--version", stdout: "eas-cli/12.0.0" });
  world.programs.on("eas", { argsInclude: "build", stdout: '[{"id":"build-1"}]' });
  world.service.answer("openBuild", { build: { index: 13 }, buildTicket: TICKET });
  gate(["android", "ios"]);
});
afterEach(() => world.close());

describe("a project EAS cannot build is refused before a test is opened", () => {
  it.each<[string, ProjectFiles, RegExp]>([
    [
      "a hook script is missing",
      {
        "package.json": {
          ...PACKAGE_JSON,
          scripts: { "eas-build-on-complete": "sherlo eas-build-on-complete" },
        },
      },
      /package\.json has no "eas-build-on-cancel" script[\s\S]*"eas-build-on-cancel": "sherlo eas-build-on-complete"/,
    ],
    [
      "a hook script does not call Sherlo",
      {
        "package.json": {
          ...PACKAGE_JSON,
          scripts: { ...HOOK_SCRIPTS, "eas-build-on-cancel": "echo cancelled" },
        },
      },
      /the "eas-build-on-cancel" script in package\.json doesn't run Sherlo/,
    ],
    [
      "the app does not depend on the sherlo package",
      { "package.json": { ...PACKAGE_JSON, devDependencies: {} } },
      /package\.json doesn't list "sherlo" as a dependency[\s\S]*npm install --save-dev sherlo/,
    ],
    [
      "eas.json has no profile of that name",
      { "eas.json": { build: { production: PROFILE } } },
      /eas\.json has no "sherlo" build profile[\s\S]*"env": \{ "SHERLO_BUILD": "storybook" \}/,
    ],
    [
      "the profile does not build Storybook",
      { "eas.json": { build: { sherlo: { ...PROFILE, env: {} } } } },
      /the "sherlo" profile in eas\.json doesn't set SHERLO_BUILD[\s\S]*"SHERLO_BUILD": "storybook"/,
    ],
    [
      "EAS would leave the hand-over file out of its upload",
      { ".easignore": ".sherlo/\n" },
      /EAS would leave \.sherlo\/data\.json out/,
    ],
  ])("%s", async (_case, files, message) => {
    const projectRoot = easProject(files);

    const run = await runTest(projectRoot);

    expect(run.exitCode).toBe(1);
    expect(run.error!.message).toMatch(message);
    expectNothingStarted();
  });

  it("the eas program is not installed", async () => {
    world.programs.on("eas", { argsInclude: "--version", code: 127 });
    const projectRoot = easProject();

    const run = await runTest(projectRoot);

    expect(run.exitCode).toBe(1);
    expect(run.error!.message).toMatch(
      /the eas program isn't installed on this machine[\s\S]*npm install --global eas-cli/,
    );
    expectNothingStarted();
  });
});

describe("a project EAS can build", () => {
  it("opens an empty slot per platform and hands EAS the ticket, never the project token", async () => {
    const projectRoot = easProject({
      "sherlo.config.json": {
        devices: [ANDROID, IOS],
        build: { tool: "eas", easProfile: "storybook-ci" },
      },
      "eas.json": { build: { "storybook-ci": PROFILE } },
    });
    // The faked service is reached through SHERLO_API_URL, as a team's own copy of Sherlo would be.
    const apiUrl = process.env.SHERLO_API_URL;

    const run = await runTest(projectRoot);

    expect(run.error).toBeUndefined();
    const asked = sent("openBuild");
    expect(asked.asyncUpload).toBe(true);
    expect(asked).not.toHaveProperty("binaryHashes");
    expect(asked.pushFacts.platforms).toEqual({
      android: { madeBy: "eas" },
      ios: { madeBy: "eas" },
    });
    expect(easBuilds()).toEqual([
      "build --platform android --profile storybook-ci",
      "build --platform ios --profile storybook-ci",
    ]);
    const handOver = readHandOver(projectRoot);
    expect(handOver).toMatchObject({
      buildIndex: 13,
      profile: "storybook-ci",
      ticket: TICKET,
      teamId: "tm000001",
      projectIndex: 7,
      apiUrl,
    });
    // Each base is registered with the fingerprint the server was asked about, taken before EAS.
    for (const { variables } of world.service.requests("checkStagedGate")) {
      expect(handOver.fingerprints[variables.platform as string]).toMatchObject({
        hash: variables.baseFingerprint,
      });
    }
    expect(JSON.stringify(handOver)).not.toContain("posetoken");
    expect(run.output).toContain("b=13");
  });

  it("passes in a monorepo, and builds only the platform the server refused", async () => {
    const root = world.project(
      {
        "package.json": { private: true, devDependencies: { sherlo: "^3.0.0" } },
        "apps/shop/package.json": {
          name: "shop",
          main: "index.js",
          dependencies: DEPENDENCIES,
          scripts: {
            "eas-build-on-complete": "npx sherlo eas-build-on-complete",
            "eas-build-on-cancel": "yarn sherlo eas-build-on-complete",
          },
        },
        ...nativeApp("apps/shop/"),
        // EAS reads the ignore file at the repository's root.
        ".easignore": "node_modules\n",
      },
      // The repository's root is where the search for the dependency ends.
      { git: true },
    );
    const projectRoot = path.join(root, "apps/shop");
    gate(["ios"]);

    const run = await runTest(projectRoot);

    expect(run.error).toBeUndefined();
    expect(easBuilds()).toEqual(["build --platform ios --profile sherlo"]);
    const handOver = readHandOver(projectRoot);
    expect(Object.keys(handOver.fingerprints)).toEqual(["ios"]);
  });

  it("writes the hand-over file before the builds start, and --wait waits for the result", async () => {
    // What the EAS build writes over the file stays only when the file was there first.
    world.programs.on("eas", {
      argsInclude: "build",
      stdout: '[{"id":"build-1"}]',
      writes: [{ path: ".sherlo/data.json", content: '{"seenBy":"eas"}' }],
    });
    world.service.answer("getBuildStatus", {
      runStatus: "finished",
      viewStatusesCount: { approved: 0, noChanges: 2, reported: 0, unreviewed: 0 },
    });
    const projectRoot = easProject();

    const run = await runTest(projectRoot, { wait: true });

    expect(run.error).toBeUndefined();
    expect(readHandOver(projectRoot)).toEqual({ seenBy: "eas" });
    expect(easBuilds()).toHaveLength(2);
    expect(world.service.requests("getBuildStatus")).not.toEqual([]);
  });
});

/* ========================================================================== */

/** The files a React Native app needs beside its package.json, under `folder`. */
function nativeApp(folder = ""): ProjectFiles {
  return Object.fromEntries(
    Object.entries({
      "index.js": "",
      "sherlo.config.json": { devices: [ANDROID, IOS], build: { tool: "eas" } },
      "eas.json": { build: { sherlo: PROFILE } },
      // EAS reads this one instead of .gitignore, so the hand-over file is uploaded.
      ".easignore": "node_modules\n",
      ".gitignore": "node_modules\n.sherlo\n",
      "android/gradle.properties": "hermesEnabled=true\n",
      "ios/Podfile": "use_react_native!(:hermes_enabled => true)\n",
      "node_modules/react-native/package.json": { name: "react-native", version: "0.76.0" },
      "node_modules/@sherlo/react-native-storybook/package.json": {
        name: "@sherlo/react-native-storybook",
        version: "2.0.0",
      },
      "node_modules/@sherlo/react-native-storybook/index.js": "",
    }).map(([file, content]) => [folder + file, content]),
  );
}

function easProject(files: ProjectFiles = {}) {
  return world.project({ "package.json": PACKAGE_JSON, ...nativeApp(), ...files });
}

/** The service's answer: the platforms named need a new app build. */
function gate(refused: string[]) {
  world.service.answer("checkStagedGate", ({ platform }) =>
    refused.includes(platform as string)
      ? { outcome: "full-build-needed", diff: [] }
      : { outcome: "fast", diff: [], storedBuildIndex: 3 },
  );
}

/** `sherlo test`, as a CI job runs it: with the project token. */
function runTest(projectRoot: string, options: { wait?: boolean } = {}) {
  process.env.SHERLO_TOKEN = PROJECT_TOKEN;
  return world.run(() => sherloTest({ projectRoot, ...options } as never));
}

const easBuilds = () =>
  world.programs
    .calls("eas")
    .filter(({ args }) => args[0] === "build")
    .map(({ args }) => args.slice(0, 5).join(" "));
const sent = (operation: string): Record<string, any> =>
  world.service.requests(operation).at(-1)!.variables;
const readHandOver = (projectRoot: string): Record<string, any> =>
  JSON.parse(fs.readFileSync(path.join(projectRoot, ".sherlo", "data.json"), "utf8"));

function expectNothingStarted() {
  expect(world.service.requests("openBuild")).toEqual([]);
  expect(easBuilds()).toEqual([]);
}
