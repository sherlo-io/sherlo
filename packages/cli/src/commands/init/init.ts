/**
 * `sherlo init` - set Sherlo up in a React Native app with no question asked.
 *
 * The person's one act is clicking Authorize in the browser, so an AI agent can run the whole setup.
 * Each step prints one line, and a step the project already has says so, so a rerun picks up where
 * a failed run stopped. The run ends with the next steps, and the feedback line.
 */
import fs from 'fs';
import path from 'path';
import { getCwd, printSherloIntro, throwError } from '../../helpers';
import { renderInstalledPackageUnreadable } from '../../render/initAppRefusals';
import { renderFeedbackLine } from '../../render/initFeedback';
import { renderNextSteps } from '../../render/initNextSteps';
import { renderSetupIntro } from '../../render/initSteps';
import { Options } from '../../types';
import config from './config';
import { THIS_COMMAND } from './constants';
import { packageManagerCommand, printLines, trackProgress } from './helpers';
import metroConfig from './metroConfig';
import { workstation } from '../../seams/workstation';
import agentSkill from './steps/agentSkill';
import checkProject from './steps/checkProject';
import folderForStories from './steps/folderForStories';
import refuseFailedServiceCall from './project/refuseFailedServiceCall';
import githubWorkflow, { findGitRoot } from './steps/githubWorkflow';
import logIn from './steps/logIn';
import rootComponentFile from './steps/rootComponentFile';
import rootRegistration from './steps/rootRegistration';
import sherloSdk from './steps/sherloSdk';
import startFileForScenes from './steps/startFileForScenes';
import storybook from './steps/storybook';
import hasStoriesOfItsOwn from './steps/hasStoriesOfItsOwn';
import storybookFolder, { storybookFile } from './steps/storybookFolder';
import { readStorybookRootName } from './steps/storybookRootName';
import storybookSetup from './steps/storybookSetup';
import teamAndProject from './steps/teamAndProject';
import { EXPO_ROUTER_PACKAGE_NAME, PROJECT_OPTION, TEAM_OPTION } from '../../constants';
import getDeclaredPackageVersion from './requirements/getDeclaredPackageVersion';
import { InstalledPackageUnreadableError } from './requirements/getPackageVersion';
import { setupReader } from '../feedback/runningAgent';

