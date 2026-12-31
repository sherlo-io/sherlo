import {
  DEFAULT_DEVICE_OS_FONT_SCALE,
  DEFAULT_DEVICE_OS_LOCALE,
  DEFAULT_DEVICE_OS_THEME,
} from '@sherlo/shared';
import { InvalidatedConfig } from '../../../../types';
import { logWarning } from '../../../../seams';
import uniqueDevices from './uniqueDevices';

function getConfigWithNormalizedDevices(config: InvalidatedConfig): InvalidatedConfig {
  let devices = removeDuplicatedDevices(config.devices);

  devices = getDevicesWithDefaults(devices);

  return {
    ...config,
    devices,
  };
}

export default getConfigWithNormalizedDevices;

/* ========================================================================== */

/**
 * Removes duplicated devices while keeping all entries, including incomplete ones.
 * Validation of devices will be performed at a later stage.
 */
function removeDuplicatedDevices(
  devices: InvalidatedConfig['devices']
): InvalidatedConfig['devices'] {
  if (!devices || !Array.isArray(devices)) {
    return devices;
  }

  return uniqueDevices(devices, (deviceKey) => {
    logWarning({ message: `Duplicated device found in config: \`${deviceKey}\`` });

    console.log();
  });
}

function getDevicesWithDefaults(
  devices: InvalidatedConfig['devices']
): InvalidatedConfig['devices'] {
  if (!Array.isArray(devices)) {
    return devices;
  }

  return devices?.map((device) => ({
    ...device,
    // Allow osVersion as string or number but must convert to string
    osVersion: device?.osVersion ? String(device.osVersion) : device?.osVersion,
    locale: device?.locale ?? DEFAULT_DEVICE_OS_LOCALE,
    theme: device?.theme ?? DEFAULT_DEVICE_OS_THEME,
    fontScale: device?.fontScale ?? DEFAULT_DEVICE_OS_FONT_SCALE,
  }));
}
