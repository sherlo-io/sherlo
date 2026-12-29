import { Platform } from '@sherlo/api-types';
import { DEVICES } from '@sherlo/shared';
import { Config } from '../types';

function getPlatformsToTest(configDevices: Config['devices']): Platform[] {
  const platforms = new Set<'android' | 'ios'>();

  configDevices.forEach((deviceConfig) => {
    const device = DEVICES[deviceConfig.id];

    // A web id in a config is no platform; the config's validation refuses it.
    if (device?.os === 'android' || device?.os === 'ios') platforms.add(device.os);
  });

  return Array.from(platforms);
}

export default getPlatformsToTest;
