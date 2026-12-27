/**
 * A CAPTURE FINDS THE PHONE AND THE APP ON IT: which phone it runs on, what that phone is called,
 * what the installed app declares and which bundler it asks.
 *
 * `adb`, `xcrun` and `plutil` are one shell script here: it notes every call and answers as the test
 * says. The project and the emulator's folders are real folders.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import { openOutsideWorld, type OutsideWorld } from "../../__tests__/outsideWorld";
import {
  appBundlerPort,
  buildPhoneSide,
  declaredPermissions,
  deviceState,
  PHONE_SIDE_VERSION,
  readLocalDevice,
  SERIAL_LOOKUP_LIMIT_MS,
  withPortTheAppAsks,
  type NoTarget,
  type SceneTarget,
} from "..";

const APP = "com.example.chat";
const IOS: SceneTarget = { device: { platform: "ios", udid: "SIM-1" }, app: { id: APP } };
const PHONE: SceneTarget = { device: { platform: "android", serial: "R58M123" }, app: { id: APP } };
const EMULATOR: SceneTarget = {
  device: { platform: "android", serial: "emulator-5554" },
  app: { id: APP },
};
const BOTH_IDS = {
  expo: { ios: { bundleIdentifier: APP }, android: { package: APP } },
};

// One script file for the whole test file: macOS checks every new program file the first time it
// starts, which takes longer than the start itself.
const scriptFolder = fs.mkdtempSync(path.join(os.tmpdir(), "phone-tools-"));
const scriptFile = path.join(scriptFolder, "tool.sh");
fs.writeFileSync(
  scriptFile,
  [
    "#!/bin/sh",
    "dir=${0%/*}",
    'line="${0##*/} $*"',
    'printf \'%s\\036\' "$line" >> "$dir/log"',
    '. "$dir/answers.sh"',
    "",
  ].join("\n"),
  { mode: 0o755 },
);
afterAll(() => fs.rmSync(scriptFolder, { recursive: true, force: true }));

/** A shell pattern that matches a call holding `part`, and what the tool then does. */
type Answer = [part: string, shell: string];

let world: OutsideWorld;
let tools: string;
const platform = Object.getOwnPropertyDescriptor(process, "platform")!;

beforeEach(async () => {
  world = await openOutsideWorld();
  // Simulators are only looked for on a Mac.
  Object.defineProperty(process, "platform", { ...platform, value: "darwin" });
  world.project({ "app.json": BOTH_IDS });
  tools = path.join(world.root, "phone-tools");
  fs.mkdirSync(tools);
  for (const tool of ["adb", "xcrun", "plutil"]) {
    fs.symlinkSync(scriptFile, path.join(tools, tool));
  }
  process.env.PATH = `${tools}${path.delimiter}${process.env.PATH}`;
});

afterEach(async () => {
  Object.defineProperty(process, "platform", platform);
  await world.close();
});

/** What the tools say from here on; a call no answer matches prints nothing and ends well. */
function answering(answers: Answer[]): void {
  const branches = answers.map(([part, shell]) => `  *'${part}'*) ${shell} ;;`);
  fs.writeFileSync(
    path.join(tools, "answers.sh"),
    ['case "$line" in', ...branches, "esac", ""].join("\n"),
  );
  fs.rmSync(path.join(tools, "log"), { force: true });
}

/** Every tool call since the last `answering`. */
function commands(): string[] {
  const log = path.join(tools, "log");
  return fs.existsSync(log) ? fs.readFileSync(log, "utf8").split("\x1e").slice(0, -1) : [];
}

type Plugged = {
  simulator?: boolean;
  androids?: string[];
  appOn?: Array<"ios" | "android">;
  answers?: Answer[];
};

/** Plugs in a booted simulator and the Android phones named; the app is on the platforms named. */
function plug({ simulator, androids = [], appOn = [], answers = [] }: Plugged): void {
  const simulators = simulator ? '[{"udid":"SIM-1","state":"Booted"}]' : "[]";
  const listed = androids.map((serial) => `${serial}\\tdevice\\n`).join("");
  answering([
    ...answers,
    ["simctl list devices booted", `echo '{"devices":{"runtime":${simulators}}}'`],
    ["adb devices", `printf 'List of devices attached\\n${listed}'`],
    ["get_app_container", appOn.includes("ios") ? `echo '/sim/App.app'` : "exit 1"],
    ["pm path", appOn.includes("android") ? `echo 'package:/data/app/base.apk'` : "exit 1"],
  ]);
}

