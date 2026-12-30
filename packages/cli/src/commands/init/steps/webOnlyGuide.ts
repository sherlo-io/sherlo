/**
 * SETUP OF A WEB APP THAT IS NO REACT NATIVE APP: the login, the team and project and the config, the
 * way every setup does them, then the GitHub workflow, the agent skill and the next steps. The rest
 * of setup is React Native's own.
 *
 * WHETHER WEB APPS ARE ON IS ASKED OF THE TEAM SETUP SETTLED: on a first setup there is no login and
 * no project to ask with before that.
 */
import fastGlob from 'fast-glob';
import {
  getCwd,
  setupReader,
  settleWebApps,
  WEB_APPS_OFF_MESSAGE,
  workstation,
} from '../../../seams';
import { findGitRoot, parseConfigProject, readProjectJson, throwError } from '../../../helpers';
import { DEFAULT_CONFIG_FILENAME } from '../../../constants';
import {
  renderFailedInitStepLine,
  renderFeedbackLine,
  renderSiteBuildCommand,
  renderWebNextSteps,
} from '../../../render';
import config from '../config';
import { printLines } from '../helpers';
import { refuseBlockedPath } from '../helpers/refuseFileAccess';
import refuseFailedServiceCall from '../project/refuseFailedServiceCall';
import agentSkill from './agentSkill';
import githubWorkflow, { findGithubWorkflowPlace, workflowPackageManager } from './githubWorkflow';
import logIn from './logIn';
import teamAndProject from './teamAndProject';

async function webOnlyGuide({
  sessionId,
  teamFlag,
  projectFlag,
}: {
  sessionId: string | null;
  teamFlag: string | undefined;
  projectFlag: string | undefined;
}): Promise<void> {
  const projectRoot = getCwd();
  const { place, buildSite, buildCommand } = await checkTheWebApp(projectFlag);

  const person = await logIn();
  const { projectId, listedFlags, personalToken } = await teamAndProject(person, {
    teamFlag,
    projectFlag,
  });
  await config({ sessionId, projectId, needsDevices: false });

  const refuseUnreadFlags = (error: Error) =>
    refuseFailedServiceCall(error, 'reading-team-features', personalToken);
  if (!(await settleWebApps(projectId, personalToken).catch(refuseUnreadFlags))) {
    throwError({ message: WEB_APPS_OFF_MESSAGE });
  }
  await workstation()
    .settleTeamFlags(projectId, listedFlags, personalToken)
    .catch(refuseUnreadFlags);

  await githubWorkflow(place, { buildSite });
  await agentSkill(place?.repositoryRoot ?? findGitRoot(projectRoot) ?? projectRoot);

  const { web } = readProjectJson(projectRoot, DEFAULT_CONFIG_FILENAME);

  // The files `@sherlo/web` takes as scenes.
  const sceneFiles = await fastGlob(['**/*.scenes.ts', '**/.sherlo/scenes/**/*.scenes.ts'], {
    cwd: projectRoot,
    ignore: ['**/node_modules/**', '**/dist/**'],
  });
  printLines(
    renderWebNextSteps({
      hasScenes: sceneFiles.length > 0,
      hasSite: !!web?.site,
      buildCommand,
    })
  );
  printLines(renderFeedbackLine({ reader: setupReader() }));
}

export default webOnlyGuide;

/* ========================================================================== */

/**
 * What can be refused off the folder alone, before any login and before anything is written: a
 * `--project` that is no project, a path in the workflow's way, a package manager that cannot be
 * told.
 */
async function checkTheWebApp(projectFlag: string | undefined) {
  const projectRoot = getCwd();
  try {
    if (projectFlag) parseConfigProject(projectFlag);

    const place = await findGithubWorkflowPlace();
    if (place) refuseBlockedPath(place.workflowFile);

    // `sherlo test` uploads the built site and never builds it, so the project's own build script
    // runs first. Asked of the script alone: a first setup has not named `web.site` yet.
    const buildSite = !!readProjectJson(projectRoot, 'package.json').scripts?.build;
    const buildCommand = buildSite
      ? renderSiteBuildCommand(await workflowPackageManager(place?.workspaceRoot ?? projectRoot))
      : null;
    return { place, buildSite, buildCommand };
  } catch (error) {
    printLines(renderFailedInitStepLine('checking-the-app'));
    throw error;
  }
}
