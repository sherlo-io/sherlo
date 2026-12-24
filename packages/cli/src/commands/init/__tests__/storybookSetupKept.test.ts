import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { stripVTControlCharacters } from "node:util";
import { describe, expect, it, vi } from "vitest";

const projectRoot = vi.hoisted(() => ({ path: "" }));
const workstationAnswers = vi.hoisted(() => ({
  addPackage: vi.fn(),
  installStorybook: vi.fn(async () => ({ updatedPnpmSettings: false })),
}));

vi.mock("../../../helpers/getCwd", () => ({ default: () => projectRoot.path }));
vi.mock("../../../helpers/spinner", () => ({
  default: () => {
    const spinner = { start: () => spinner, stop: () => spinner };
    return spinner;
  },
}));
vi.mock("../../../seams/workstation", () => ({ workstation: () => workstationAnswers }));

import { STORYBOOK_INSTALLER, STORYBOOK_VERSIONS } from "../../../constants";
import storybook from "../steps/storybook";

/**
 * A STORYBOOK SETUP INSTALLS IS STORYBOOK'S OWN. LEAVE IT AS IT IS BY DEFAULT: the index
 * Storybook's installer writes keeps its root registration, so Storybook opens as its default
 * setup does and the next steps never ask the reader to make it open. In an app with Expo 57 or
 * newer the index keeps Storybook's AsyncStorage storage, so async-storage stays in package.json;
 * an app with Expo 56 or older, or with no expo dependency, gets neither. Setup runs Storybook's
 * installer with its install skipped, trims what it added that setup does not keep, then installs
 * once. Every committed init pose whose run installed Storybook is read: the
 * files it wrote, and the screen it printed; and the Storybook step runs on an npm project.
 */

const POSES = path.join(__dirname, "../../../../poses/init");
const ASYNC_STORAGE = "@react-native-async-storage/async-storage";
const OPEN_STORYBOOK_STEP = "Let Sherlo open Storybook";