async function init(options: Options<THIS_COMMAND>) {
  const { sessionId } = await trackProgress({ event: '0_init', sessionId: null, hasStarted: true });

  printSherloIntro();
  printLines(renderSetupIntro());

  try {
    const project = await checkProject();
    await trackProgress({ event: '1_requirements', sessionId });

    const person = await logIn();
    // BUILD DEBT (init-for-agents): `--team` joins init's options type in ../../types.
    const teamFlag = (options as { [TEAM_OPTION]?: string })[TEAM_OPTION];
    const { projectId, listedFlags, personalToken } = await teamAndProject(person, {
      teamFlag,
      projectFlag: options[PROJECT_OPTION],
    });
    // Written as soon as the project exists, so a run that fails at any later step leaves the
    // project in the config, and a rerun uses it rather than making a second one.
    await config({ sessionId, project: projectId });
    // The team's flags decide two steps below: scenes' start file and the agent skill. A rerun
    // looked its project up by name and listed no team, so the service is asked for them here,
    // with the login that found the project. A failed call stops setup: read as off, it would set
    // a team with scenes on up without them, and say nothing.
    await workstation()
      .settleTeamFlags(projectId, listedFlags, personalToken)
      .catch((error: Error) =>
        refuseFailedServiceCall(error, 'reading-team-features', personalToken)
      );

    const { installedNow } = await storybook({ hasStorybook: project.hasStorybook });
    await sherloSdk();
    await trackProgress({ event: '2_dependencies', params: { status: 'success' }, sessionId });

    await metroConfig(sessionId);
    const scenesAppEntry = startFileForScenes();
    await githubWorkflow(project.githubWorkflowPlace);
    // The guide goes where the workflow goes: the repository's root, also for code not on GitHub.
    await agentSkill(
      project.githubWorkflowPlace?.repositoryRoot ?? findGitRoot(getCwd()) ?? getCwd()
    );

    const reader = setupReader();
    // THE FIRST TEST WAITS for the app's own stories, for a person and an agent alike, on every
    // setup: with only Storybook's examples, the next step is to write them. An app whose code
    // already asks Sherlo's isStorybookMode (way b) is as ready as Storybook's default setup.
    // No folder found is named as none: a default name would send the reader to a folder the app
    // does not have.
    const folder = storybookFolder();
    const storybookIndexFile = folder && storybookFile(folder, 'index');
    const ownStories = installedNow || !folder ? null : await hasStoriesOfItsOwn(folder);
    // A story list that could not be read says nothing of examples: the line naming why stands in.
    // A STORYBOOK SETUP JUST INSTALLED KEEPS STORYBOOK'S OWN ROOT REGISTRATION (it is left as
    // it is by default), so it opens as Storybook's default setup does, and its only stories are
    // Storybook's examples.
    const examplesOnly =
      installedNow || (!!ownStories && 'found' in ownStories && !ownStories.found);
    const setup = installedNow ? 'registers-root' : storybookSetup();
    const storybookState =
      setup === 'renders-in-app'
        ? examplesOnly
          ? 'old-setup-example-stories'
          : 'old-setup'
        : setup === 'not-started'
          ? examplesOnly
            ? 'not-started-example-stories'
            : 'not-started'
          : examplesOnly
            ? 'example-stories'
            : 'default-setup';
    printLines(
      renderNextSteps({
        storybook: storybookState,
        storyListUnreadable:
          ownStories && 'unreadable' in ownStories ? ownStories.unreadable : null,
        leftOutStory: ownStories && 'leftOut' in ownStories ? ownStories.leftOut : null,
        storybookFolder: folder,
        storybookIndexFile,
        hasStartFile:
          !!storybookIndexFile && fs.existsSync(path.join(getCwd(), storybookIndexFile)),
        storybookRootName: storybookIndexFile ? readStorybookRootName(storybookIndexFile) : null,
        storybookMainFile: folder && storybookFile(folder, 'main'),
        storiesFolder: await folderForStories(),
        rootRegistration: rootRegistration(),
        rootComponent: rootComponentFile(
          !!(await getDeclaredPackageVersion(EXPO_ROUTER_PACKAGE_NAME))
        ),
        scenesAppEntry,
        reader,
      })
    );
    // Setup never runs `sherlo test` itself: renderNextSteps printed it as the last next step.
    printLines(renderFeedbackLine({ reader }));

    await trackProgress({ event: '7_testing', sessionId, hasFinished: true });
  } catch (error) {
    const shown = await refusalForUnreadableInstalledPackage(error);
    // A failed run ends with one block for feedback and help, in place of the usual help footer
    // (../../start prints it).
    Object.assign(shown as object, { showFeedbackLine: true });
    throw shown;
  }
}

export default init;

/* ========================================================================== */

/**
 * AN INSTALLED PACKAGE.JSON SETUP COULD NOT READ is the person's to fix, so it is refused with the
 * app's own install command; the shared read (getPackageVersion) names no package manager, as other
 * commands have none to name. Any other error is shown as it was thrown.
 */
async function refusalForUnreadableInstalledPackage(error: unknown): Promise<unknown> {
  const cause = (error as { cause?: unknown }).cause;
  if (!(cause instanceof InstalledPackageUnreadableError)) return error;

  const file = path.relative(getCwd(), cause.packageJsonPath);
  const version = cause.unreadableVersion;
  const refusal = renderInstalledPackageUnreadable({
    unreadable: version ? `${version.packageName}'s version (${version.version})` : file,
    packageFolder: path.dirname(file),
    reason: cause.reason,
    installCommand: await packageManagerCommand('install'),
  });
  try {
    return throwError(refusal);
  } catch (thrown) {
    return thrown;
  }
}