const serialOf = (entry: string, own: string): Answer => [
  `-s ${entry} shell getprop ro.serialno`,
  `echo ${own}`,
];

/** An AVD folder holding the two lines of `config.ini` that name a phone and its system. */
function avd(folder: string, model: string, api: number): void {
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(
    path.join(folder, "config.ini"),
    `hw.device.name=${model}\nimage.sysdir.1=system-images/android-${api}/google_apis/arm64-v8a/\n`,
  );
}

it("one phone is picked or the reason says why not", async () => {
  const found = [
    { platform: "ios", udid: "SIM-1", appId: APP, hasApp: true },
    { platform: "android", serial: "emulator-5554", appId: APP, hasApp: true },
  ];
  const both = { simulator: true, androids: ["emulator-5554"] };
  const mdns = "adb-EMU123._adb-tls-connect._tcp";
  const rows: Array<
    [
      string,
      Plugged & { androidSerial?: string; project?: object },
      SceneTarget | NoTarget | object,
    ]
  > = [
    ["nothing runs", {}, { cause: "no-phone", found: [] }],
    ["only the emulator has the app", { ...both, appOn: ["android"] }, EMULATOR],
    ["only the simulator has the app", { ...both, appOn: ["ios"] }, IOS],
    [
      "both have the app",
      { ...both, appOn: ["ios", "android"] },
      { cause: "several-phones", found },
    ],
    [
      "neither has the app",
      both,
      { cause: "several-phones", found: found.map((phone) => ({ ...phone, hasApp: false })) },
    ],
    ["the one phone lacks the app", { androids: ["R58M123"] }, PHONE],
    [
      "ANDROID_SERIAL names the emulator beside a simulator with the app",
      { ...both, appOn: ["ios", "android"], androidSerial: "emulator-5554" },
      EMULATOR,
    ],
    [
      "ANDROID_SERIAL names no running phone",
      { ...both, appOn: ["ios"], androidSerial: "emulator-9999" },
      { cause: "no-phone", found: [] },
    ],
    [
      "ANDROID_SERIAL picks one of two emulators",
      { androids: ["emulator-5556", "emulator-5554"], androidSerial: "emulator-5554" },
      EMULATOR,
    ],
    [
      "adb lists one phone twice",
      {
        androids: [mdns, "emulator-5554"],
        answers: [serialOf("emulator-5554", "EMU123"), serialOf(mdns, "EMU123")],
      },
      EMULATOR,
    ],
    [
      "two emulators answer alike and a real phone does not answer",
      {
        androids: ["emulator-5554", "emulator-5556", "R58M123"],
        answers: [
          serialOf("emulator-5554", "EMU"),
          serialOf("emulator-5556", "EMU"),
          ["-s R58M123 shell getprop", "exit 1"],
        ],
      },
      {
        cause: "several-phones",
        found: ["emulator-5554", "emulator-5556", "R58M123"].map((serial) => ({
          platform: "android",
          serial,
          appId: APP,
          hasApp: false,
        })),
      },
    ],
    [
      "the project has no app id",
      { ...both, project: {} },
      {
        cause: "no-app-id",
        found: [
          { platform: "ios", udid: "SIM-1", hasApp: false },
          { platform: "android", serial: "emulator-5554", hasApp: false },
        ],
      },
    ],
  ];
  for (const [row, { androidSerial, project = BOTH_IDS, ...plugged }, expected] of rows) {
    fs.writeFileSync("app.json", JSON.stringify(project));
    plug(plugged);
    if (androidSerial) process.env.ANDROID_SERIAL = androidSerial;
    else delete process.env.ANDROID_SERIAL;
    expect(await deviceState().sceneTarget(), row).toEqual(expected);
  }
  delete process.env.ANDROID_SERIAL;

  // A phone that never says its serial is given up on, and the capture still runs on it.
  fs.writeFileSync("app.json", JSON.stringify(BOTH_IDS));
  plug({ androids: ["emulator-5554"], answers: [["getprop ro.serialno", "exec sleep 1"]] });
  world.clock.freeze("2026-01-01T12:00:00Z");
  const picking = deviceState().sceneTarget();
  await vi.waitFor(() =>
    expect(commands()).toContain("adb -s emulator-5554 shell getprop ro.serialno"),
  );
  await world.clock.advance(SERIAL_LOOKUP_LIMIT_MS);
  expect(await picking, "the serial lookup hangs").toEqual(EMULATOR);
  vi.useRealTimers();

  // The picked phone's name: a Sherlo device where Sherlo has it, else a local one.
  const simulatorOf = (runtime: string): Answer[] => [
    [
      "simctl list devicetypes",
      `echo '{"devicetypes":[{"identifier":"type-1","name":"iPad Air 11-inch (M2)"}]}'`,
    ],
    [
      "simctl list devices -j",
      `echo '{"devices":{"com.apple.CoreSimulator.SimRuntime.${runtime}":[{"udid":"SIM-1","deviceTypeIdentifier":"type-1"}]}}'`,
    ],
  ];
  answering(simulatorOf("iOS-17-5"));
  expect(await readLocalDevice(IOS.device)).toEqual({
    deviceId: expect.stringContaining("ipad"),
    os: "iOS 17.5",
  });
  answering(simulatorOf("iOS-18-2"));
  expect(await readLocalDevice(IOS.device)).toEqual({
    local: true,
    model: "iPad Air 11-inch (M2)",
    os: "iOS 18.2",
  });

  const avdHome = path.join(world.root, "avd");
  process.env.ANDROID_AVD_HOME = avdHome;
  const emulator = () => readLocalDevice(EMULATOR.device);
  const sherloPixel = { deviceId: expect.stringContaining("pixel"), os: "Android 13" };
  const namedByConsole = (name: string): Answer => ["emu avd name", `printf '${name}\\nOK\\n'`];
  avd(path.join(avdHome, "Pixel.avd"), "pixel_7", 33);
  answering([namedByConsole("Pixel")]);
  expect(await emulator()).toEqual(sherloPixel);
  avd(path.join(avdHome, "Other.avd"), "not_a_sherlo_phone", 34);
  answering([namedByConsole("Other")]);
  expect(await emulator()).toEqual({ local: true, model: "not_a_sherlo_phone", os: "Android 14" });

  // A console that says nothing: the phone's boot property names it, before its kernel property.
  answering([["ro.boot.qemu.avd_name", "echo Pixel"]]);
  expect(await emulator()).toEqual(sherloPixel);
  expect(commands().join("\n")).not.toContain("ro.kernel.qemu.avd_name");
  answering([["ro.kernel.qemu.avd_name", "echo Pixel"]]);
  expect(await emulator()).toEqual(sherloPixel);

  // The folder the console names is read even for an emulator with no name.
  const own = path.join(world.root, "own-avd");
  avd(own, "pixel_xl", 31);
  answering([["emu avd path", `printf '${own}\\nOK\\n'`]]);
  expect(await emulator()).toEqual({ local: true, model: "pixel_xl", os: "Android 12" });
  fs.rmSync(path.join(own, "config.ini"));
  expect(await emulator()).toBeUndefined();
});