type PackageJson = {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

/** Every committed init pose that installed Storybook, with what it wrote and what it printed. */
function setupsThatInstalledStorybook(): {
  name: string;
  wrote: Record<string, unknown>;
  screen: string;
}[] {
  return fs
    .readdirSync(POSES)
    .filter((file) => file.endsWith(".pose.json"))
    .flatMap((file) => {
      const pose = JSON.parse(fs.readFileSync(path.join(POSES, file), "utf8")) as {
        workstation?: { storybook?: { wrote?: Record<string, unknown> } };
      };
      const wrote = pose.workstation?.storybook?.wrote;
      if (!wrote) return [];
      const name = file.replace(/\.pose\.json$/, "");
      const screen = stripVTControlCharacters(
        fs.readFileSync(path.join(POSES, `${name}.txt`), "utf8"),
      );
      return [{ name, wrote, screen }];
    });
}

/**
 * Whether Storybook's AsyncStorage storage is kept in an app: Expo 57 and newer keep it. Expo 56
 * and older, and an app with no expo dependency, do not.
 */
function keepsAsyncStorage(packageJson: PackageJson): boolean {
  const range = { ...packageJson.devDependencies, ...packageJson.dependencies }.expo;
  const major = Number(/\d+/.exec(range ?? "")?.[0] ?? 0);
  return major >= 57;
}

/** Each app folder the install wrote a Storybook index into, with its index and package.json. */
function appsOf(wrote: Record<string, unknown>): {
  folder: string;
  index: string;
  packageJson: PackageJson;
}[] {
  return Object.keys(wrote)
    .filter((file) => file.endsWith(".rnstorybook/index.ts"))
    .map((file) => {
      const folder = file.replace(/\.rnstorybook\/index\.ts$/, "");
      return {
        folder: folder || ".",
        index: wrote[file] as string,
        packageJson: wrote[`${folder}package.json`] as PackageJson,
      };
    });
}

describe("a Storybook setup installs is Storybook's own", () => {
  const setups = setupsThatInstalledStorybook();

  it("the poses that install Storybook are read", () => {
    expect(setups.length).toBeGreaterThan(0);
  });

  it("the index keeps Storybook's root registration, and no next step asks to open Storybook", () => {
    const withoutRegistration = setups.flatMap(({ name, wrote }) =>
      appsOf(wrote)
        .filter(
          ({ index }) =>
            !/\bregisterRootComponent\(StorybookUIRoot\)/.test(index) &&
            !/\bAppRegistry\.registerComponent\(appName, \(\) => StorybookUIRoot\)/.test(index),
        )
        .map(({ folder }) => `${name}: ${folder}`),
    );
    expect(withoutRegistration).toEqual([]);

    const askingToOpen = setups
      .filter(({ screen }) => screen.includes("Installed Storybook"))
      .filter(({ screen }) => screen.includes(OPEN_STORYBOOK_STEP))
      .map(({ name }) => name);
    expect(askingToOpen).toEqual([]);
  });

  it("an app with Expo 57 or newer keeps Storybook's AsyncStorage storage, and package.json names async-storage", () => {
    const withoutStorage = setups.flatMap(({ name, wrote }) =>
      appsOf(wrote)
        .filter(({ packageJson }) => keepsAsyncStorage(packageJson))
        .filter(
          ({ index, packageJson }) =>
            !index.includes(`import AsyncStorage from '${ASYNC_STORAGE}';`) ||
            !index.includes("getItem: AsyncStorage.getItem") ||
            !(ASYNC_STORAGE in { ...packageJson.devDependencies, ...packageJson.dependencies }),
        )
        .map(({ folder }) => `${name}: ${folder}`),
    );
    expect(withoutStorage).toEqual([]);
  });

  // shouldPersistSelection true with no storage makes Storybook 11.0.1 warn "Please set storage in
  // getStorybookUI" on every story switch, so the index of an app without storage turns it off.
  it("an app with Expo 56 or older, or no expo, gets no async-storage, and its index has shouldPersistSelection false, no AsyncStorage and no storage option", () => {
    const bareApps = setups.flatMap(({ name, wrote }) =>
      appsOf(wrote)
        .filter(({ packageJson }) => !keepsAsyncStorage(packageJson))
        .map((app) => ({ name, ...app })),
    );
    expect(bareApps.length).toBeGreaterThan(0);
    const expoRange = ({ packageJson }: { packageJson: PackageJson }) =>
      ({ ...packageJson.devDependencies, ...packageJson.dependencies }).expo;
    expect(bareApps.some((app) => expoRange(app) === undefined)).toBe(true);
    expect(bareApps.some((app) => /\b55\b/.test(expoRange(app) ?? ""))).toBe(true);
    const withStorage = bareApps
      .filter(
        ({ index, packageJson }) =>
          index.includes("AsyncStorage") ||
          index.includes("storage:") ||
          !index.includes("shouldPersistSelection: false") ||
          ASYNC_STORAGE in { ...packageJson.devDependencies, ...packageJson.dependencies },
      )
      .map(({ name, folder }) => `${name}: ${folder}`);
    expect(withStorage).toEqual([]);
  });

  it("setup runs create-storybook with its skip-install option, trims what the installer added, then installs once", async () => {
    projectRoot.path = fs.mkdtempSync(path.join(os.tmpdir(), "sherlo-storybook-step-"));
    fs.writeFileSync(path.join(projectRoot.path, "package.json"), "{}");
    // npm's lock file: setup installs with the package manager it can tell, never a guessed one.
    fs.writeFileSync(path.join(projectRoot.path, "package-lock.json"), "{}");
    vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      await storybook({ hasStorybook: false });
    } finally {
      vi.restoreAllMocks();
      fs.rmSync(projectRoot.path, { recursive: true, force: true });
    }

    expect(workstationAnswers.installStorybook).toHaveBeenCalledTimes(1);
    expect(workstationAnswers.addPackage).not.toHaveBeenCalled();
    const [{ installerCommand, command }] = workstationAnswers.installStorybook.mock
      .calls[0] as unknown as [{ installerCommand: string; command: string }];
    expect(installerCommand).toBe(
      `npx ${STORYBOOK_INSTALLER.spec} ${STORYBOOK_INSTALLER.flags.join(" ")}`,
    );
    expect(STORYBOOK_INSTALLER.flags).toContain("--skip-install");
    for (const [name, version] of Object.entries(STORYBOOK_VERSIONS)) {
      expect(command).toContain(`${name}@${version}`);
    }

    // What the installer adds and setup trims: the actions addon, cross-env with the storybook:ios
    // and storybook:android scripts, the datetimepicker plugin.
    const untrimmed = setups.flatMap(({ name, wrote }) =>
      Object.entries(wrote)
        .filter(([file, content]) => {
          const text = typeof content === "string" ? content : JSON.stringify(content);
          if (file.endsWith("package.json")) {
            return /"cross-env"|"storybook:(ios|android)"|addon-ondevice-actions/.test(text);
          }
          if (file.endsWith(".rnstorybook/main.ts")) return text.includes("addon-ondevice-actions");
          if (file.endsWith("app.json")) return text.includes("datetimepicker");
          return false;
        })
        .map(([file]) => `${name}: ${file}`),
    );
    expect(untrimmed).toEqual([]);
  });

  it("a Yarn 2+ app has its Storybook install command end with --json", async () => {
    projectRoot.path = fs.mkdtempSync(path.join(os.tmpdir(), "sherlo-storybook-berry-"));
    fs.writeFileSync(
      path.join(projectRoot.path, "package.json"),
      '{"packageManager":"yarn@4.1.0"}',
    );
    fs.writeFileSync(path.join(projectRoot.path, "yarn.lock"), "__metadata:\n  version: 8\n");
    vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      await storybook({ hasStorybook: false });
    } finally {
      vi.restoreAllMocks();
      fs.rmSync(projectRoot.path, { recursive: true, force: true });
    }

    const [{ command }] = workstationAnswers.installStorybook.mock.calls.at(-1) as unknown as [
      { command: string },
    ];
    expect(command.startsWith("yarn add ")).toBe(true);
    expect(command.endsWith(" --json")).toBe(true);
  });

  // async-storage beside them (only in an app with Expo 57 or newer) is asserted by the AsyncStorage tests above.
  it("of Storybook's own packages, package.json names only storybook, @storybook/react-native and @storybook/react-native-ui-lite", () => {
    const otherThanKept = setups.flatMap(({ name, wrote }) =>
      appsOf(wrote)
        .filter(({ packageJson }) => {
          const storybookPackages = Object.keys({
            ...packageJson.dependencies,
            ...packageJson.devDependencies,
          })
            .filter((packageName) => packageName.includes("storybook"))
            .sort();
          return storybookPackages.join() !== Object.keys(STORYBOOK_VERSIONS).sort().join();
        })
        .map(({ folder }) => `${name}: ${folder}`),
    );
    expect(otherThanKept).toEqual([]);
  });

  it("the installer's example stories stay, so a finished setup's first next step is to replace them", () => {
    const finished = setups.filter(
      ({ screen }) =>
        screen.includes("Installed Storybook") && screen.trimEnd().endsWith("[exit 0]"),
    );
    expect(finished.length).toBeGreaterThan(0);
    const withoutExampleStories = finished
      .filter(({ screen }) => !screen.includes("1. Replace the example stories"))
      .map(({ name }) => name);
    expect(withoutExampleStories).toEqual([]);
  });
});
