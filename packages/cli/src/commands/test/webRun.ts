/**
 * The BROWSER ROAD of `sherlo test` - internal, taken only when `takesBrowserRoad`
 * (../../seams/webApp) says so. The project's `@sherlo/web` packs every scene and the pages they
 * open into two files; they are uploaded to staged slots and the test is opened on the web devices
 * the config or `--devices` lists, both screens in the default look when none is. From the open on
 * it runs the staged road's own code (./startTheTest). No app build, no bundle, no fingerprint. The
 * module map, when `@sherlo/web` made one, lets Diff Scope leave out the scenes a change cannot
 * reach; without it every scene is captured.
 */
import path from 'path';
import chalk from 'chalk';
import { reporting, throwError } from '../../helpers';
import {
  getGitInfo,
  logWarning,
  putBuffer,
  serverCalls,
  uploadModuleManifest,
  validateModuleManifestBuffer,
  type ValidatedModuleManifest,
  webPackageOf,
  WEB_DEVICE_TARGETS,
  type OpenBuildRequest,
  type WebBuildRunConfig,
  type WebPackage,
  type WebTarget,
} from '../../seams';
import type { Options } from '../../types';
import getValidatedCommandParams from '../shared/getValidatedCommandParams';
import { sayPhonesAreLeftOut } from '../shared/getValidatedCommandParams/readWebDevices';
import type { WebRunDevice } from '../shared/getValidatedCommandParams/validateCommandParams/validateWebDevices';
import handleClientError from '../shared/handleClientError';
import refuseInBrowser from '../shared/refuseInBrowser';
import { refuseScenesWithNoDevice } from '../shared/webSceneDevices';
import { THIS_COMMAND } from './constants';
import { openAndEndTheTest } from './startTheTest';

async function webRun(passedOptions: Options<THIS_COMMAND>): Promise<{ url: string }> {
  const commandParams = await getValidatedCommandParams({
    command: THIS_COMMAND,
    passedOptions,
    isWeb: true,
  });
  const { token, projectIndex, teamId } = commandParams.credential;
  const config = commandParams as unknown as {
    simulation?: string;
    web?: { site?: string };
    devices: WebRunDevice[];
    phoneIds: string[];
  };

  refuseAppOptions(passedOptions, config.simulation);
  sayPhonesAreLeftOut(config.phoneIds);

  const { projectRoot, include, exclude } = commandParams;
  const web = (await webPackageOf(projectRoot)) as WebPackage;
  const { scenes, site, sceneNames, moduleManifest } = await packTheScenes(
    web,
    projectRoot,
    config.web?.site,
    config.devices.map(({ id }) => WEB_DEVICE_TARGETS[id])
  );

  console.log(chalk.cyan(`\n⬆️  Uploading ${sceneNames.length} scenes...`));

  const urls = await serverCalls()
    .getStagedWebUploadUrls({ token, projectIndex, teamId })
    .catch((error) => handleClientError(error, token));

  if (!urls) throwError({ message: 'The server offered no upload slot for this run.' });

  await putBuffer({ label: 'site', uploadUrl: urls.site.url, buffer: site });
  await putBuffer({ label: 'scenes', uploadUrl: urls.scenes.url, buffer: scenes });
  const manifestS3Key =
    moduleManifest &&
    (await uploadModuleManifest({ platform: 'web', moduleManifest, slot: urls.manifest }));

  const gitInfo = await getGitInfo(projectRoot, { branchOverride: commandParams.gitBranch });

  const webConfig: WebBuildRunConfig = {
    devices: config.devices.map(({ id, osVersion, theme, locale }) => ({
      id,
      osVersion,
      osTheme: theme,
      osLocale: locale,
    })),
    siteS3Key: urls.site.s3Key,
    scenesS3Key: urls.scenes.s3Key,
    ...(manifestS3Key && { manifestS3Key }),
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

/** What speaks of an app build has nothing to say about a run in a browser. */
function refuseAppOptions(passedOptions: Options<THIS_COMMAND>, simulation?: string): void {
  const { platform, bundleDir, emitBundleDir } = passedOptions as {
    platform?: string;
    bundleDir?: string;
    emitBundleDir?: string;
  };
  refuseInBrowser({
    '`--platform`': platform,
    '`--bundle-dir`': bundleDir,
    '`--emit-bundle-dir`': emitBundleDir,
    '`simulation` in the config file': simulation,
  });
}

/** The files to upload, packed by the project's own `@sherlo/web`, which keeps the limits. */
async function packTheScenes(
  web: WebPackage,
  projectRoot: string,
  siteFolder: string | undefined,
  targets: WebTarget[]
): Promise<{
  scenes: Buffer;
  site: Buffer;
  sceneNames: string[];
  moduleManifest?: ValidatedModuleManifest;
}> {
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
  refuseScenesWithNoDevice(packedScenes(packed.scenesJson), targets);

  return {
    scenes,
    site: siteTarGz,
    sceneNames,
    moduleManifest: checkedModuleMap(packed.moduleManifest),
  };
}

/** The scenes of the packed file; only a terminal one has `openAsAgent`. */
function packedScenes(scenesJson: string): { id: string; terminal: boolean }[] {
  const { scenes } = JSON.parse(scenesJson) as { scenes: { id: string; openAsAgent?: unknown }[] };
  return scenes.map(({ id, openAsAgent }) => ({ id, terminal: openAsAgent !== undefined }));
}

/** The packed module map. One of a wrong shape is a warning, never a failed run. */
function checkedModuleMap(packedMap: string | undefined): ValidatedModuleManifest | undefined {
  if (packedMap === undefined) return undefined;

  const checked = validateModuleManifestBuffer(Buffer.from(packedMap, 'utf8'));
  if (checked) return checked;

  logWarning({
    message:
      'The web module manifest is not valid JSON, or has an unexpected shape; continuing without it.',
  });
  return undefined;
}
