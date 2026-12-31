import { DOCS_LINK } from '../../../../constants';
import { throwError } from '../../../../helpers';
import { logWarning, WEB_DEVICE_TARGETS, type WebTheme } from '../../../../seams';
import { InvalidatedConfig } from '../../../../types';
import { WEB_OS_VERSION } from '../getNormalizedConfig/normalizeWebDevices';
import { getError, validateLook, type DevicesSource } from './validateDevices';

/** One screen of a browser run, in the look it is drawn in. */
export type WebRunDevice = { id: string; osVersion: string; theme: WebTheme; locale: string };

/** Refuses what a browser cannot be, and hands back the devices, now known to be whole. */
function validateWebDevices(
  devices: InvalidatedConfig['devices'],
  where: DevicesSource
): WebRunDevice[] {
  if (!Array.isArray(devices)) throwError(getError(where, { type: 'invalidDevices' }));

  return (devices as (WebRunDevice & { fontScale?: string })[]).map((device) => {
    const { id, osVersion, theme, locale, fontScale, ...unsupportedProperties } = device;

    if (!(id in WEB_DEVICE_TARGETS)) throwError(getError(where, { type: 'unknownDeviceId', id }));

    if (osVersion !== WEB_OS_VERSION) {
      throwError(getError(where, { type: 'unsupportedOsVersion', id, osVersion }));
    }

    if (fontScale !== undefined) {
      throwError({
        message: `Device "${id}" in ${where} has a \`fontScale\`, which a browser does not take. Remove it.`,
        learnMoreLink: DOCS_LINK.configDevices,
      });
    }

    validateLook({ locale, theme }, where);

    if (!isRealLocale(locale)) {
      throwError({
        message: `Unknown device locale "${locale}" in ${where}. Use a real language and country (example: pl_PL)`,
        learnMoreLink: DOCS_LINK.configDevices,
      });
    }

    Object.keys(unsupportedProperties).forEach((property) => {
      logWarning({
        message: `Unsupported device property \`${property}\` in ${where} (supported in a browser: \`id\`, \`osVersion\`, \`locale\`, \`theme\`)`,
        learnMoreLink: DOCS_LINK.configDevices,
      });
    });

    return { id, osVersion, theme, locale };
  });
}

export default validateWebDevices;

/* ========================================================================== */

/** A browser given a language or a country that does not exist does not start. */
function isRealLocale(locale: string): boolean {
  const [language, country] = locale.split('_');
  const countries = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' });

  return (
    Intl.DateTimeFormat.supportedLocalesOf(language).length > 0 &&
    countries.of(country) !== undefined
  );
}
