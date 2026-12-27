/**
 * THE STORYBOOK STEP ON AN APP WITHOUT STORYBOOK: whether the app gets async storage, and what of
 * the installer's files setup keeps.
 *
 * The step runs for real against the faked outside world (`src/__tests__/outsideWorld`): the fake
 * `npx` lays the files Storybook's installer writes, and the npm registry is the faked service.
 */
import fs from "fs";
import path from "path";
import { gzipSync } from "zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openOutsideWorld, type OutsideWorld } from "../../../../__tests__/outsideWorld";
import { layInstallerFiles, writeApp } from "../../../../seams/__tests__/support/installerFiles";
import { storybook } from "..";

vi.mock("node-fetch", async (importOriginal) =>
  (await import("../../../../__tests__/outsideWorld/registry")).redirected(await importOriginal()),
);

const ASYNC_STORAGE = "@react-native-async-storage/async-storage";
const RELEASE = "/@react-native-async-storage%2Fasync-storage/2.2.0";

let world: OutsideWorld;

beforeEach(async () => {
  world = await openOutsideWorld();
});

afterEach(async () => {
  await world.close();
});

const read = (file: string) => fs.readFileSync(file, "utf8");
const packageJson = () => JSON.parse(read("package.json"));

/** An app's package.json, and what its installed Expo picks for native modules when it has one. */
type App = { dependencies: Record<string, string>; expoPicks?: Record<string, string> };

const bareApp: App = { dependencies: { "react-native": "0.82.0" } };
const expoApp = (own: Record<string, string> = {}): App => ({
  dependencies: { expo: "~57.0.0", ...own },
  expoPicks: {
    [ASYNC_STORAGE]: "2.2.0",
    "react-native-reanimated": "~4.2.1",
    "react-native-worklets": "0.7.0",
  },
});

/** The files Storybook's installer writes into this app, as the fake `npx` leaves them. */
function installerWrites(app: App) {
  const scratch = fs.mkdtempSync(path.join(world.root, "installer-"));
  writeApp(scratch, { name: "app", dependencies: app.dependencies }, { expo: {} });
  layInstallerFiles(scratch);
  return ["package.json", "app.json", ".rnstorybook/index.ts", ".rnstorybook/main.ts"].map(
    (file) => ({ path: file, content: read(path.join(scratch, file)) }),
  );
}

/** Runs the Storybook step on the app, the registry's release declaring this iOS version. */
async function setUpStorybook(app: App, iosMinimum: string | null) {
  world.project({
    "package.json": { name: "app", dependencies: app.dependencies },
    "app.json": { expo: {} },
    "package-lock.json": "{}",
    ...(app.expoPicks && {
      "node_modules/expo/package.json": { version: "57.0.0" },
      "node_modules/expo/bundledNativeModules.json": app.expoPicks,
    }),
  });
  world.programs.on("npx", { writes: installerWrites(app) });
  world.programs.on("npm", {});
  if (iosMinimum !== null) serveRelease(iosMinimum);

  const run = await world.run(() => storybook({ hasStorybook: false }));
  expect(run.error).toBeUndefined();
}

/** The registry's answer about async-storage 2.2.0: its tarball, holding the podspec. */
function serveRelease(iosMinimum: string): void {
  const podspec = `s.platforms = { :ios => "${iosMinimum}" }`;
  const header = Buffer.alloc(512);
  header.write("package/RNCAsyncStorage.podspec", 0, "utf8");
  header.write(`${podspec.length.toString(8).padStart(11, "0")}\0`, 124, "utf8");
  const content = Buffer.alloc(512);
  content.write(podspec, 0, "utf8");
  const tarball = gzipSync(Buffer.concat([header, content, Buffer.alloc(1024)]));

  world.service.route("GET", RELEASE, () => ({
    body: { version: "2.2.0", dist: { tarball: "https://registry.npmjs.org/tarball.tgz" } },
  }));
  world.service.route("GET", "/tarball.tgz", () => ({ body: tarball }));
}

describe("whether the app gets async storage", () => {
  it.each<[string, App, string, boolean]>([
    ["a bare app, always", bareApp, "13.4", true],
    ["an Expo app whose release needs iOS 15", expoApp(), "15.0", true],
    ["an Expo app whose release needs less than iOS 15", expoApp(), "13.4", false],
  ])("%s", async (_case, app, iosMinimum, added) => {
    await setUpStorybook(app, iosMinimum);

    const index = read(".rnstorybook/index.ts");
    expect(ASYNC_STORAGE in packageJson().dependencies).toBe(added);
    expect(index.includes("AsyncStorage.getItem")).toBe(added);
    expect(index.includes("storage:")).toBe(added);
    expect(index.includes("shouldPersistSelection: false")).toBe(!added);
  });

  it("skips a release it cannot read and goes on with the setup", async () => {
    await setUpStorybook(expoApp(), null);

    expect(packageJson().dependencies).not.toHaveProperty(ASYNC_STORAGE);
    expect(packageJson().dependencies).toHaveProperty("storybook");
    expect(read(".rnstorybook/index.ts")).not.toContain("AsyncStorage");
    expect(world.programs.calls("npm")).toHaveLength(1);
  });

  it("leaves the app's own async storage as it is, and still adds the animation packages", async () => {
    await setUpStorybook(expoApp({ [ASYNC_STORAGE]: "~1.2.3-custom" }), "15.0");

    expect(read("package.json")).toContain(`"${ASYNC_STORAGE}": "~1.2.3-custom"`);
    expect(read(".rnstorybook/index.ts")).toContain("AsyncStorage.getItem");
    for (const call of [...world.programs.calls("npx"), ...world.programs.calls("npm")]) {
      expect(call.args.join(" ")).not.toContain(ASYNC_STORAGE);
    }
    expect(packageJson().dependencies).toMatchObject({
      "react-native-reanimated": "~4.2.1",
      "react-native-worklets": "0.7.0",
    });
  });
});

describe("what of the installer's files setup keeps", () => {
  it("runs the installer without its install, trims its extras, then installs", async () => {
    await setUpStorybook(expoApp(), "15.0");

    const [installer] = world.programs.calls("npx");
    expect(installer.args.join(" ")).toContain("--skip-install");
    expect(packageJson().devDependencies ?? {}).not.toHaveProperty("cross-env");
    expect(packageJson().scripts ?? {}).not.toHaveProperty(["storybook:ios"]);
    expect(packageJson().scripts ?? {}).not.toHaveProperty(["storybook:android"]);
    expect(read(".rnstorybook/main.ts")).not.toContain("addon-ondevice-actions");
    expect(read("app.json")).not.toContain("datetimepicker");

    const [install] = world.programs.calls("npm");
    expect(install.args).toContain("--save-exact");
    for (const name of ["storybook", "@storybook/react-native"]) {
      expect(install.args).toContain(`${name}@${packageJson().dependencies[name]}`);
    }
  });
});
