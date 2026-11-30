/**
 * STORYBOOK'S INDEX REGISTERED UNDER THE NAME THE APP OPENS (init-for-agents Q58 A, "ok, agreed").
 *
 * Storybook's installer (create-storybook 10.6.8, its detectReactNativeEntrypointTemplateVariant)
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
 * or none yet (Expo makes it at build, opening "main"), keeps the Expo index as it is, and so does an
 * index without the Expo registration (the installer's plain-app file). No copy of Storybook's file
 * is kept here: when Storybook writes the right file itself, this step goes.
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

/**
 * The index registering Storybook's root under the name the native code opens, or the index as it
 * is when it needs no change.
 */
export function registeredUnderAppName(index: string, registration: RootRegistration): string {
  if (registration.registers === 'main') return index;
  if (!EXPO_IMPORT.test(index) || !EXPO_REGISTRATION.test(index)) return index;

  const name = registration.name.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  return index
    .replace(EXPO_IMPORT, "import { AppRegistry } from 'react-native';")
    .replace(
      EXPO_REGISTRATION,
      `AppRegistry.registerComponent('${name}', () => StorybookUIRoot);\nexport default StorybookUIRoot;`
    );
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
