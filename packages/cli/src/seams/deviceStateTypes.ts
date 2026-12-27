/** The device a scene runs on: a simulator by its UDID, or an emulator or phone by its adb serial. */
export type SceneDevice =
  | { platform: "ios"; udid: string }
  | { platform: "android"; serial: string };

/** The app under test: its iOS bundle identifier or its Android package name. */
export type SceneApp = { id: string };

export type SceneTarget = { device: SceneDevice; app: SceneApp };

/** One running phone as the lookup saw it: its platform, the project's app id for it, and whether the app is on it. */
export type PhoneFound = {
  platform: SceneDevice["platform"];
  /** The simulator's udid or the phone's adb serial, so a run that finds several says which. */
  udid?: string;
  serial?: string;
  appId?: string;
  hasApp: boolean;
};

/** No target, and which of the three causes it was; `found` lists every running phone. */
export type NoTarget = {
  cause: "no-phone" | "several-phones" | "no-app-id";
  found: PhoneFound[];
};

/** The only programs the clean device seam (./deviceState) runs. */
export type DeviceTool = "xcrun" | "adb" | "applesimutils" | "plutil" | "sqlite3";

export type DeviceState = {
  /** The one device and app a local scene runs on, or the cause of there being none. */
  sceneTarget(): Promise<SceneTarget | NoTarget>;
  /** Run one device tool and answer what it printed; a tool that fails throws. */
  run(
    tool: DeviceTool,
    args: string[],
    options?: { stdoutTo?: string; stdinFrom?: string; timeoutMs?: number },
  ): Promise<string>;
  /** The simulator's own data folder, where it keeps the notification settings of every app. */
  simulatorFolder(udid: string): string;
  /** A new, empty folder for one run's save, in the system's temp folder and named for the app. */
  makeSaveFolder(app: SceneApp): string;
};
