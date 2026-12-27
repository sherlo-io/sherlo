/**
 * WHAT `sherlo init` DOES TO THIS MACHINE AND READS OFF IT: the person at the keyboard, the team's
 * features, the package manager and the registry.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { gzipSync } from "zlib";
import { defaultAgents } from "agent-cli-detector";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import { openOutsideWorld, type OutsideWorld } from "../../__tests__/outsideWorld";
import { forgetScenesFlag, liveWorkstation, type InstallFailure } from "..";
import { INSTALLER_INDEX } from "./support/installerFiles";
import { removeRunLogFolder } from "./support/removeRunLogFolder";

vi.mock("node-fetch", async (importOriginal) =>
  (await import("../../__tests__/outsideWorld/registry")).redirected(await importOriginal()),
);

// The time limit a command is started with is Node's own timer, which the fake clock cannot move:
// each limit is noted as asked for, and a command that hangs gets a short one in its place.
const started = vi.hoisted(() => ({ limits: [] as number[], hangs: false }));
vi.mock("child_process", async (importOriginal) => {
  const real = await importOriginal<typeof import("child_process")>();
  const exec = (command: string, options: { timeout?: number }, ended: () => void) => {
    started.limits.push(options.timeout ?? 0);
    const timeout = started.hangs ? 300 : options.timeout;
    return real.exec(command, { ...options, timeout }, ended);
  };
  return { ...real, exec, default: { ...real, exec } };
});

const PACKAGE = "/@react-native-async-storage%2Fasync-storage";

// A package manager that never ends: one file for the whole test file, as macOS checks every new
// program file the first time it starts.
const hungFolder = fs.mkdtempSync(path.join(os.tmpdir(), "hung-yarn-"));
fs.writeFileSync(path.join(hungFolder, "yarn"), "#!/bin/sh\nexec sleep 30\n", { mode: 0o755 });
afterAll(() => fs.rmSync(hungFolder, { recursive: true, force: true }));

let world: OutsideWorld;
let logFile: string | undefined;

beforeEach(async () => {
  world = await openOutsideWorld();
  forgetScenesFlag();
  started.limits = [];
  started.hangs = false;
});

afterEach(async () => {
  forgetScenesFlag();
  await world.close();
});

// The run's log folder is made once and kept for the whole run, so it goes after the last test.
afterAll(() => removeRunLogFolder(logFile));

const hangYarn = () => {
  started.hangs = true;
  process.env.PATH = `${hungFolder}${path.delimiter}${process.env.PATH}`;
};

it("a coding agent is nobody at the keyboard", () => {
  // The machine running this test may itself be inside an agent, so it starts with no marker.
  for (const agent of defaultAgents) {
    for (const signal of agent.env ?? []) delete process.env[signal.name];
    for (const sessionVariable of agent.sessionEnv ?? []) delete process.env[sessionVariable];
  }

  world.terminal({ isTTY: true });
  expect(liveWorkstation.somebodyIsAtTheKeyboard()).toBe(true);

  process.env.CLAUDECODE = "1";
  expect(liveWorkstation.somebodyIsAtTheKeyboard()).toBe(false);

  delete process.env.CLAUDECODE;
  process.env.CI = "true";
  expect(liveWorkstation.somebodyIsAtTheKeyboard()).toBe(false);

  delete process.env.CI;
  world.terminal({ isTTY: false });
  expect(liveWorkstation.somebodyIsAtTheKeyboard()).toBe(false);
});

it("a failed team list is not read as flags off", async () => {
  world.service.answer("listTeams", [
    { id: "k3j9x2ab", name: "Acme", featureFlags: { scenes: true, agentSkills: true } },
  ]);
  world.savedLogins({ [world.service.url]: { token: "t", email: "a@b.c" } });
  expect(liveWorkstation.scenesFlag()).toBeUndefined();

  await liveWorkstation.askScenesFlag("k3j9x2ab/1");
  expect(liveWorkstation.scenesFlag()).toBe("on");
  await liveWorkstation.askScenesFlag("zz9999zz/1");
  expect(liveWorkstation.scenesFlag()).toBe("off");

  await liveWorkstation.settleTeamFlags("k3j9x2ab/1", undefined, "t");
  expect(liveWorkstation.scenesFlag()).toBe("on");
  expect(liveWorkstation.agentSkillsFlag()).toBe("on");

  forgetScenesFlag();
  world.service.refuse("listTeams", { errorType: "InternalFailure", message: "try later" });

  await expect(liveWorkstation.settleTeamFlags("k3j9x2ab/1", undefined, "t")).rejects.toThrow();
  expect(liveWorkstation.scenesFlag()).toBeUndefined();
  expect(liveWorkstation.agentSkillsFlag()).toBeUndefined();
});

it("a failed install keeps its output and a hung one is stopped", async () => {
  const projectRoot = world.project();
  const add = () =>
    liveWorkstation
      .addPackage({
        packageSpec: "@sherlo/react-native-storybook",
        command: "yarn add @sherlo/react-native-storybook",
        projectRoot,
      })
      .then(
        () => null,
        (error: InstallFailure) => error,
      );
  world.programs.on("yarn", { stdout: "Resolving packages\n", stderr: "ERR 404\n", code: 1 });

  const failure = (await add())!;
  logFile = failure.logFile;

  expect(failure.output).toContain("Resolving packages");
  expect(failure.output).toContain("ERR 404");
  expect(fs.readFileSync(failure.logFile, "utf8")).toBe(
    `$ yarn add @sherlo/react-native-storybook\n\n${failure.output}\n`,
  );

  // A hung install is stopped after twenty minutes.
  hangYarn();

  expect(await add()).not.toBeNull();
  expect(started.limits.at(-1)).toBe(20 * 60_000);
});

it("tool versions that cannot be read are null", async () => {
  const projectRoot = world.project();
  const rows: [
    tool: "yarn" | "pnpm",
    printed: string,
    code: number,
    read: string | number | null,
  ][] = [
    ["yarn", "1440\n", 0, 1440],
    ["yarn", "undefined\n", 0, null],
    ["yarn", "1440\n", 1, null],
    ["pnpm", "10.4.1\n", 0, "10.4.1"],
    ["pnpm", "not a version\n", 0, null],
    ["pnpm", "10.4.1\n", 1, null],
  ];
  const read = (tool: "yarn" | "pnpm") =>
    tool === "yarn"
      ? liveWorkstation.readYarnAgeGateMinutes(projectRoot)
      : liveWorkstation.readPnpmVersion(projectRoot);

  for (const [tool, stdout, code, expected] of rows) {
    world.programs.on(tool, { stdout, code });

    expect(await read(tool), `${tool} ${stdout} ${code}`).toBe(expected);
  }
  expect(world.programs.calls().map((call) => `${call.program} ${call.args.join(" ")}`)).toContain(
    "yarn config get npmMinimalAgeGate",
  );

  // A package manager that does not answer counts as none after ten seconds.
  hangYarn();

  expect(await read("yarn")).toBeNull();
  expect(started.limits.at(-1)).toBe(10_000);
});

/** A tar archive of one podspec, gzipped, as the registry serves a release. */
function releaseArchive(podspec: string): Buffer {
  const header = Buffer.alloc(512);
  header.write("package/RNCAsyncStorage.podspec", 0, "utf8");
  header.write(`${podspec.length.toString(8).padStart(11, "0")}\0`, 124, "utf8");
  const content = Buffer.alloc(512);
  content.write(podspec, 0, "utf8");
  return gzipSync(Buffer.concat([header, content, Buffer.alloc(1024)]));
}

