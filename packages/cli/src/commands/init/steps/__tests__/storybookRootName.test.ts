import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it, vi } from "vitest";

const projectRoot = vi.hoisted(() => ({ path: "" }));
vi.mock("../../../../helpers/getCwd", () => ({ default: () => projectRoot.path }));

import { renderOpenStorybookSteps } from "../../../../render/initOpenStorybookSteps";
import storybookRootName, { readStorybookRootName } from "../storybookRootName";

/**
 * On a bare app with Expo modules, setup keeps the index Storybook's installer
 * writes and changes only its registration lines, to AppRegistry under the name the native code
 * opens, plus `export default StorybookUIRoot`. Native code opening "main", or none, keeps it.
 * The installer's index and the app's native files are the committed pose's, so no copy of
 * Storybook's file is kept here either.
 */

const POSE = path.join(
  __dirname,
  "../../../../../poses/init/first-setup-bare-expo-modules.pose.json",
);
const INDEX = ".rnstorybook/index.ts";
const MAIN_ACTIVITY = "android/app/src/main/java/com/acmeshop/MainActivity.kt";
const APP_DELEGATE = "ios/AcmeShop/AppDelegate.swift";

const pose = JSON.parse(fs.readFileSync(POSE, "utf8")) as {
  files: Record<string, unknown>;
  workstation: { storybook: { wrote: Record<string, unknown> } };
};
const installerIndex = pose.workstation.storybook.wrote[INDEX] as string;

function appWith(files: Record<string, string>): void {
  projectRoot.path = fs.mkdtempSync(path.join(os.tmpdir(), "storybook-root-name-"));
  for (const [name, content] of Object.entries({ [INDEX]: installerIndex, ...files })) {
    fs.mkdirSync(path.dirname(path.join(projectRoot.path, name)), { recursive: true });
    fs.writeFileSync(path.join(projectRoot.path, name), content);
  }
}

function indexAfterSetup(): string {
  storybookRootName();
  return fs.readFileSync(path.join(projectRoot.path, INDEX), "utf8");
}

afterEach(() => {
  fs.rmSync(projectRoot.path, { recursive: true, force: true });
});

describe("Storybook's index is registered under the name the app opens", () => {
  it("the installer's index is Expo's, as create-storybook writes it on an app with expo", () => {
    expect(installerIndex).toMatch(/^import \{ registerRootComponent \} from 'expo';$/m);
    expect(installerIndex).toMatch(/^registerRootComponent\(StorybookUIRoot\);$/m);
  });

  it("a bare app with Expo modules whose native code opens AcmeShop: only the registration lines change", () => {
    appWith({
      "app.json": JSON.stringify(pose.files["app.json"]),
      [MAIN_ACTIVITY]: pose.files[MAIN_ACTIVITY] as string,
      [APP_DELEGATE]: pose.files[APP_DELEGATE] as string,
    });

    expect(indexAfterSetup()).toBe(
      installerIndex
        .replace(
          "import { registerRootComponent } from 'expo';",
          "import { AppRegistry } from 'react-native';",
        )
        .replace(
          "registerRootComponent(StorybookUIRoot);",
          "AppRegistry.registerComponent('AcmeShop', () => StorybookUIRoot);\nexport default StorybookUIRoot;",
        ),
    );
  });

  it('native code that opens "main" keeps the installer\'s Expo index as it is', () => {
    appWith({ [MAIN_ACTIVITY]: 'override fun getMainComponentName(): String = "main"\n' });
    expect(indexAfterSetup()).toBe(installerIndex);
  });

  it("no native folders, which Expo makes at build opening main, keep the installer's Expo index as it is", () => {
    appWith({ "app.json": JSON.stringify({ expo: { name: "Acme Shop" } }) });
    expect(indexAfterSetup()).toBe(installerIndex);
  });
});

/**
 * On a bare app renamed in its native code (MainActivity opens AcmeShopApp, app.json
 * still says AcmeShop), setup changes only the name in the installer's registration line, to the
 * name the app opens; the app.json import, then unused, goes. The installer's plain-app index and
 * the app's files are the committed pose's (init/first-setup-bare-native-name).
 */
