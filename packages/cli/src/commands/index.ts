/*
 * ADDING A COMMAND? Its NAME follows the convention recorded in the COMMANDS
 * block of ../constants: primary flows are verbs (`test`, `view`, `init`),
 * management operations on a Sherlo resource are noun-verb (`project create`).
 */
export { default as build } from './build';
export { default as capture, captureCommandOptions } from './capture';
export { default as coverage } from './coverage';
export { default as easBuildOnComplete } from './easBuildOnComplete';
export { FEEDBACK_COMMAND } from './feedback/constants';
export type { FeedbackOptions } from './feedback/feedback';
export { default as feedback } from './feedback';
export { default as fingerprint } from './fingerprint';
export { default as init } from './init';
export { default as login } from './login';
export { LOGOUT_COMMAND } from './logout/constants';
export { default as logout } from './logout';
export { default as open } from './open';
export { default as preview } from './preview';
export { default as projectCreate } from './projectCreate';
export { default as projectList } from './projectList';
export { hidePrivateOptions, recordLastCommand } from './shared/lastCommandRecord';
export {
  refuseBinaryPathFlags,
  refuseLoginOnlyTokenFlag,
  refuseTokenFlag,
  refuseUnknownPlatformFlag,
} from './shared/refusedFlags';
export {
  decideScenesBeforeCommands,
  openSceneOptions,
  SCENE_OPTION_DEFINITION,
} from './shared/sceneOptions';
export { default as review } from './review';
export { default as answer } from './answer';
export { default as suggest } from './suggest';
export { default as teamCreate } from './teamCreate';
export { default as teamList } from './teamList';
export { default as test } from './test';
export { default as view } from './view';
