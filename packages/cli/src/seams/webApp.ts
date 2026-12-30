/**
 * THE BROWSER ROAD'S ONE DOOR - whether a project takes it, and the package that runs it.
 *
 * It is internal: a project takes it only when its package.json lists `@sherlo/web` AND its team
 * has the flag on (./scenesFlag), which on a CI credential the service checks itself. The package
 * is loaded from the PROJECT at run time, so the CLI does not depend on it. A project without it is
 * asked nothing.
 */
import { createRequire } from 'module';
import path from 'path';
import { pathToFileURL } from 'url';
import { DEFAULT_CONFIG_FILENAME, REACT_NATIVE_PACKAGE_NAME } from '../constants';
import { declaredDependencies, readProjectJson, throwError } from '../helpers';
import { decideWebAppsForProject } from './scenesFlag';

const WEB_PACKAGE = '@sherlo/web';

/** The browser a web scene was captured in. */
export type WebDevice = {
  browser: 'chromium';
  browserVersion: string;
  screenWidth: number;
  screenHeight: number;
  scale: number;
};

export type WebCapture = {
  kind: 'scene' | 'no-such-scene' | 'given-failed' | 'play-failed' | 'never-reached' | 'no-browser';
  message?: string;
  device?: WebDevice;
  words?: string[];
  pageErrors?: string[];
};

/** A web capture's record.json: what was answered, without the device, marked as a web one. */
export type WebRecord = Omit<WebCapture, 'device'> & {
  web: true;
  sceneId: string;
  /** Where `--png` saved the picture. */
  png?: string;
};

/** What `@sherlo/web` exports. */
export type WebPackage = {
  listScenes(options: {
    cwd: string;
  }): Promise<{ id: string; file: string; screen: string; name: string }[]>;
  captureScene(options: { cwd: string; sceneId: string; pngPath: string }): Promise<WebCapture>;
  closeBrowser(): Promise<void>;
  /** Every scene of the project, with the pages they open, as the two files a run uploads. */
  packScenes(options: {
    cwd: string;
    siteDir?: string;
  }): Promise<{ scenesJson: string; siteTarGz: Buffer; sceneNames: string[] }>;
};

/** Whether the project in `root` lists `@sherlo/web` and its team has web apps on. */
export async function takesBrowserRoad(
  root: string,
  configPath = path.join(root, DEFAULT_CONFIG_FILENAME)
): Promise<boolean> {
  if (!(WEB_PACKAGE in declaredDependencies(readProjectJson(root, 'package.json')))) return false;

  const config = readProjectJson(path.dirname(configPath), path.basename(configPath));
  return decideWebAppsForProject(config?.projectId);
}

/**
 * For a project that does not take the browser road: one that lists `@sherlo/web` and no React
 * Native ends here, or the native road would ask it for iOS and Android devices.
 */
export function refuseWebAppOffTheBrowserRoad(root: string): void {
  const dependencies = declaredDependencies(readProjectJson(root, 'package.json'));
  if (!(WEB_PACKAGE in dependencies) || REACT_NATIVE_PACKAGE_NAME in dependencies) return;

  throwError({
    message:
      'Web scenes are off for this run, and this project has no React Native app to test.\n' +
      '  They need a team that has web apps on.',
  });
}

/** The project's `@sherlo/web`, or undefined when the project does not take the browser road. */
export async function webPackageOf(root: string): Promise<WebPackage | undefined> {
  if (!(await takesBrowserRoad(root))) return undefined;

  try {
    const entry = createRequire(path.join(root, 'package.json')).resolve(WEB_PACKAGE);
    return (await import(pathToFileURL(entry).href)) as WebPackage;
  } catch (error) {
    return throwError({
      message: `\`${WEB_PACKAGE}\` could not be loaded from this project: ${error.message}`,
    });
  }
}