const NATIVE_NAME_POSE = JSON.parse(
  fs.readFileSync(
    path.join(__dirname, "../../../../../poses/init/first-setup-bare-native-name.pose.json"),
    "utf8",
  ),
) as {
  files: Record<string, unknown>;
  workstation: { storybook: { wrote: Record<string, unknown> } };
};
const plainAppIndex = NATIVE_NAME_POSE.workstation.storybook.wrote[INDEX] as string;
const RENAMED_MAIN_ACTIVITY = "android/app/src/main/java/com/acmeshop/MainActivity.kt";

function plainAppWith(files: Record<string, string>): void {
  projectRoot.path = fs.mkdtempSync(path.join(os.tmpdir(), "storybook-root-name-"));
  for (const [name, content] of Object.entries({ [INDEX]: plainAppIndex, ...files })) {
    fs.mkdirSync(path.dirname(path.join(projectRoot.path, name)), { recursive: true });
    fs.writeFileSync(path.join(projectRoot.path, name), content);
  }
}

describe("a bare app that opens a name other than app.json's gets Storybook registered under the name it opens", () => {
  it("the installer's plain-app index registers app.json's name", () => {
    expect(plainAppIndex).toMatch(/^import \{ name as appName \} from '\.\.\/app\.json';$/m);
    expect(plainAppIndex).toMatch(
      /^AppRegistry\.registerComponent\(appName, \(\) => StorybookUIRoot\);$/m,
    );
  });

  it("MainActivity opens AcmeShopApp, app.json says AcmeShop: only the registered name changes", () => {
    plainAppWith({
      "app.json": JSON.stringify(NATIVE_NAME_POSE.files["app.json"]),
      [RENAMED_MAIN_ACTIVITY]: NATIVE_NAME_POSE.files[RENAMED_MAIN_ACTIVITY] as string,
    });

    expect(indexAfterSetup()).toBe(
      plainAppIndex
        .replace("import { name as appName } from '../app.json';\n", "")
        .replace(
          "AppRegistry.registerComponent(appName, () => StorybookUIRoot);",
          "AppRegistry.registerComponent('AcmeShopApp', () => StorybookUIRoot);",
        ),
    );
  });

  it("native code opening app.json's name keeps the installer's plain-app index as it is", () => {
    plainAppWith({
      "app.json": JSON.stringify({ name: "AcmeShop", displayName: "Acme Shop" }),
      [RENAMED_MAIN_ACTIVITY]: 'override fun getMainComponentName(): String = "AcmeShop"\n',
    });
    expect(indexAfterSetup()).toBe(plainAppIndex);
  });

  it("the index names the component it exports, and no index names none", () => {
    appWith({ "index.js": "const Root = 1;\nexport default Root;\n" });

    expect(readStorybookRootName("index.js")).toBe("Root");
    expect(readStorybookRootName("missing.js")).toBeNull();
  });

  it("writes the registration line the next steps print", () => {
    appWith({
      "app.json": JSON.stringify(pose.files["app.json"]),
      [MAIN_ACTIVITY]: 'override fun getMainComponentName(): String = "Acme\'Shop"\n',
    });

    const written = indexAfterSetup()
      .split("\n")
      .find((line) => line.startsWith("AppRegistry.registerComponent("));
    const { notStartedStep } = renderOpenStorybookSteps({
      storybookFolder: ".rnstorybook",
      storybookIndexFile: INDEX,
      hasStartFile: true,
      storybookRootName: "StorybookUIRoot",
      rootRegistration: { registers: "named", name: "Acme'Shop", inAppJson: false },
      rootComponent: { file: "App.tsx", found: true },
      scenesAppEntry: null,
    });

    expect(written).toBe("AppRegistry.registerComponent('Acme\\'Shop', () => StorybookUIRoot);");
    expect(notStartedStep.content).toContain(`     ${written}`);
  });

  it("a Storybook folder with no index is left without one", () => {
    appWith({ ".rnstorybook/main.ts": "export default {};\n" });
    fs.rmSync(path.join(projectRoot.path, INDEX));

    storybookRootName();

    expect(fs.existsSync(path.join(projectRoot.path, INDEX))).toBe(false);
  });
});
