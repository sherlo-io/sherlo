/**
 * THE FILES STORYBOOK'S INSTALLER WRITES, for the tests of ../liveStorybookInstall: the test's
 * stand-in for the installer lays them in the app folder, as create-storybook 11.0.1 does with its
 * install skipped.
 */
import fs from "fs";
import path from "path";

export const INSTALLER_INDEX = `import { view } from './storybook.requires';
import AsyncStorage from '@react-native-async-storage/async-storage';

const StorybookUIRoot = view.getStorybookUI({
  storage: {
    getItem: AsyncStorage.getItem,
    setItem: AsyncStorage.setItem,
  },
  shouldPersistSelection: true,
});
`;

export const INSTALLER_MAIN = `module.exports = {
  stories: ['./stories/**/*.stories.?(ts|tsx|js|jsx)'],
  addons: [
    '@storybook/addon-ondevice-controls',
    '@storybook/addon-ondevice-actions',
  ],
};
`;

/** Write the app's package.json (and the optional app.json) before the installer runs. */
export function writeApp(
  root: string,
  packageJson: Record<string, unknown>,
  appJson?: Record<string, unknown>,
): void {
  fs.writeFileSync(path.join(root, "package.json"), `${JSON.stringify(packageJson, null, 2)}\n`);
  if (appJson) {
    fs.writeFileSync(path.join(root, "app.json"), `${JSON.stringify(appJson, null, 2)}\n`);
  }
}

/**
 * What the installer adds: the Storybook folder, cross-env and its scripts, packages at "latest"
 * (safe-area-context among them), the picker plugin.
 */
export function layInstallerFiles(root: string): void {
  const folder = path.join(root, ".rnstorybook");
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, "index.ts"), INSTALLER_INDEX);
  fs.writeFileSync(path.join(folder, "main.ts"), INSTALLER_MAIN);

  const packageJsonFile = path.join(root, "package.json");
  const packageJson = JSON.parse(fs.readFileSync(packageJsonFile, "utf8"));
  packageJson.scripts = {
    ...packageJson.scripts,
    "storybook:ios": "cross-env x",
    "storybook:android": "y",
  };
  packageJson.devDependencies = { ...packageJson.devDependencies, "cross-env": "^7" };
  packageJson.dependencies = {
    ...packageJson.dependencies,
    "@gorhom/bottom-sheet": "latest",
    "react-native-safe-area-context": "latest",
    "react-native-svg": "latest",
  };
  packageJson.imports = { "#.storybook/preview": "./.rnstorybook/preview.tsx" };
  const metroConfigFile = path.join(root, "metro.config.js");
  if (fs.existsSync(metroConfigFile)) {
    fs.writeFileSync(metroConfigFile, "module.exports = withStorybook(config);\n");
  }
  fs.writeFileSync(packageJsonFile, `${JSON.stringify(packageJson, null, 2)}\n`);

  const appJsonFile = path.join(root, "app.json");
  if (fs.existsSync(appJsonFile)) {
    const appJson = JSON.parse(fs.readFileSync(appJsonFile, "utf8"));
    const plugins: unknown[] = appJson.expo.plugins ?? [];
    appJson.expo.plugins = plugins.includes("@react-native-community/datetimepicker")
      ? plugins
      : [...plugins, "@react-native-community/datetimepicker"];
    fs.writeFileSync(appJsonFile, `${JSON.stringify(appJson, null, 2)}\n`);
  }
}