it("declared permissions are read from the app's files", async () => {
  const bundle = path.join(world.root, "App.app");
  const plist = (keys: string[]): Answer[] => [
    ["get_app_container", `echo '${bundle}'`],
    [
      `plutil -convert json -o - ${bundle}/Info.plist`,
      `echo '${JSON.stringify(Object.fromEntries(keys.map((key) => [key, "why"])))}'`,
    ],
  ];

  answering(
    plist([
      "NSCameraUsageDescription",
      "NSPhotoLibraryAddUsageDescription",
      "NSLocationWhenInUseUsageDescription",
      "NSUserTrackingUsageDescription",
    ]),
  );
  const declared = await declaredPermissions(IOS);
  expect([...declared.permissions].sort()).toEqual([
    "camera",
    "location",
    "notifications",
    "photos",
  ]);
  expect(declared.tracking).toBe(true);

  answering(plist(["NSCameraUsageDescription"]));
  expect((await declaredPermissions(IOS)).tracking).toBe(false);

  const dump = [
    "  declared permissions:",
    "    com.example.chat.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION: prot=signature",
    "  requested permissions:",
    "    android.permission.INTERNET",
    "    android.permission.CAMERA",
    "    android.permission.POST_NOTIFICATIONS: restricted=false",
    "  runtime permissions:",
    "    android.permission.CAMERA: granted=false, flags=[ USER_SET]",
    "    android.permission.POST_NOTIFICATIONS: granted=true, flags=[ ]",
  ];
  answering([["dumpsys package", `printf '%s\\n' ${dump.map((line) => `'${line}'`).join(" ")}`]]);
  const android = await declaredPermissions(EMULATOR);
  expect([...android.permissions].sort()).toEqual(["camera", "notifications"]);
  expect(android.tracking).toBe(false);

  answering([["get_app_container", "exit 1"]]);
  expect(await declaredPermissions(IOS)).toEqual({
    permissions: [],
    tracking: false,
    unreadable: true,
  });
});

