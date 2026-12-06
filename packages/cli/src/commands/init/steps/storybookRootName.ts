/**
 * STORYBOOK'S INDEX REGISTERED UNDER THE NAME THE APP OPENS (init-for-agents Q58 A, "ok, agreed").
 *
 * Storybook's installer (create-storybook 11.0.1, its detectReactNativeEntrypointTemplateVariant)
 * writes its Expo index whenever the app has `expo` or `expo-router` installed, and has no flag to
 * write the plain-app one. On a bare app with Expo modules that index registers "main", while the
 * app's native code opens its own name, so Storybook never opens (spike expo-modules-installer).
 * Setup keeps the installer's file and changes only its registration lines:
 *
 *     - import { registerRootComponent } from 'expo';
 *     + import { AppRegistry } from 'react-native';
 *     - registerRootComponent(StorybookUIRoot);
 *     + AppRegistry.registerComponent('AcmeShop', () => StorybookUIRoot);
 *     + export default StorybookUIRoot;
 *
 * The name is the one ./rootRegistration reads from the native code. Native code that opens "main",
 * or none yet (Expo makes it at build, opening "main"), keeps the Expo index as it is.
 *
 * THE PLAIN-APP INDEX REGISTERS APP.JSON'S NAME (Q68 A, "68 A"): the installer's bare index imports
 * `name as appName` from app.json. On a bare app renamed in its native code (MainActivity opens
 * AcmeShopApp, app.json still says AcmeShop) that crashes at launch with "AcmeShopApp has not been
 * registered", so setup changes only the name in the registration line, written out as above, and
 * drops the app.json import, which nothing then uses:
 *
 *     - import { name as appName } from '../app.json';
 *     - AppRegistry.registerComponent(appName, () => StorybookUIRoot);
 *     + AppRegistry.registerComponent('AcmeShopApp', () => StorybookUIRoot);
 *
 * Native code opening app.json's name keeps the plain-app index as it is. No copy of Storybook's
 * file is kept here: when Storybook writes the right file itself, this step goes.
 */
import fs from 'fs';
import path from 'path';
import { getCwd } from '../../../helpers';
import type { RootRegistration } from '../../../render/initSteps';
import rootRegistration from './rootRegistration';
import storybookFolder, { storybookFile } from './storybookFolder';

/** The Expo index's import of `registerRootComponent`, a line of its own. */
const EXPO_IMPORT = /^import\s*\{\s*registerRootComponent\s*\}\s*from\s*['"]expo['"];?[ \t]*$/m;
/** The Expo index's registration of Storybook's root, a line of its own. */
const EXPO_REGISTRATION = /^registerRootComponent\(\s*StorybookUIRoot\s*\);?[ \t]*$/m;
/** The plain-app index's import of app.json's name, a line of its own with its line break. */
const APP_JSON_NAME_IMPORT =
  /^import\s*\{\s*name\s+as\s+appName\s*\}\s*from\s*['"](?:\.\.\/)+app\.json['"];?[ \t]*\n/m;
/** The plain-app index's registration of Storybook's root under app.json's name. */
const APP_JSON_NAME_REGISTRATION =
  /^AppRegistry\.registerComponent\(\s*appName\s*,\s*\(\)\s*=>\s*StorybookUIRoot\s*\);?[ \t]*$/m;

/**
 * The index registering Storybook's root under the name the native code opens, or the index as it
 * is when it needs no change.
 */
export function registeredUnderAppName(index: string, registration: RootRegistration): string {
  if (registration.registers === 'main') return index;

  const name = registration.name.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const namedRegistration = `AppRegistry.registerComponent('${name}', () => StorybookUIRoot);`;
  if (EXPO_IMPORT.test(index) && EXPO_REGISTRATION.test(index)) {
    return index
      .replace(EXPO_IMPORT, "import { AppRegistry } from 'react-native';")
      .replace(EXPO_REGISTRATION, `${namedRegistration}\nexport default StorybookUIRoot;`);
  }
  if (
    !registration.inAppJson &&
    APP_JSON_NAME_IMPORT.test(index) &&
    APP_JSON_NAME_REGISTRATION.test(index)
  ) {
    // appName is used only by the registration line, so its import goes with it.
    const usesOfAppName = index.match(/\bappName\b/g) ?? [];
    if (usesOfAppName.length !== 2) return index;
    return index
      .replace(APP_JSON_NAME_IMPORT, '')
      .replace(APP_JSON_NAME_REGISTRATION, namedRegistration);
  }
  return index;
}

/**
 * The name Storybook's index exports on its own `export default <name>;` line, so the next steps
 * register the component the file has (Q93 "agreed"), or null when there is no such line or no file.
 * BUILD B176: read off one line with a pattern, enough for the forms the poses draw.
 */
export function readStorybookRootName(indexFile: string): string | null {
  const indexPath = path.join(getCwd(), indexFile);
  if (!fs.existsSync(indexPath)) return null;
  const exported = /^export default ([A-Za-z_$][\w$]*);?[ \t]*$/m.exec(
    fs.readFileSync(indexPath, 'utf8')
  );
  return exported ? exported[1] : null;
}

/** Rewrites the registration lines of the Storybook index the installer just wrote, when needed. */
function storybookRootName(): void {
  const folder = storybookFolder();
  if (!folder) return;

  const indexPath = path.join(getCwd(), storybookFile(folder, 'index'));
  if (!fs.existsSync(indexPath)) return;

  const index = fs.readFileSync(indexPath, 'utf8');
  const registered = registeredUnderAppName(index, rootRegistration());
  if (registered !== index) fs.writeFileSync(indexPath, registered);
}

export default storybookRootName;
