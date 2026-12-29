/**
 * The BROWSER ROAD of `sherlo test` - internal, taken only when `takesBrowserRoad`
 * (../../seams/webApp) says so. The project's `@sherlo/web` packs every scene and the pages they
 * open into two files; they are uploaded to staged slots and the test is opened on the two fixed
 * devices. From the open on it runs the staged road's own code (./startTheTest). No app build, no
 * bundle, no fingerprint, no module map: every scene is captured every time.
 */
import path from 'path';
import chalk from 'chalk';
import { reporting, throwError } from '../../helpers';
import {
  getGitInfo,
  putBuffer,
  serverCalls,
  webPackageOf,
  type OpenBuildRequest,
  type WebPackage,
} from '../../seams';
import type { WebBuildRunConfig } from '../../seams/webUploadUrlsRequest';
import type { Options } from '../../types';
import getValidatedCommandParams from '../shared/getValidatedCommandParams';
import handleClientError from '../shared/handleClientError';
import { THIS_COMMAND } from './constants';
import { openAndEndTheTest } from './startTheTest';

/** The two fixed devices of every browser run. */
export const WEB_DEVICES: WebBuildRunConfig['devices'] = ['web.mobile', 'web.desktop'].map(
  (id) => ({
    id,
    osVersion: '1',
    osTheme: 'light',
    osLocale: 'en_US',
  })
);

async function webRun(passedOptions: Options<THIS_COMMAND>): Promise<{ url: string }> {
  const commandParams = await getValidatedCommandParams({
    command: THIS_COMMAND,
    passedOptions,
    webDevices: WEB_DEVICES,
  });
  const { token, projectIndex, teamId } = commandParams.credential;
  const config = commandParams as { simulation?: string; web?: { site?: string } };

  refuseAppOptions(passedOptions, config.simulation);

  const { projectRoot, include, exclude } = commandParams;
  const web = (await webPackageOf(projectRoot)) as WebPackage;
  const { scenes, site, sceneNames } = await packTheScenes(web, projectRoot, config.web?.site);

  console.log(chalk.cyan(`\n⬆️  Uploading ${sceneNames.length} scenes...`));

  const urls = await serverCalls()
    .getStagedWebUploadUrls({ token, projectIndex, teamId })
    .catch((error) => handleClientError(error, token));

  if (!urls) throwError({ message: 'The server offered no upload slot for this run.' });

  await putBuffer({ label: 'site', uploadUrl: urls.site.url, buffer: site });
  await putBuffer({ label: 'scenes', uploadUrl: urls.scenes.url, buffer: scenes });

  const gitInfo = await getGitInfo(projectRoot, { branchOverride: commandParams.gitBranch });

  const webConfig: WebBuildRunConfig = {
    devices: WEB_DEVICES,
    siteS3Key: urls.site.s3Key,
    scenesS3Key: urls.scenes.s3Key,
  };

  reporting.addBreadcrumb({
    category: 'api',
    message: 'Calling openBuild API (web)',
    data: { teamId, projectIndex, command: THIS_COMMAND },
    level: 'info',
  });

  return openAndEndTheTest({
    passedOptions,
    commandParams,
    platformsToTest: [],
    joinKey: undefined,
    request: {
      teamId,
      projectIndex,
      buildRunConfig: {
        include,
        exclude,
        web: webConfig,
      } as unknown as OpenBuildRequest['buildRunConfig'],
      gitInfo,
      message: commandParams.message,
    },
    moduleManifests: {},
    platformRows: [],
  });
}

export default webRun;

/* ========================================================================== */

/** What speaks of an app build or its devices has nothing to say about a run in a browser. */
function refuseAppOptions(passedOptions: Options<THIS_COMMAND>, simulation?: string): void {
  const { platform, bundleDir, emitBundleDir, devices } = passedOptions as {
    platform?: string;
    bundleDir?: string;
    emitBundleDir?: string;
    devices?: unknown;
  };
  const refused = [
    platform !== undefined && '`--platform`',
    bundleDir !== undefined && '`--bundle-dir`',
    emitBundleDir !== undefined && '`--emit-bundle-dir`',
    devices !== undefined && '`--devices`',
    simulation !== undefined && '`simulation` in the config file',
  ].find(Boolean);

  if (refused) throwError({ message: `${refused} does not apply to a run in a browser.` });
}

/** The two files to upload, packed by the project's own `@sherlo/web`, which keeps the limits. */
async function packTheScenes(
  web: WebPackage,
  projectRoot: string,
  siteFolder: string | undefined
): Promise<{ scenes: Buffer; site: Buffer; sceneNames: string[] }> {
  let packed: Awaited<ReturnType<WebPackage['packScenes']>>;
  try {
    packed = await web.packScenes({
      cwd: projectRoot,
      ...(siteFolder !== undefined && { siteDir: path.resolve(projectRoot, siteFolder) }),
    });
  } catch (error) {
    return throwError({ message: error.message });
  } finally {
    await web.closeBrowser();
  }

  const { sceneNames, siteTarGz } = packed;
  const scenes = Buffer.from(packed.scenesJson, 'utf8');

  if (sceneNames.length === 0) throwError({ message: 'No scenes were found in this project.' });

  return { scenes, site: siteTarGz, sceneNames };
}
