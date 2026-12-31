import { DEVICES_OPTION, EXCLUDE_OPTION, INCLUDE_OPTION } from '../../../../constants';
import { InvalidatedConfig, Options } from '../../../../types';
import getConfigWithNormalizedDevices from './getConfigWithNormalizedDevices';
import normalizeWebDevices from './normalizeWebDevices';
import parseConfigFile from './parseConfigFile';
import resolveConfigPath from './resolveConfigPath';

function getNormalizedConfig(
  options: Options<'any', 'withDefaults', 'normalized'>
): InvalidatedConfig {
  return getConfigWithNormalizedDevices(readConfigOfTheRun(options));
}

export default getNormalizedConfig;

/** The config of a run in a browser: its `devices` are the web ones, and the phones are named apart. */
export function getNormalizedWebConfig(options: Options<'any', 'withDefaults', 'normalized'>): {
  config: InvalidatedConfig;
  phoneIds: string[];
} {
  const config = readConfigOfTheRun(options);
  const { webDevices, phoneIds } = normalizeWebDevices(config.devices);

  return { config: { ...config, devices: webDevices }, phoneIds };
}

/* ========================================================================== */

function readConfigOfTheRun(
  options: Options<'any', 'withDefaults', 'normalized'>
): InvalidatedConfig {
  return withTheRunsScope(parseConfigFile(resolveConfigPath(options)), options);
}

/**
 * THE RUN'S SCOPE REPLACES THE CONFIG'S: `--include`, `--exclude` and `--devices` each stand in for
 * the config's own value, whole, for this run - before anything reads the devices, so the platform a
 * job skips, the devices a build is made for and the devices the run tests are the same list.
 */
function withTheRunsScope(
  config: InvalidatedConfig,
  options: Options<'any', 'withDefaults', 'normalized'>
): InvalidatedConfig {
  return {
    ...config,
    ...(options[INCLUDE_OPTION] !== undefined && { include: options[INCLUDE_OPTION] }),
    ...(options[EXCLUDE_OPTION] !== undefined && { exclude: options[EXCLUDE_OPTION] }),
    ...(options[DEVICES_OPTION] !== undefined && { devices: options[DEVICES_OPTION] }),
  };
}
