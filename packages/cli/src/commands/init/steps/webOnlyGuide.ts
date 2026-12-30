/**
 * THE ONE SETUP STEP OF A WEB APP THAT IS NO REACT NATIVE APP: the agent skill. The rest of setup
 * is React Native's own and refuses such a project. Only a project that takes the browser road
 * on a saved login comes here, so it has a project in sherlo.config.json.
 */
import { getCwd, savedLogins, takesBrowserRoad, workstation } from '../../../seams';
import {
  declaredDependencies,
  findGitRoot,
  getEndpointUrl,
  readProjectJson,
} from '../../../helpers';
import { DEFAULT_CONFIG_FILENAME, REACT_NATIVE_PACKAGE_NAME } from '../../../constants';
import { renderNothingToSetUp } from '../../../render';
import { printLines } from '../helpers';
import { resolveLogin } from '../../shared';
import { THIS_COMMAND } from '../constants';
import refuseFailedServiceCall from '../project/refuseFailedServiceCall';
import agentSkill from './agentSkill';

export async function isWebOnlyApp(): Promise<boolean> {
  const dependencies = declaredDependencies(readProjectJson(getCwd(), 'package.json'));
  if (REACT_NATIVE_PACKAGE_NAME in dependencies) return false;

  if (!(await takesBrowserRoad(getCwd()))) return false;

  // A CI credential alone takes the browser road too, but setup asks the service as a person.
  resolveLogin(THIS_COMMAND);
  return true;
}

async function webOnlyGuide(): Promise<void> {
  const { projectId } = readProjectJson(getCwd(), DEFAULT_CONFIG_FILENAME);
  const personalToken = savedLogins().read(getEndpointUrl())!.token;

  await workstation()
    .settleTeamFlags(projectId, undefined, personalToken)
    .catch((error: Error) =>
      refuseFailedServiceCall(error, 'reading-team-features', personalToken)
    );
  // Agent skills off leaves nothing to set up, which is said rather than ending on the intro.
  if (workstation().agentSkillsFlag() !== 'on') {
    printLines(renderNothingToSetUp());
    return;
  }
  await agentSkill(findGitRoot(getCwd()) ?? getCwd());
}

export default webOnlyGuide;
