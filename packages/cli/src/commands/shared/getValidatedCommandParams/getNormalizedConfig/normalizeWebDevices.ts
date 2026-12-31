import { DEFAULT_WEB_LOOK } from '../../../../seams';
import { InvalidatedConfig } from '../../../../types';
import uniqueDevices from './uniqueDevices';

type ListedDevice = NonNullable<InvalidatedConfig['devices']>[number];

/** The one version a web device has. */
export const WEB_OS_VERSION = '1';

const WEB_ID_PREFIX = 'web.';

/** What a run with no web device listed is drawn on. */
const DEFAULT_WEB_DEVICES = [{ id: 'web.mobile' }, { id: 'web.desktop' }] as ListedDevice[];

/**
 * THE DEVICES OF A BROWSER RUN: the web ones listed, their defaults filled and then each kept once,
 * or both screens in the default look when none is listed. The others, phones, are only named, for
 * the run to say it leaves them out. What is no list is passed on for the validation to refuse.
 */
function normalizeWebDevices(devices: InvalidatedConfig['devices'] = []): {
  webDevices: InvalidatedConfig['devices'];
  phoneIds: string[];
} {
  if (!Array.isArray(devices)) return { webDevices: devices, phoneIds: [] };

  const listed = devices.filter(isWebDevice);

  return {
    webDevices: uniqueDevices(
      (listed.length > 0 ? listed : DEFAULT_WEB_DEVICES).map((device) => ({
        ...DEFAULT_WEB_LOOK,
        ...device,
        osVersion: String(device?.osVersion ?? WEB_OS_VERSION),
      }))
    ),
    phoneIds: devices
      .filter((device) => !isWebDevice(device))
      .map((device) => String(device?.id ?? 'a device with no id')),
  };
}

export default normalizeWebDevices;

/* ========================================================================== */

function isWebDevice(device: ListedDevice): boolean {
  return String(device?.id).startsWith(WEB_ID_PREFIX);
}
