/**
 * THE RERUN LINES: "words, then commands, then run setup again" is built in one place, and each
 * refusal that ends on it prints its own words and commands before the setup command.
 */
import { describe, expect, it } from "vitest";
import stripAnsi from "../../helpers/stripAnsi";
import {
  renderInstalledPackageUnreadable,
  renderFileAccessFailed,
  renderInvalidJson,
  renderMonorepoRoot,
  renderNotInAnApp,
  renderPackagesNotInstalled,
  renderPlugNPlay,
  renderReactNativeTooOld,
  renderWorkspacesWrongShape,
} from "../initAppRefusals";
import { renderLoginNotFinished } from "../initAccountRefusals";
import {
  renderSherloHeldBackByYarn,
  renderSherloNotPublished,
  renderStorybookInstallerFailed,
} from "../initInstallRefusals";
import { commandsThenSetupLines, rerunLines } from "../initRefusal";
import type { InitRefusal } from "../initRefusal";

const failed = {
  command: "npm install",
  tool: "npm",
  output: "npm error boom",
  logFile: "log.txt",
} as const;

function tail(refusal: InitRefusal, count: number): string[] {
  return stripAnsi(refusal.below).split("\n").slice(-count);
}

describe("the lines a refusal ends on to run setup again", () => {
  it("rerun lines print the intro, each command, then the setup command", () => {
    expect(stripAnsi(commandsThenSetupLines("Fix it:", ["one", "two"]).join("\n"))).toBe(
      "Fix it:\n  one\n  two\n  npx sherlo init",
    );
  });

  it("the closing rerun of a refusal that came from a folder goes back to it first", () => {
    expect(stripAnsi(rerunLines("x").join("\n"))).toBe(
      "\nThen run setup again. It picks up where it stopped:\n  cd x\n  npx sherlo init",
    );
  });

  it("the closing rerun of a refusal with no folder has no cd line", () => {
    expect(stripAnsi(rerunLines().join("\n"))).toBe(
      "\nThen run setup again. It picks up where it stopped:\n  npx sherlo init",
    );
  });

  it("rerun lines with no command print the intro, then the setup command", () => {
    expect(stripAnsi(commandsThenSetupLines("Again:").join("\n"))).toBe(
      "Again:\n  npx sherlo init",
    );
  });

  it("a folder that is no app is told to go to a folder and run setup again", () => {
    expect(tail(renderNotInAnApp({ folder: "/x" }), 3)).toEqual([
      "Go to your app's folder and run setup again:",
      "  cd <your app folder>",
      "  npx sherlo init",
    ]);
  });

  it("a monorepo root with several apps is told to pick one and run setup again", () => {
    expect(tail(renderMonorepoRoot({ appFolders: ["a", "b"] }), 3)).toEqual([
      "Go to the one to test and run setup again:",
      "  cd <your app folder>",
      "  npx sherlo init",
    ]);
  });

  it("a monorepo root with no app is told to run setup inside an app", () => {
    expect(tail(renderMonorepoRoot({ appFolders: [] }), 2)).toEqual([
      "Run setup inside your React Native app's folder:",
      "  npx sherlo init",
    ]);
  });

  it("a workspaces value of the wrong shape is told to install, then run setup again", () => {
    const refusal = renderWorkspacesWrongShape({
      file: "package.json",
      value: "apps/*",
      installCommand: "npm install",
    });
    expect(tail(refusal, 3)).toEqual([
      "Install your dependencies, then run setup again:",
      "  npm install",
      "  npx sherlo init",
    ]);
  });

  it("packages that are not installed are told to install, then run setup again", () => {
    const refusal = renderPackagesNotInstalled({
      packageName: "x",
      installCommand: "yarn install",
    });
    expect(tail(refusal, 3)).toEqual([
      "Install your dependencies, then run setup again:",
      "  yarn install",
      "  npx sherlo init",
    ]);
  });

  it("Plug and Play is told to install with yarn, then run setup again", () => {
    const refusal = renderPlugNPlay({ yarnrc: ".yarnrc.yml", pnpLine: null, yarnrcExists: true });
    expect(tail(refusal, 3)).toEqual([
      "Install your dependencies, then run setup again:",
      "  yarn install",
      "  npx sherlo init",
    ]);
  });

  it("an old Expo app is told the Expo upgrade commands, then to run setup again", () => {
    const refusal = renderReactNativeTooOld({
      current: "0.70.0",
      min: "0.82.0",
      isExpo: true,
      expoSdk: 50,
      minExpoSdk: 54,
      addReactNativeCommand: "yarn add react-native@0.82.0",
    });
    expect(tail(refusal, 4)).toEqual([
      "Upgrade Expo, then run setup again:",
      "  npx expo install expo@^54.0.0",
      "  npx expo install --fix",
      "  npx sherlo init",
    ]);
  });

  it("an old React Native app is told to add the package, then to run setup again", () => {
    const refusal = renderReactNativeTooOld({
      current: "0.70.0",
      min: "0.82.0",
      isExpo: false,
      minExpoSdk: 54,
      addReactNativeCommand: "yarn add react-native@0.82.0",
    });
    expect(tail(refusal, 3)).toEqual([
      "Then upgrade the package and run setup again:",
      "  yarn add react-native@0.82.0",
      "  npx sherlo init",
    ]);
  });

  it("a JSON file that is not valid is told to be fixed, then setup is run again", () => {
    expect(tail(renderInvalidJson({ path: "a.json", reason: "line 1" }), 2)).toEqual([
      "Fix the file, then run setup again:",
      "  npx sherlo init",
    ]);
  });

  it("a file setup could not read for no known blocker is told to be fixed, then setup is run again", () => {
    const refusal = renderFileAccessFailed({
      access: "read",
      file: "a",
      cause: { reason: "EACCES" },
    });
    expect(tail(refusal, 2)).toEqual([
      "Fix the error, then run setup again. It picks up where it stopped:",
      "  npx sherlo init",
    ]);
  });

  it("an unreadable installed package is told to delete its folder, reinstall, then run setup again", () => {
    const refusal = renderInstalledPackageUnreadable({
      unreadable: "a",
      packageFolder: "node_modules/a",
      reason: "bad",
      installCommand: "npm install",
    });
    expect(tail(refusal, 3)).toEqual([
      "Delete the node_modules/a folder, then reinstall and run setup again:",
      "  npm install",
      "  npx sherlo init",
    ]);
  });

  it("a Sherlo version not published yet is told to run setup again later", () => {
    expect(tail(renderSherloNotPublished({ version: "1.0.0", failed }), 2)).toEqual([
      "Run setup again later:",
      "  npx sherlo init",
    ]);
  });

  it("a Sherlo version held back by Yarn is told to run setup again then", () => {
    expect(tail(renderSherloHeldBackByYarn({ version: "1.0.0", ageGateMinutes: null }), 2)).toEqual(
      ["Run setup again then:", "  npx sherlo init"],
    );
  });

  it("a failed Storybook installer is told to fix the error, then run setup again", () => {
    expect(tail(renderStorybookInstallerFailed(failed), 2)).toEqual([
      "Fix the error shown above, then run setup again:",
      "  npx sherlo init",
    ]);
  });

  it("a login that did not finish is told to run setup again", () => {
    expect(tail(renderLoginNotFinished({ sentence: "It ended." }), 2)).toEqual([
      "Run setup again:",
      "  npx sherlo init",
    ]);
  });
});
