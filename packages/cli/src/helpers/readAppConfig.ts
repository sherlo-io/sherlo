import fs from "fs";
import path from "path";
import { readProjectJson } from "./projectJson";

/** The files of an app config written as code, which only Expo's own reader can run. */
const CODE_CONFIG_FILES = ["app.config.js", "app.config.ts"];

/**
 * The Expo app config: the `expo` object of `app.json`, or, when the app
 * has an `app.config.js` or `app.config.ts` (code, not JSON), what `expo config` prints after
 * running it (`readExpoConfig` runs it). Null when the app has neither or the config cannot be read.
 */
export default async function readAppConfig(
  projectRoot: string,
  readExpoConfig: (projectRoot: string) => Promise<string>,
): Promise<Record<string, any> | null> {
  const hasCodeConfig = CODE_CONFIG_FILES.some((file) =>
    fs.existsSync(path.join(projectRoot, file)),
  );

  if (!hasCodeConfig) {
    // A bare React Native app.json (a `name` and `displayName`, no `expo` object) is not Expo's.
    return readProjectJson(projectRoot, "app.json")?.expo ?? null;
  }

  try {
    return JSON.parse(await readExpoConfig(projectRoot));
  } catch {
    // Expo is not installed, or the config threw: the config cannot be read.
    return null;
  }
}

/** Whether a `plugins` entry (`'name'` or `['name', options]`) is the plugin called `name`. */
export function isPlugin(plugin: unknown, name: string): boolean {
  return (Array.isArray(plugin) ? plugin[0] : plugin) === name;
}

/** The options an app config gives the plugin called `name`; undefined when it gives none. */
export function pluginOptions(plugins: unknown, name: string): any {
  const entry = Array.isArray(plugins)
    ? plugins.find((plugin) => isPlugin(plugin, name))
    : undefined;
  return Array.isArray(entry) ? entry[1] : undefined;
}
