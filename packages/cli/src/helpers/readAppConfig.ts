import fs from 'fs';
import path from 'path';
import { SETUP_REQUEST_TIMEOUT_MS } from '../constants';
import runShellCommand from './runShellCommand';

/** The files of an app config written as code, which only Expo's own reader can run. */
const CODE_CONFIG_FILES = ['app.config.js', 'app.config.ts'];

/**
 * The Expo app config: the `expo` object of `app.json`, or, when the app
 * has an `app.config.js` or `app.config.ts` (code, not JSON), what `expo config` prints after
 * running it. Null when the app has neither or the config cannot be read.
 */
export default async function readAppConfig(
  projectRoot: string
): Promise<Record<string, any> | null> {
  const hasCodeConfig = CODE_CONFIG_FILES.some((file) =>
    fs.existsSync(path.join(projectRoot, file))
  );

  if (!hasCodeConfig) {
    try {
      const appJson = JSON.parse(
        await fs.promises.readFile(path.join(projectRoot, 'app.json'), 'utf8')
      );
      // A bare React Native app.json (a `name` and `displayName`, no `expo` object) is not Expo's.
      return appJson?.expo ?? null;
    } catch {
      // No static config, or one that is not JSON: the app has none to read.
      return null;
    }
  }

  try {
    const printed = await runShellCommand({
      command: 'npx expo config --json',
      projectRoot,
      timeoutMs: SETUP_REQUEST_TIMEOUT_MS,
    });
    return JSON.parse(printed);
  } catch {
    // Expo is not installed, or the config threw: the config cannot be read.
    return null;
  }
}
