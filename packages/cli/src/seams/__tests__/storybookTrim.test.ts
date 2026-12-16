import { describe, expect, it } from "vitest";
import {
  withDependencies,
  withEsbuildBuildAnswer,
  withLiteMode,
  withLiteUi,
  withoutActionsAddon,
  withoutAsyncStorage,
  withoutDatetimepickerPlugin,
  withoutInstallerExtras,
} from "../storybookTrim";

const INDEX = `import { view } from './storybook.requires';
import AsyncStorage from '@react-native-async-storage/async-storage';

const StorybookUIRoot = view.getStorybookUI({
  storage: {
    getItem: AsyncStorage.getItem,
    setItem: AsyncStorage.setItem,
  },
  shouldPersistSelection: true,
});
`;

describe("what setup trims from the files the installer wrote", () => {
  it("removes the actions addon from the main config, on its own line or in a list", () => {
    const own =
      "const main = {\n  addons: [\n    '@storybook/addon-ondevice-actions',\n    '@storybook/addon-ondevice-controls',\n  ],\n};\n";
    expect(withoutActionsAddon(own)).toBe(
      "const main = {\n  addons: [\n    '@storybook/addon-ondevice-controls',\n  ],\n};\n",
    );
    expect(withoutActionsAddon("addons: ['a', '@storybook/addon-ondevice-actions']")).toBe(
      "addons: ['a']",
    );
  });

  it("removes cross-env and the two storybook scripts, and nothing else", () => {
    const trimmed = withoutInstallerExtras(
      {
        scripts: { start: "expo start", "storybook:ios": "x", "storybook:android": "y" },
        dependencies: { "cross-env": "1", expo: "57" },
        devDependencies: { "cross-env": "1" },
      },
      {},
    );

    expect(trimmed).toEqual({ scripts: { start: "expo start" }, dependencies: { expo: "57" } });
    expect(withoutInstallerExtras({ name: "a" }, {})).toEqual({ name: "a" });
    expect(withoutInstallerExtras({ scripts: {} }, {})).toEqual({ scripts: {} });
  });

  it("keeps what the app had before the installer, in the list it had it", () => {
    const installed = {
      scripts: { "storybook:ios": "x", "storybook:android": "y" },
      dependencies: { "cross-env": "1" },
      devDependencies: { "cross-env": "1" },
    };

    expect(
      withoutInstallerExtras(installed, {
        scripts: { "storybook:android": "own" },
        devDependencies: { "cross-env": "1" },
      }),
    ).toEqual({
      scripts: { "storybook:android": "own" },
      devDependencies: { "cross-env": "1" },
    });
  });

  it("removes the async-storage the installer added, and keeps the version the app had", () => {
    const installed = {
      dependencies: { "@react-native-async-storage/async-storage": "2.2.0", expo: "57" },
    };

    expect(withoutInstallerExtras(installed, {})).toEqual({ dependencies: { expo: "57" } });
    expect(
      withoutInstallerExtras(installed, {
        dependencies: { "@react-native-async-storage/async-storage": "1.0.0" },
      }),
    ).toEqual({
      dependencies: { "@react-native-async-storage/async-storage": "1.0.0", expo: "57" },
    });
  });

  it("the trim drops the installer's safe-area-context so setup's own version stands", () => {
    const installed = {
      dependencies: { expo: "~55.0.32", "react-native-safe-area-context": "latest" },
    };

    expect(withoutInstallerExtras(installed, { dependencies: { expo: "~55.0.32" } })).toEqual({
      dependencies: { expo: "~55.0.32" },
    });
    expect(
      withoutInstallerExtras(installed, {
        dependencies: { "react-native-safe-area-context": "~5.6.0" },
      }).dependencies,
    ).toEqual({ expo: "~55.0.32", "react-native-safe-area-context": "~5.6.0" });
  });

  it("the trim removes every package create-storybook 11.0.1 adds that setup does not keep", () => {
    const installed = {
      scripts: { start: "expo start" },
      dependencies: {
        "@gorhom/bottom-sheet": "latest",
        "@react-native-community/datetimepicker": "latest",
        "@react-native-community/slider": "latest",
        "@storybook/react-native": "11.0.1",
        expo: "~55.0.32",
        "react-dom": "latest",
        "react-native-gesture-handler": "latest",
        "react-native-reanimated": "latest",
        "react-native-svg": "latest",
        "react-native-worklets": "latest",
      },
      private: true,
      imports: { "#.storybook/preview": "./.rnstorybook/preview.tsx" },
    };

    expect(withoutInstallerExtras(installed, { dependencies: { expo: "~55.0.32" } })).toEqual({
      scripts: { start: "expo start" },
      dependencies: { "@storybook/react-native": "11.0.1", expo: "~55.0.32" },
      private: true,
    });
    expect(
      withoutInstallerExtras(installed, {
        dependencies: { "react-dom": "19.2.0", "react-native-reanimated": "4.2.1" },
        imports: { "#.storybook/preview": "./own.tsx", "#other": "./other.ts" },
      }),
    ).toMatchObject({
      dependencies: { "react-dom": "19.2.0", "react-native-reanimated": "4.2.1" },
      imports: installed.imports,
    });
    expect(
      withoutInstallerExtras(
        { imports: { "#.storybook/preview": "x", "#own": "y" } },
        { imports: { "#own": "y" } },
      ),
    ).toEqual({ imports: { "#own": "y" } });
  });

  it("the trimmed bundler config wraps with the lite mode on", () => {
    expect(withLiteMode("module.exports = withStorybook(config);\n")).toBe(
      "module.exports = withStorybook(config, { liteMode: true });\n",
    );
    expect(
      withLiteMode("module.exports = withStorybook(mergeConfig(getDefaultConfig(a), config));"),
    ).toBe(
      "module.exports = withStorybook(mergeConfig(getDefaultConfig(a), config), { liteMode: true });",
    );
    expect(withLiteMode("withStorybook(config, { enabled: true })")).toBe(
      "withStorybook(config, { liteMode: true, enabled: true })",
    );
    expect(withLiteMode("withStorybook(config, { liteMode: false })")).toBe(
      "withStorybook(config, { liteMode: true })",
    );
    const required = "const { withStorybook } = require('@storybook/react-native/withStorybook');";
    expect(withLiteMode(required)).toBe(required);
    expect(withLiteMode("withStorybook(config")).toBe("withStorybook(config");
  });

  it("removes the datetimepicker plugin in either form, and the plugins list when it empties", () => {
    expect(
      withoutDatetimepickerPlugin(
        { expo: { plugins: [["@react-native-community/datetimepicker", {}], "expo-router"] } },
        {},
      ),
    ).toEqual({ expo: { plugins: ["expo-router"] } });
    expect(
      withoutDatetimepickerPlugin(
        { expo: { plugins: ["@react-native-community/datetimepicker"] } },
        {},
      ),
    ).toEqual({ expo: {} });
    const untouched = { expo: { plugins: ["expo-router"] } };
    expect(withoutDatetimepickerPlugin(untouched, {})).toBe(untouched);
    const noPlugins: { expo?: { plugins?: unknown[] } } = { expo: {} };
    expect(withoutDatetimepickerPlugin(noPlugins, {})).toBe(noPlugins);
    expect(withoutDatetimepickerPlugin({}, {})).toEqual({});
  });

  it("keeps the datetimepicker plugin an app had before the installer", () => {
    const installed = { expo: { plugins: [["@react-native-community/datetimepicker", {}]] } };

    expect(withoutDatetimepickerPlugin(installed, installed)).toBe(installed);
  });

  it("declares packages in dependencies, sorted, with every other key in its place", () => {
    const result = withDependencies(
      {
        name: "app",
        dependencies: { zod: "1" },
        devDependencies: { storybook: "10", jest: "29" },
        version: "1.0.0",
      },
      { storybook: "11.0.1", a: "2" },
    );

    expect(Object.keys(result)).toEqual(["name", "dependencies", "devDependencies", "version"]);
    expect(result.dependencies).toEqual({ a: "2", storybook: "11.0.1", zod: "1" });
    expect(Object.keys(result.dependencies!)).toEqual(["a", "storybook", "zod"]);
    expect(result.devDependencies).toEqual({ jest: "29" });
    expect(withDependencies({}, { a: "1" })).toEqual({ dependencies: { a: "1" } });
  });

  it("adds the lite UI import after the storage import and the option after the last option", () => {
    const result = withLiteUi(INDEX);

    expect(result).toContain(
      "from '@react-native-async-storage/async-storage';\nimport { LiteUI } from '@storybook/react-native-ui-lite';",
    );
    expect(result).toContain("  shouldPersistSelection: true,\n  CustomUIComponent: LiteUI,\n});");
    expect(withLiteUi(result)).toBe(result);
  });

  it("adds the lite UI to an index with no imports and no trailing comma", () => {
    const result = withLiteUi("const root = getStorybookUI({\n  a: 1\n});\n");

    expect(result).toBe(
      "import { LiteUI } from '@storybook/react-native-ui-lite';\nconst root = getStorybookUI({\n  a: 1,\n  CustomUIComponent: LiteUI,\n});\n",
    );
  });

  it("adds only the lite UI import to an index that has no options to add the component to", () => {
    expect(withLiteUi("export default 1;\n")).toBe(
      "import { LiteUI } from '@storybook/react-native-ui-lite';\nexport default 1;\n",
    );
  });

  it("removes the storage import and block and turns the remembered selection off", () => {
    const result = withoutAsyncStorage(INDEX);

    expect(result).not.toContain("AsyncStorage");
    expect(result).not.toContain("storage:");
    expect(result).toContain("shouldPersistSelection: false,");
    expect(result).not.toContain("shouldPersistSelection: true");
  });

  it("turns the remembered selection off when the index names none", () => {
    const result = withoutAsyncStorage(
      "const root = getStorybookUI({\n  storage: {\n    getItem: AsyncStorage.getItem,\n  },\n  other: 1,\n});\n",
    );

    expect(result).toBe(
      "const root = getStorybookUI({\n  shouldPersistSelection: false,\n  other: 1,\n});\n",
    );
  });

  it("writes the esbuild answer into pnpm settings: new, empty, under allowBuilds, or after other settings", () => {
    const answer = "  esbuild: false\n";
    expect(withEsbuildBuildAnswer(null)).toMatch(new RegExp(`^allowBuilds:\\n[\\s\\S]*${answer}$`));
    expect(withEsbuildBuildAnswer("  \n")).toMatch(/^allowBuilds:\n/);
    expect(withEsbuildBuildAnswer("allowBuilds:\n  sharp: true\n")).toMatch(
      /^allowBuilds:\n[\s\S]*esbuild: false\n {2}sharp: true\n$/,
    );
    expect(withEsbuildBuildAnswer("packages:\n  - app")).toMatch(
      /^packages:\n {2}- app\n\nallowBuilds:\n[\s\S]*esbuild: false\n$/,
    );
  });

  it("leaves pnpm settings that already answer for esbuild as they are", () => {
    expect(withEsbuildBuildAnswer("allowBuilds:\n  esbuild: true\n")).toBeNull();
  });

  it("still writes the esbuild answer when esbuild is named only outside allowBuilds", () => {
    expect(
      withEsbuildBuildAnswer("catalog:\n  esbuild: ^0.25.0\nallowBuilds:\n  sharp: true\n"),
    ).toMatch(
      /^catalog:\n {2}esbuild: \^0\.25\.0\nallowBuilds:\n[\s\S]*esbuild: false\n {2}sharp: true\n$/,
    );
  });
});
