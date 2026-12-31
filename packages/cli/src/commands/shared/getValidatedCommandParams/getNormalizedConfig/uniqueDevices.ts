import { Config, InvalidatedConfig } from '../../../../types';

type ConfigDevice = NonNullable<InvalidatedConfig['devices']>[number];

/**
 * The devices with each listed once, incomplete and missing entries kept for the validation that
 * comes later. `onDuplicate` hears the key of each one left out.
 */
function uniqueDevices<D extends ConfigDevice>(
  devices: D[],
  onDuplicate?: (deviceKey: string) => void
): D[] {
  const seen = new Set<string>();

  return devices.filter((device) => {
    if (!device) return true;

    const deviceKey = getDeviceKey(device);

    if (seen.has(deviceKey)) {
      onDuplicate?.(deviceKey);
      return false;
    }

    seen.add(deviceKey);

    return true;
  });
}

export default uniqueDevices;

/* ========================================================================== */

function getDeviceKey(device: Partial<Config['devices'][number]>) {
  const { id, osVersion, theme, locale, fontScale } = device;

  const parts = [
    id && `id: ${id}`,
    osVersion && `osVersion: ${osVersion}`,
    theme && `theme: ${theme}`,
    locale && `locale: ${locale}`,
    fontScale && `fontScale: ${fontScale}`,
  ].filter(Boolean);

  return parts.join(', ');
}
