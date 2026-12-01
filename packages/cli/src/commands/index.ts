/*
 * ADDING A COMMAND? Its NAME follows the convention recorded in the COMMANDS
 * block of ../constants: primary flows are verbs (`test`, `view`, `init`),
 * management operations on a Sherlo resource are noun-verb (`project create`).
 */
export { default as build } from './build';
export { default as bundle } from './bundle';
export { default as capture } from './capture';
export { default as coverage } from './coverage';
export { default as easBuildOnComplete } from './easBuildOnComplete';
export { default as feedback } from './feedback';
export { default as fingerprint } from './fingerprint';
export { default as init } from './init';
export { default as login } from './login';
export { default as logout } from './logout';
export { default as open } from './open';
export { default as projectCreate } from './projectCreate';
export { default as preview } from './preview';
export { default as projectList } from './projectList';
export { default as suggest } from './suggest';
export { default as teamCreate } from './teamCreate';
export { default as teamList } from './teamList';
export { default as test } from './test';
export { default as view } from './view';