it("the async storage release is read or null", async () => {
  const release = { version: "2.2.0", dist: { tarball: "https://registry.npmjs.org/release.tgz" } };
  const serve = (answer: object, podspec: string) => {
    world.service.route("GET", `${PACKAGE}/2.2.0`, () => ({ body: answer }));
    world.service.route("GET", "/release.tgz", () => ({ body: releaseArchive(podspec) }));
  };
  const rows: [what: string, answer: object, podspec: string, read: object | null][] = [
    [
      "a release",
      release,
      's.platforms = { :ios => "15.1", :osx => "11" }',
      { version: "2.2.0", iosMinimum: "15.1" },
    ],
    ["an answer that is no release", { error: "Not found" }, "", null],
    ["a release with no archive", { version: "2.2.0", dist: {} }, "", null],
    ["a podspec that names no iOS", release, 's.name = "x"', null],
  ];

  // The registry is out of reach: nothing answers at this address yet.
  expect(await liveWorkstation.readAsyncStorageRelease("2.2.0")).toBeNull();
  for (const [what, answer, podspec, read] of rows) {
    serve(answer, podspec);

    expect(await liveWorkstation.readAsyncStorageRelease("2.2.0"), what).toEqual(read);
  }

  // Setup's install reads the release an Expo SDK picks from that registry.
  const projectRoot = world.project();
  const put = (file: string, content: string) => {
    fs.mkdirSync(path.dirname(path.join(projectRoot, file)), { recursive: true });
    fs.writeFileSync(path.join(projectRoot, file), content);
  };
  put("package.json", '{ "name": "app", "dependencies": { "expo": "~57.0.0" } }');
  put("node_modules/expo/package.json", "{}");
  put(
    "node_modules/expo/bundledNativeModules.json",
    '{ "@react-native-async-storage/async-storage": "2.2.0" }',
  );
  serve(release, 's.platforms = { :ios => "15.0" }');
  world.programs.on("npx", {
    writes: [{ path: ".rnstorybook/index.ts", content: INSTALLER_INDEX }],
  });
  world.programs.on("npm");

  await liveWorkstation.installStorybook({
    installerCommand: "npx create-storybook@11.0.1",
    command: "npm i storybook@11.0.1",
    projectRoot,
    pnpmSettingsFile: path.join(projectRoot, "pnpm-workspace.yaml"),
  });

  const { dependencies } = JSON.parse(
    fs.readFileSync(path.join(projectRoot, "package.json"), "utf8"),
  );
  expect(dependencies["@react-native-async-storage/async-storage"]).toBe("2.2.0");

  // A registry that sends nothing for thirty seconds.
  let asked = () => {};
  const arrived = new Promise<void>((resolve) => (asked = resolve));
  world.service.route("GET", `${PACKAGE}/2.2.0`, () => {
    asked();
    return new Promise<never>(() => {});
  });
  world.clock.freeze("2026-01-01T00:00:00Z");
  let ended = false;
  const stalled = liveWorkstation.readAsyncStorageRelease("2.2.0").finally(() => (ended = true));
  await arrived;

  await world.clock.advance(29_000);
  expect(ended).toBe(false);
  await world.clock.advance(1_000);

  expect(await stalled).toBeNull();
});