it("the app's bundler port is reported only when it differs", async () => {
  const noApp = { kind: "no-app" as const };
  const container: Answer = ["get_app_container", `echo '/apps/Chat.app'`];
  const saved = (location: string): Answer => ["RCT_jsLocation", `echo '${location}'`];
  const unsaved: Answer = ["RCT_jsLocation", "exit 1"];
  const mapped = (mapping: string): Answer => ["reverse --list", `echo 'UsbFfs ${mapping}'`];
  const ios = (port: number) => ({ platform: "ios", port, udid: "SIM-1", appId: APP });
  const android = (port: number) => ({ platform: "android", port, serial: "R58M123" });

  const rows: Array<[string, SceneTarget, Answer[], number, object | undefined]> = [
    ["iOS with no saved location asks 8081", IOS, [container, unsaved], 8089, ios(8081)],
    ["iOS asking the port used", IOS, [container, unsaved], 8081, undefined],
    ["iOS with a saved location", IOS, [container, saved("localhost:8089")], 8081, ios(8089)],
    ["iOS saved with a bare host", IOS, [container, saved("localhost")], 8089, ios(8081)],
    [
      "iOS with a development launcher",
      IOS,
      [container, ["plutil -p", `echo '"CFBundleURLSchemes" => [ 0 => "exp+chat" ]'`], unsaved],
      8089,
      undefined,
    ],
    [
      "an Android phone with 8081 mapped",
      PHONE,
      [mapped("tcp:8081 tcp:8089")],
      8081,
      android(8089),
    ],
    [
      "an Android phone with another port mapped",
      PHONE,
      [mapped("tcp:8089 tcp:8089")],
      8089,
      android(8081),
    ],
    [
      "an Android app with a development launcher",
      PHONE,
      [["dumpsys package", `echo 'expo.modules.devlauncher exp+chat'`]],
      8089,
      undefined,
    ],
    ["an emulator asks the machine itself", EMULATOR, [], 8089, undefined],
    ["a phone that will not list mappings", PHONE, [["reverse --list", "exit 1"]], 8089, undefined],
    ["a device tool that fails", IOS, [["get_app_container", "exit 1"]], 8089, undefined],
  ];
  for (const [row, target, answers, used, appAsks] of rows) {
    answering(answers);
    expect(await withPortTheAppAsks(noApp, used, target), row).toEqual(
      appAsks ? { ...noApp, appAsks } : noApp,
    );
  }

  answering([container, saved("localhost:8089")]);
  expect(await appBundlerPort(IOS)).toEqual(ios(8089));
  // An ending that found an app, or a capture with no phone, reads nothing.
  answering([]);
  const noBundler = { kind: "no-bundler" as const };
  expect(await withPortTheAppAsks(noBundler, 8081, IOS)).toEqual(noBundler);
  expect(await withPortTheAppAsks(noApp, 8089, { cause: "no-phone", found: [] })).toEqual(noApp);
  expect(commands()).toEqual([]);

  // With no phone handed in, the one that is running is read.
  plug({ simulator: true, appOn: ["ios"], answers: [saved("localhost:8089")] });
  expect(await withPortTheAppAsks(noApp, 8081)).toEqual({ ...noApp, appAsks: ios(8089) });
});

it("the phone side uploaded names no source and no secret", () => {
  for (const [name, app] of [
    ["android", { packageName: APP }],
    ["ios", { bundleIdentifier: APP }],
  ] as const) {
    const phoneSide = buildPhoneSide({
      platform: name,
      appIdentity: APP,
      coreSource: "var core = 1;",
    });

    // Only these keys exist: nothing else can carry app source, a secret or a native library.
    expect(phoneSide).toStrictEqual({
      version: PHONE_SIDE_VERSION,
      platform: name,
      app,
      core: { fileName: "sherlo-core.js", source: "var core = 1;" },
    });
    expect(JSON.stringify(phoneSide)).not.toMatch(/linkedModules|autolinkedModules/);
  }
});
