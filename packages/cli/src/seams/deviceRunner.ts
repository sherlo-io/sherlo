/**
 * THE DEVICE IN FORCE - what the clean device seam (./deviceState) and the files it is made of run
 * their device tools through: the developer's own simulator or emulator, or the one a pose or a test
 * installed.
 */
import { spawn } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { pipeline } from "stream/promises";
import getCwd from "./getCwd";
import { connectedAndroids } from "./deviceStateAndroids";
import { appIdOf } from "./deviceStateAppId";
import type { DeviceState, SceneDevice, SceneTarget } from "./deviceStateTypes";

/** The shipped answers: the developer's own simulator or emulator. */
export const liveDeviceState: DeviceState = {
  sceneTarget: async () => {
    const androids = await connectedAndroids((tool, args, options) =>
      liveDeviceState.run(tool, args, options),
    );
    // An ANDROID_SERIAL names the one phone to use: simulators booted beside it are not counted,
    // and when it names no running phone there is no phone.
    const devices = process.env.ANDROID_SERIAL
      ? androids
      : [...(await bootedSimulators()), ...androids];
    const root = getCwd();
    const phones = devices.map((device) => {
      const id = appIdOf(device.platform, root);
      const target = id ? { device, app: { id } } : undefined;
      const which = device.platform === "ios" ? { udid: device.udid } : { serial: device.serial };
      return { target, found: { platform: device.platform, ...which, appId: id, hasApp: false } };
    });
    // One phone is the target whether or not the app is on it: the capture then says "not installed".
    if (phones.length === 1 && phones[0].target) return phones[0].target;

    // Several phones: the ones that have the app are the candidates.
    const candidates: SceneTarget[] = [];
    for (const { target, found } of phones) {
      if (target && (await appIsInstalled(target))) {
        found.hasApp = true;
        candidates.push(target);
      }
    }
    if (candidates.length === 1) return candidates[0];

    const found = phones.map((phone) => phone.found);
    if (phones.length === 0) return { cause: "no-phone", found };
    return { cause: found.every((phone) => !phone.appId) ? "no-app-id" : "several-phones", found };
  },

  run: (tool, args, { stdoutTo, stdinFrom, timeoutMs } = {}) =>
    new Promise((resolve, reject) => {
      const child = spawn(tool, args, { stdio: ["pipe", "pipe", "pipe"], timeout: timeoutMs });
      const out: Buffer[] = [];
      const err: Buffer[] = [];
      const saved = stdoutTo && pipeline(child.stdout, fs.createWriteStream(stdoutTo));
      // A folder that is missing or not writable is a failed run, not a crash of the process.
      if (saved) {
        saved.catch((error) => {
          child.kill();
          reject(error);
        });
      } else {
        child.stdout.on("data", (chunk: Buffer) => out.push(chunk));
      }
      child.stderr.on("data", (chunk: Buffer) => err.push(chunk));
      if (stdinFrom) fs.createReadStream(stdinFrom).pipe(child.stdin);
      else child.stdin.end();
      child.on("error", reject);
      child.on("close", async (code) => {
        // The program can end before its file is written; the run ends only after both.
        await Promise.allSettled([saved]);
        const said = Buffer.concat(err).toString("utf8").trim();
        if (code === 0) resolve(Buffer.concat(out).toString("utf8"));
        else reject(new Error(`${tool} ${args.join(" ")} failed: ${said || `exit ${code}`}`));
      });
    }),

  simulatorFolder: (udid) =>
    path.join(os.homedir(), "Library/Developer/CoreSimulator/Devices", udid, "data"),

  makeSaveFolder: (app) => fs.mkdtempSync(path.join(os.tmpdir(), `sherlo-clean-device-${app.id}-`)),
};

async function bootedSimulators(): Promise<SceneDevice[]> {
  if (process.platform !== "darwin") return [];
  try {
    const listed = JSON.parse(
      await liveDeviceState.run("xcrun", ["simctl", "list", "devices", "booted", "--json"]),
    ) as { devices: Record<string, Array<{ udid: string; state: string }>> };
    return Object.values(listed.devices)
      .flat()
      .filter((simulator) => simulator.state === "Booted")
      .map((simulator) => ({ platform: "ios", udid: simulator.udid }));
  } catch {
    // No Xcode on this machine: it has no simulator to clean.
    return [];
  }
}

/** Whether the app is installed on the device: a scene cannot launch, or be cleaned, without it. */
export async function appIsInstalled(target: SceneTarget): Promise<boolean> {
  const { device, app } = target;
  try {
    if (device.platform === "ios") {
      await deviceState().run("xcrun", ["simctl", "get_app_container", device.udid, app.id]);
      return true;
    }
    const listed = await deviceState().run("adb", [
      "-s",
      device.serial,
      "shell",
      "pm",
      "path",
      app.id,
    ]);
    return listed.includes("package:");
  } catch {
    // Both tools exit non-zero for an app that is not there.
    return false;
  }
}

/* ========================================================================== */

let installed: DeviceState = liveDeviceState;

/** The device in force. */
export function deviceState(): DeviceState {
  return installed;
}

/** Install a device for the duration of one posed run or one test; the returned function undoes it. */
export function installDeviceState(next: DeviceState): () => void {
  const previous = installed;
  installed = next;
  return () => {
    installed = previous;
  };
}
