import { DEVICES_OPTION, DEVICES_OPTION_LABEL } from '../../../constants';
import { Command, CommandParams, Options, PushCredential } from '../../../types';
import getCommandParams from './getCommandParams';
import getNormalizedConfig, { getNormalizedWebConfig } from './getNormalizedConfig';
import getNormalizedOptions from './getNormalizedOptions';
import getOptionsWithDefaults from './getOptionsWithDefaults';
import validateCommandParams from './validateCommandParams';
import validateConfigProperties from './validateCommandParams/validateConfigProperties';
import validateWebDevices from './validateCommandParams/validateWebDevices';
import resolvePushCredential from './validateCommandParams/resolvePushCredential';
import validateRequiredOptions from './validateRequiredOptions';

async function getValidatedCommandParams<C extends Command>({
  command,
  passedOptions,
  resolvedCredential,
  isWeb = false,
}: {
  command: C;
  passedOptions: Options<C>;
  /** A credential this run already resolved: reused, so a run never trades GitHub's ID token twice. */
  resolvedCredential?: PushCredential;
  /** A run in a browser: its devices are the config's web ones, and `phoneIds` names the others. */
  isWeb?: boolean;
}): Promise<CommandParams<C>> {
  validateRequiredOptions({ command, passedOptions });

  const options = getNormalizedOptions(getOptionsWithDefaults(passedOptions));

  const { config, phoneIds } = isWeb
    ? getNormalizedWebConfig(options)
    : { config: getNormalizedConfig(options), phoneIds: [] };

  // Before the devices: the credential and the project it pushes into.
  const credential = resolvedCredential ?? (await resolvePushCredential(command, config, options));

  const commandParams = { ...getCommandParams(options, config), credential };

  const devicesSource = options[DEVICES_OPTION] !== undefined ? DEVICES_OPTION_LABEL : 'config';

  if (isWeb) {
    validateConfigProperties(config, true);
    const devices = validateWebDevices(config.devices, devicesSource);
    return { ...commandParams, devices, phoneIds } as unknown as CommandParams<C>;
  }

  validateCommandParams(commandParams, config, devicesSource);

  return commandParams;
}

export default getValidatedCommandParams;
