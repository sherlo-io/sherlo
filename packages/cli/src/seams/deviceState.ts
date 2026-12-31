/**
 * THE CLEAN DEVICE SEAM - a local scene starts from nothing, and the developer's own device comes
 * back when the command ends.
 *
 *     live   - the developer's one booted simulator or connected emulator, driven with `xcrun`,
 *              `adb` and `applesimutils`, and the app named by the project's own files.
 *     posed  - no device at all: a pose never reaches a machine, so no scene in a pose is given a
 *              clean device and no screen changes because of one.
 *
 * WHAT A CLEAN DEVICE IS (sherlo scenes/stability.md, "What does the clean device do?"): the app's
 * data is wiped, notifications are granted, and Reduce Motion is on (on Android, the three
 * animation scales are 0). Each of those is SAVED FIRST, into a folder of its own in the system's
 * temp folder, and nothing on the device changes until the whole save is in. ./deviceStateSave
 * reads and changes; ./deviceStateRestore puts back; both run their tools through ./deviceRunner.
 *
 * EVERY ENDING PUTS IT BACK. The command calls the restore this module hands out on its normal
 * end and on a throw; an interrupt (SIGINT, SIGTERM) is caught here, restores, and only then ends
 * the process. A restore that fails leaves the save folder where it is and names it, so the
 * developer can put the rest back by hand.
 *
 * THE KEYCHAIN IS TOUCHED ONLY FOR A SCENE THAT NAMES A MEMBER. It is the developer's own logins and
 * lives outside the app's container, so a scene that is signed out or on a fresh install has the
 * app's items wiped (./sceneDevice) - saved first and put back with the rest; any other scene, and
 * `open`, never reach it.
 */
import fs from 'fs';
import path from 'path';
import { throwError } from '../helpers';
import { cleanTheDevice, saveDeviceState } from './deviceStateSave';
import { restoreDeviceState } from './deviceStateRestore';
import { deviceState } from './deviceRunner';
import type { DeviceState, NoTarget, SceneApp, SceneDevice, SceneTarget } from './deviceStateTypes';
import { startRefusingProxy } from './refusingProxy';
import type { RefusingProxy } from './refusingProxy';
import { isEmulator, restoreSceneDevice, saveSceneDevice } from './sceneDevice';
import type { PhoneToSet, SavedSceneDevice } from './sceneDevice';

export { appIsInstalled, deviceState, installDeviceState, liveDeviceState } from './deviceRunner';
export type { NoTarget, PhoneFound, SceneDevice, SceneTarget } from './deviceStateTypes';

/** Whether the lookup found the phone to run on. */
export function isTarget(answer: SceneTarget | NoTarget): answer is SceneTarget {
  return 'device' in answer;
}

/** An Android build that `run-as` will not open: it is not a debug build. */
class NotDebuggableBuild extends Error {
  constructor() {
    super(
      'This build is not a debug build, so Sherlo cannot read its data on the device. ' +
        'Install a debug build of your app (the debug variant, not release) and run the command again.'
    );
    this.name = 'NotDebuggableBuild';
  }
}

/**
 * What `sherlo capture --scene` and `sherlo open --scene` do when the device cannot be made clean:
 * a build that is not debuggable ends the command through `throwError`, like every other refusal;
 * anything else throws on.
 */
export function endOnNotDebuggable(error: unknown): never {
  if (!(error instanceof NotDebuggableBuild)) throw error;
  return throwError({ message: error.message });
}

/**
 * The device could not be made clean, and then not put back either: it says why it could not be
 * made clean, and `notPutBack` is the sentence the restore printed.
 */
export class LeftHalfClean extends Error {
  constructor(
    cause: unknown,
    readonly notPutBack: string
  ) {
    super(cause instanceof Error ? cause.message : String(cause));
    this.name = 'LeftHalfClean';
  }
}

/* ========================================================================== */

/**
 * Save the device, then clean it for one scene, and hand back the restore that puts it back.
 *
 * Call the restore on every ending; calling it twice restores once. It answers undefined, or, when
 * something could not be put back, the sentence it printed about that. Until it runs, an interrupt
 * restores and ends the process with the signal's own exit code.
 *
 * With `bundlerPort`, an Android emulator also has its global proxy set to one that refuses every
 * request but the bundler's (./refusingProxy), and put back with the rest. A simulator needs none.
 */
