export { default as refuseRejectedLogin } from './refuseRejectedLogin';
export { default as resolveLogin } from './resolveLogin';
export { default as resolveTeamId } from './resolveTeamId';

// The rest is the one way in for the tests.
export { default as getCommandParams } from './getValidatedCommandParams/getCommandParams';
export {
  default as getNormalizedConfig,
  resolveConfigPath,
} from './getValidatedCommandParams/getNormalizedConfig';
export { default as parseConfigFile } from './getValidatedCommandParams/getNormalizedConfig/parseConfigFile';
export {
  default as getNormalizedOptions,
  parseCommaSeparatedStringToArray,
} from './getValidatedCommandParams/getNormalizedOptions';
export { default as resolvePushCredential } from './getValidatedCommandParams/validateCommandParams/resolvePushCredential';
export { default as validateConfigProperties } from './getValidatedCommandParams/validateCommandParams/validateConfigProperties';
export {
  default as validateDevices,
  type DevicesSource,
} from './getValidatedCommandParams/validateCommandParams/validateDevices';
