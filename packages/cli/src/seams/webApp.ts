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

/**
 * Installs or updates the web package. It is published under another name than the one it is
 * imported by, and `dev` is the tag every publish moves (.github/workflows/release_to_dev.yml).
 */
export const WEB_PACKAGE_INSTALL_LINE = `npm install --save-dev ${WEB_PACKAGE}@npm:@sherlo-io/web@dev`;

/** What is said to a team that has web apps off. */
export const WEB_APPS_OFF_MESSAGE = "Web apps are not on for this project's team.";

export type WebTheme = 'light' | 'dark';

/** The theme and the locale a scene is drawn in: light and en_US when missing. */
export type WebLook = { theme?: WebTheme; locale?: string };

export const DEFAULT_WEB_LOOK = { theme: 'light', locale: 'en_US' } as const;

/** What of a look differs from the default one, so the default look is named as it always was. */
export function ownLookOf({ theme, locale }: WebLook): WebLook {
  return {
    ...(theme && theme !== DEFAULT_WEB_LOOK.theme && { theme }),
    ...(locale && locale !== DEFAULT_WEB_LOOK.locale && { locale }),
  };
}

/** The browser a web scene was captured in. */
export type WebDevice = {
  browser: 'chromium';
  browserVersion: string;
  screenWidth: number;
  screenHeight: number;
  scale: number;
  /** Light when missing. */
  theme?: WebTheme;
  /** Like "pl_PL"; "en_US" when missing. */
  locale?: string;
};

export type WebCapture = {
  kind: 'scene' | 'no-such-scene' | 'given-failed' | 'play-failed' | 'never-reached' | 'no-browser';
  message?: string;
  device?: WebDevice;
  words?: string[];
  /** The page as `locator.ariaSnapshot()` words it, typed texts hidden; only when asked. */
  textTree?: string;
  /** Why the text tree asked for is missing. */
  textTreeProblem?: string;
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
  /** How the scene is set up, its private values hidden; with each picture. */
  description?: SceneDescription;
  /** The whole file of the scene, its private values hidden. */
  fileText?: string;
  /** The requests no mock answered. */
  unmocked?: UnmockedRequest[];
};

export type UnmockedRequest = { address: string; method: string };

/** What a scene says about itself, every private value already hidden. */
export type SceneDescription = {
  /** The raw id, as the command takes it: `map--one-package`. */
  id: string;
  /** "Screen/Scene" */
  name: string;
  opens: { path: string } | { ownPage: true };
  /** Plain words, one for each step. */
  play: string[];
  /** Plain words, one for each thing that must hold. */
  ready: string[];
  requests: {
    address: string;
    delayMs: number;
    /** The names of the headers whose values were hidden. */
    hiddenHeaders: string[];
    match: 'exact' | 'prefix' | 'regex';
    status: number;
    body?: string;
    contentType?: string;
    /** The body was too long and only its start is here. */
    isCut?: true;
    method?: string;
    /** Of a GraphQL request. */
    operationName?: string;
  }[];
  storage: { kind: 'cookie' | 'local' | 'session'; name: string; value: { hidden: true } }[];
  clock?: string;
  /** The scene's own lines in its file: a relative path, counted from 1, both ends included. */
  source?: { from: number; path: string; to: number };
};

/** The two screens a web scene can be drawn on, and the two readers of what a command printed. */
export type WebTarget = 'mobile' | 'desktop' | 'person' | 'agent';

/** The screen of each web device a config can name. */
export const WEB_DEVICE_TARGETS: Record<string, WebTarget> = {
  'web.mobile': 'mobile',
  'web.desktop': 'desktop',
  'web.person': 'person',
  'web.agent': 'agent',
};

/** A web capture's record.json: what was answered, without the device, marked as a web one. */
export type WebRecord = Omit<WebCapture, 'device'> & {
  web: true;
  sceneId: string;
  /** Absent from a capture kept before both screens were drawn: that one was the desktop. */
  target?: WebTarget;
  /** Light when missing. */
  theme?: WebTheme;
  /** Like "pl_PL"; "en_US" when missing. */
  locale?: string;
  /** Where `--png` saved the picture. */
  png?: string;
};

/** What still moved in a web scene's picture, told as a place; none of a screen at rest. */
export function stillMovingIn(record: WebRecord): string[] | undefined {
  if (!record.hasMovingElement) return undefined;
  const area = record.movingArea;
  return area ? [`${area.width}x${area.height} at ${area.x},${area.y}`] : [];
}

/** A scene of the project as the page lists it. */
export type StreamScene = {
  id: string;
  name: string;
  screen: string;
  /** Set when the scene opens a command's output: shown to a person and to an agent. */
  terminal?: true;
  /** Why the scene's file could not be read. */
  error?: string;
};

/** What the scenes held open tell; all of it goes to the page as it is, but the list. */
export type StreamMessage =
  | { type: 'scenes'; list: StreamScene[] }
  | {
      type: 'scene';
      sceneId: string;
      target: WebTarget;
      description?: SceneDescription;
      fileText?: string;
    }
  /** The message of a scene shown is what to mend in it, one sentence a line. */
  | { type: 'state'; state: 'shown' | 'loading' | 'problem'; message?: string }
  /** Something the page asked for that no mock answers; `message` says it in words. */
  | { type: 'gap'; method: string; address: string; message: string }
  | { type: 'frame'; jpeg: string; width: number; height: number };

/** The project's scenes, one at a time held open, or why the one asked for could not be. */
export type SceneStream =
  | {
      kind: 'opened';
      /** What the page says, passed on unread. */
      receive(input: { type: string }): void;
      /** Tells again all that a page just connected has not seen. */
      join(): void;
      close(): Promise<void>;
    }
  | { kind: 'no-such-scene' | 'cannot-open' | 'no-browser'; message: string };

type ListedScene = { id: string; file: string; screen: string; name: string; terminal?: true };

/** What `@sherlo/web` exports. */
export type WebPackage = {
  /** Fails when one scenes file cannot be read. */
  listScenes(options: { cwd: string }): Promise<ListedScene[]>;
  /** The scenes of the files that can be read, beside the others. Absent from an older version. */
  listScenesAndBroken?(options: { cwd: string }): Promise<{ scenes: ListedScene[] }>;
  /** The screen of each target. Without `person` and `agent` in an older version of the package. */
  WEB_DEVICES?: Partial<Record<WebTarget, unknown>>;
  captureScene(options: {
    cwd: string;
    sceneId: string;
    pngPath: string;
    target: WebTarget;
    theme?: WebTheme;
    locale?: string;
    /** Asks for the text tree of the page, or of the one element with the test id `area`. */
    textTree?: { area?: string };
  }): Promise<WebCapture>;
  closeBrowser(): Promise<void>;
  /** Absent from a version of the package made before `open` showed web scenes live. */
  openSceneStream?(options: {
    cwd: string;
    /** The scene held open from the start; without it the page asks for one. */
    sceneId?: string;
    tell(message: StreamMessage): void;
    /** Aborted, it closes the browser, also while a scene is still opening. */
    signal?: AbortSignal;
  }): Promise<SceneStream>;
  /** Every scene of the project, with the pages they open, as the files a run uploads. */
  packScenes(options: { cwd: string; siteDir?: string }): Promise<{
    scenesJson: string;
    siteTarGz: Buffer;
    sceneNames: string[];
    /** The module map as JSON text. Absent when it could not be made, or from an older version of the package. */
    moduleManifest?: string;
  }>;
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