export async function prepareCleanDevice(
  device: SceneDevice,
  app: SceneApp,
  phone?: PhoneToSet,
  bundlerPort?: number
): Promise<() => Promise<string | undefined>> {
  const folder = deviceState().makeSaveFolder(app);

  const setsProxy =
    bundlerPort !== undefined && device.platform === 'android' && isEmulator(device.serial);
  let saved: Awaited<ReturnType<typeof saveDeviceState>>;
  let sceneSaved: SavedSceneDevice | undefined;
  try {
    saved = await saveDeviceState(device, app, folder, setsProxy);
    // What the scene's own phone setup will change is read now, before anything is changed.
    if (phone) sceneSaved = await saveSceneDevice(device, app, phone, folder);
  } catch (error) {
    // Nothing on the device has changed yet, so the half-made save is worth nothing.
    fs.rmSync(folder, { recursive: true, force: true });
    // Only `run-as` reads an Android app's data, and it refuses a build that is not debuggable
    // with "package not debuggable"; a lost device or an unknown package says something else.
    const refusedByRunAs =
      error instanceof Error &&
      error.message.includes('run-as') &&
      error.message.includes('not debuggable');
    if (device.platform === 'android' && refusedByRunAs) throw new NotDebuggableBuild();
    throw error;
  }

  let restoring: Promise<string | undefined> | undefined;
  let proxy: RefusingProxy | undefined;
  const restore = (): Promise<string | undefined> => {
    restoring ??= putBack();
    return restoring;
  };
  const putBack = async (): Promise<string | undefined> => {
    releaseTheHold();
    await launch?.catch(() => undefined);
    const failures = await restoreDeviceState(device, app, saved);
    await proxy?.stop().catch((error) => failures.push(`the proxy: ${String(error)}`));
    if (sceneSaved) {
      failures.push(...(await restoreSceneDevice(device, app, sceneSaved, folder)));
    }
    // Only now: a second Ctrl-C while the device is being put back must not cut the restore short.
    process.off('SIGINT', onInterrupt);
    process.off('SIGTERM', onTerminate);
    if (failures.length === 0) {
      fs.rmSync(folder, { recursive: true, force: true });
      return undefined;
    }
    const notPutBack =
      `Sherlo could not put the device back as it was (${failures.join('; ')}). ` +
      `What it saved is in ${folder}`;
    process.stderr.write(`${notPutBack}\n`);
    return notPutBack;
  };
  // The signal's own exit codes, once the device is back: 128 + 2 for SIGINT, 128 + 15 for SIGTERM.
  const onInterrupt = () => {
    restore().then(
      () => process.exit(130),
      () => process.exit(130)
    );
  };
  const onTerminate = () => {
    restore().then(
      () => process.exit(143),
      () => process.exit(143)
    );
  };
  process.on('SIGINT', onInterrupt);
  process.on('SIGTERM', onTerminate);

  try {
    if (setsProxy && bundlerPort !== undefined) proxy = await startRefusingProxy(bundlerPort);
    await cleanTheDevice(device, app, saved, phone?.member === 'signed-out', proxy?.port);
  } catch (error) {
    const notPutBack = await restore();
    throw notPutBack === undefined ? error : new LeftHalfClean(error, notPutBack);
  }

  return restore;
}

/* ========================================================================== */

/**
 * Save what the device's screen shows to `file` as a PNG. The picture is written to a temporary
 * sibling and renamed onto `file` only when the save worked: a failure throws, removes only the
 * temporary file, and never touches a file already at `file`.
 */
export async function saveScreenPicture(device: SceneDevice, file: string): Promise<void> {
  // The name keeps the extension, which simctl reads the picture's type from.
  const temporary = path.join(path.dirname(file), `.sherlo-${process.pid}-${path.basename(file)}`);
  try {
    if (device.platform === 'ios') {
      await deviceState().run('xcrun', ['simctl', 'io', device.udid, 'screenshot', temporary]);
    } else {
      await deviceState().run('adb', ['-s', device.serial, 'exec-out', 'screencap', '-p'], {
        stdoutTo: temporary,
      });
    }
    fs.renameSync(temporary, file);
  } catch (error) {
    fs.rmSync(temporary, { force: true });
    throw error;
  }
}

let hold: { timer: NodeJS.Timeout; release: () => void } | undefined;

/**
 * Keep the process, and so the clean device, alive until the developer stops the command: `open`
 * leaves its scene on screen, and putting the device back would close the app under them. The
 * restore of {@link prepareCleanDevice} releases it.
 */
export function holdTheCleanDevice(): Promise<void> {
  return new Promise((resolve) => {
    hold = { timer: setInterval(() => undefined, 60_000), release: resolve };
  });
}

function releaseTheHold(): void {
  if (!hold) return;
  clearInterval(hold.timer);
  hold.release();
  hold = undefined;
}

let launch: Promise<unknown> | undefined;

/**
 * Have the restore of {@link prepareCleanDevice} wait for this launch of the app: the restore closes
 * the app first, and a launch still under way would start it again over the data coming back.
 */
export function launchBeforePutBack<Launched>(launching: Promise<Launched>): Promise<Launched> {
  launch = launching;
  return launching;
}

/* ========================================================================== */

/** The device a pose has: none, so no posed scene is given a clean device. */
export function posedDeviceState(): DeviceState {
  const noDevice = (): never => {
    throw new Error('A pose has no device: a posed scene is never given a clean device.');
  };
  return {
    sceneTarget: async () => ({ cause: 'no-phone', found: [] }),
    run: noDevice,
    simulatorFolder: noDevice,
    makeSaveFolder: noDevice,
  };
}
