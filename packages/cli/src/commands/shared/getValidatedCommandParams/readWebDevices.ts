import fs from 'fs';
import { logInfo } from '../../../seams';
import normalizeWebDevices from './getNormalizedConfig/normalizeWebDevices';
import parseConfigFile from './getNormalizedConfig/parseConfigFile';
import resolveConfigPath from './getNormalizedConfig/resolveConfigPath';
import validateWebDevices, { type WebRunDevice } from './validateCommandParams/validateWebDevices';

/** The browser screens and looks of the project's config, for a command that needs no credential. */
function readWebDevices(): WebRunDevice[] {
  const configPath = resolveConfigPath({});
  const listed = fs.existsSync(configPath) ? parseConfigFile(configPath).devices : undefined;
  const { webDevices, phoneIds } = normalizeWebDevices(listed);

  const devices = validateWebDevices(webDevices, 'config');
  sayPhonesAreLeftOut(phoneIds);

  return devices;
}

export default readWebDevices;

/** One line, only when phones are listed for a run in a browser. */
export function sayPhonesAreLeftOut(phoneIds: string[]): void {
  if (phoneIds.length === 0) return;

  logInfo({ message: `Not tested, as this run is in a browser: ${phoneIds.join(', ')}` });
}
