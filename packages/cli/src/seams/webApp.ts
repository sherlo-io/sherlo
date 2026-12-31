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
import type { LiveSceneNews } from '../render';
import { decideWebAppsForProject } from './scenesFlag';

const WEB_PACKAGE = '@sherlo/web';

/**
 * Installs or updates the web package. It is published under another name than the one it is
 * imported by, and `dev` is the tag every publish moves (.github/workflows/release_to_dev.yml).
 */
export const WEB_PACKAGE_INSTALL_LINE = `npm install --save-dev ${WEB_PACKAGE}@npm:@sherlo-io/web@dev`;

/** What is said to a team that has web apps off. */
export const WEB_APPS_OFF_MESSAGE = "Web apps are not on for this project's team.";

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
  /** What to mend in a scene that was drawn all the same, one sentence each. */
  warnings?: string[];
  /** The scene's screen went on changing: the picture is its last one. */
  hasMovingElement?: true;
  /** Where it changed, in the picture's pixels. */
  movingArea?: { x: number; y: number; width: number; height: number };
  /** The page is taller than its screen. */
  isScrollable?: true;
  /** How many whole screens the picture holds. */
  scrollViewportCount?: number;
  /** The page goes on below the picture. */
  isTruncated?: boolean;
  /** The scene asked for one screen only. */
  hasDisabledScrollCapture?: true;
};

/** A web capture's record.json: what was answered, without the device, marked as a web one. */
export type WebRecord = Omit<WebCapture, 'device'> & {
  web: true;
  sceneId: string;
  /** Where `--png` saved the picture. */
  png?: string;
};

/** What still moved in a web scene's picture, told as a place; none of a screen at rest. */
export function stillMovingIn(record: WebRecord): string[] | undefined {
  if (!record.hasMovingElement) return undefined;
  const area = record.movingArea;
  return area ? [`${area.width}x${area.height} at ${area.x},${area.y}`] : [];
}

/**
 * A scene held open in a browser window, or why none opened. It has no `address` when it opens a
 * page of its own, which no other window can open.
 */
export type LiveScene =
  | { kind: 'opened'; address?: string; closed: Promise<void>; close(): Promise<void> }
  | { kind: 'no-such-scene' | 'cannot-open' | 'no-browser'; message: string };

/** What `@sherlo/web` exports. */
export type WebPackage = {
  listScenes(options: {
    cwd: string;
  }): Promise<{ id: string; file: string; screen: string; name: string }[]>;
  captureScene(options: { cwd: string; sceneId: string; pngPath: string }): Promise<WebCapture>;
  closeBrowser(): Promise<void>;
  /** Absent from a version of the package made before `open --scene` took web projects. */
  openLiveScene?(options: {
    cwd: string;
    sceneId: string;
    tell(news: LiveSceneNews): void;
    /** Aborted, it closes the browser, also while the scene is still opening. */
    signal?: AbortSignal;
    headless?: boolean;
  }): Promise<LiveScene>;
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

/** Whether the project in `root` lists `@sherlo/web` and no React Native. Its team is not asked. */
export function isWebOnlyProject(root: string): boolean {
  const dependencies = declaredDependencies(readProjectJson(root, 'package.json'));
  return WEB_PACKAGE in dependencies && !(REACT_NATIVE_PACKAGE_NAME in dependencies);
}

/**
 * For a project that does not take the browser road: a web-only one ends here, or the native road
 * would ask it for iOS and Android devices.
 */
export function refuseWebAppOffTheBrowserRoad(root: string): void {
  if (!isWebOnlyProject(root)) return;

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
      message:
        `\`${WEB_PACKAGE}\` could not be loaded from this project: ${error.message}\n\n` +
        `If it is not installed, run:\n  \`${WEB_PACKAGE_INSTALL_LINE}\``,
    });
  }
}
