/**
 * A scene run: the app is started fresh on one scene, and the tool says what came of it. The
 * bundler is a real server on a free port, the app is a pretend one, and the phone tools are
 * answered in the test's own process, which records what they were told.
 */
import fs from "fs";
import * as http from "http";
import type { AddressInfo } from "net";
import { PNG } from "pngjs";
import WebSocket, { WebSocketServer } from "ws";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  attach,
  BUNDLER_STAMP,
  LINE_PATH,
  PROTOCOL_VERSION,
} from "../../../../react-native-storybook/metro/sherloLine";
import type { WebSocketServerClass } from "../../../../react-native-storybook/metro/sherloLine";
import { openOutsideWorld } from "../../__tests__/outsideWorld";
import { fakePhoneTools, type ToolCall, type ToolSays } from "../../__tests__/phoneTools";
import heardByTheServer from "./support/heardByTheServer";
import {
  captureLiveScene,
  launchFresh,
  pointAndroidAppAtBundler,
  pointIosAppAtBundler,
  relaunchWithNoScene,
  STABILIZATION_SETTINGS,
} from "..";

vi.mock("child_process", async (load) =>
  (await import("../../__tests__/phoneTools")).withPhoneTools(load),
);

const SCENE = "chat--conversation";
const APP = "com.example.chat";
const ANDROID = {
  device: { platform: "android", serial: "emulator-5554" },
  app: { id: APP },
} as const;
const IPHONE = { device: { platform: "ios", udid: "SIM-1" }, app: { id: APP } } as const;
const LAUNCHER = `priority=0 preferredOrder=0 match=0x108000\n${APP}/.ChatActivity\n`;
const RECORD = {
  kind: "scene",
  sceneId: SCENE,
  bootMs: 1800,
  reached: { route: ["ChatStack", "Chat"], ms: 900 },
  settled: { ms: 1500, frames: 6 },
  tree: { primitive: "RCTView", components: [], children: [] },
};
/** A question the pretend bundler hears and never answers. */
const SILENCE = Symbol("silence");

/** How long a signal is waited for: a test's own time limit. */
const PATIENCE = { interval: 10, timeout: 5000 };

let world: Awaited<ReturnType<typeof openOutsideWorld>>;
let platform: PropertyDescriptor;
const closers: (() => unknown)[] = [];

beforeEach(async () => {
  world = await openOutsideWorld();
  platform = Object.getOwnPropertyDescriptor(process, "platform")!;
  Object.defineProperty(process, "platform", { value: "darwin" });
  phoneCalls.length = 0;
  rules.length = 0;
  fakePhoneTools(phoneCalls, answer);
  onPhone("adb", { stdout: "" });
  onPhone("adb", { argsInclude: ["resolve-activity"], stdout: LAUNCHER });
  onPhone("xcrun", { stdout: "" });
});

afterEach(async () => {
  while (closers.length) await closers.pop()!();
  Object.defineProperty(process, "platform", platform);
  await world.close();
});

async function listen(server: http.Server, sockets: () => WebSocketServer): Promise<number> {
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  closers.push(
    () =>
      new Promise<void>((closed) => {
        sockets().clients.forEach((client) => client.terminate());
        (server as { closeAllConnections?: () => void }).closeAllConnections?.();
        server.close(() => closed());
      }),
  );
  return (server.address() as AddressInfo).port;
}

const answersTheLine = () =>
  http.createServer((request, response) => {
    response.writeHead(request.url === LINE_PATH ? 200 : 404, {
      "Content-Type": "application/json",
    });
    response.end(JSON.stringify({ protocolVersion: PROTOCOL_VERSION }));
  });

type Question = { action: string; sceneId?: string; ask?: any };

/** A bundler that answers each question as `say` decides, or breaks the socket on the capture. */
async function pretendBundler(say: (question: Question) => unknown, closeWith?: number) {
  const server = answersTheLine();
  const sockets = new WebSocketServer({ server, path: LINE_PATH });
  const heard: Question[] = [];
  sockets.on("connection", (socket) =>
    socket.on("message", (data) => {
      const { askId, ...question } = JSON.parse(data.toString());
      if (closeWith && question.action === "captureStory") return socket.close(closeWith);
      heard.push(question);
      const reply = say(question);
      if (reply !== SILENCE) socket.send(JSON.stringify({ action: "reply", askId, reply }));
    }),
  );
  return { port: await listen(server, () => sockets), heard };
}

/** A bundler with the SDK's own line on it. */
async function realBundler() {
  const server = answersTheLine();
  const lines: WebSocketServer[] = [];
  class RememberedLine extends WebSocketServer {
    constructor(...args: ConstructorParameters<typeof WebSocketServer>) {
      super(...args);
      lines.push(this);
    }
  }
  attach(server, RememberedLine as unknown as WebSocketServerClass);
  return listen(server, () => lines[0]);
}

type Instruction = Record<string, unknown>;

/** An app on the line, which says hello and hands every instruction it gets to `told`. */
async function connectApp(port: number, told: (instruction: Instruction) => void) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}${LINE_PATH}`);
  closers.push(() => socket.terminate());
  socket.on("message", (data) => {
    const { action, ...instruction } = JSON.parse(data.toString());
    if (action === "captureInstruction") told(instruction);
  });
  await new Promise((opened) => socket.once("open", opened));
  const say = (message: object) => socket.send(JSON.stringify(message));
  say({
    action: "hello",
    protocolVersion: PROTOCOL_VERSION,
    nativeVersion: "test",
    jsVersion: null,
  });
  return {
    say,
    /** Resolves once the server has heard everything this app said. */
    heard: () => heardByTheServer(socket),
    wait(answer: unknown = null, { mode = "testing", ...stamp }: Instruction = {}) {
      // An app that carries no stamp says none.
      const codeStamp = "codeStamp" in stamp ? stamp.codeStamp : BUNDLER_STAMP;
      say({
        action: "waitForACapture",
        mode,
        stories: [SCENE],
        scenes: [SCENE],
        answer,
        codeStamp,
      });
    },
  };
}

/** Every phone tool call so far, in order. */
const phoneCalls: string[] = [];
const ran = () => phoneCalls;

/** What a phone tool says, and the picture it saves at the path after `screenshot`. */
type Rule = { argsInclude?: string[]; stdout?: string; picture?: Buffer };
const rules: (Rule & { tool: string })[] = [];
/** The latest rule that fits a call answers it. */
const onPhone = (tool: "adb" | "xcrun", rule: Rule) => rules.unshift({ tool, ...rule });

function answer({ line, args }: ToolCall): ToolSays {
  const rule = rules.find(
    ({ tool, argsInclude = [] }) =>
      line.startsWith(`${tool} `) && argsInclude.every((part) => args.join(" ").includes(part)),
  );
  if (!rule) return { stderr: `no answer for ${line}`, code: 127 };
  if (rule.picture) fs.writeFileSync(args[args.indexOf("screenshot") + 1], rule.picture);
  return rule.stdout ?? "";
}

/** Resolves once a phone tool was told something holding `words`. */
async function untilTold(words: string) {
  await expect.poll(() => ran().some((command) => command.includes(words)), PATIENCE).toBe(true);
}

/**
 * Moves the stopped clock on a step at a time until `running` ends, leaving the fake programs and
 * the sockets real time to answer between steps.
 */
async function drive<Value>(running: Promise<Value>, stepMs: number): Promise<Value> {
  let ended = false;
  const markEnded = () => (ended = true);
  running.then(markEnded, markEnded);
  const step = async () => {
    if (vi.getTimerCount() > 0) await world.clock.advance(stepMs);
    return ended;
  };
  await expect.poll(step, { interval: 15, timeout: PATIENCE.timeout }).toBe(true);
  return running;
}

const run = (port: number, target: Parameters<typeof captureLiveScene>[0]["target"] = ANDROID) =>
  captureLiveScene({ sceneId: SCENE, port, settings: STABILIZATION_SETTINGS, target });

describe("a scene run", () => {
  it("an app that cannot take a scene is reloaded into testing", async () => {
    // Stopped before any app says hello: a hello is told from the launch after it by its time.
    world.clock.freeze("2026-11-01T09:00:00.000Z");
    const port = await realBundler();
    // The app an earlier capture started: stopped, with its socket not closed yet.
    const leftover = await connectApp(port, (instruction) => {
      if (instruction.sceneId) leftover.wait({ ...RECORD, bootMs: 99999 });
    });
    leftover.wait();
    await leftover.heard();

    const told: Instruction[] = [];
    await world.clock.advance(1000);
    const running = run(port);
    await untilTold("am start");
    const app = await connectApp(port, (instruction) => {
      told.push(instruction);
      if (instruction.restartIntoTesting) {
        app.say({ action: "JS_EVAL_COMPLETE" });
        app.wait();
      } else if (instruction.sceneId) app.wait(RECORD);
    });
    app.wait(null, { mode: "default" });
    await app.heard();
    leftover.wait();
    await leftover.heard();

    expect(await drive(running, 1000)).toMatchObject({
      kind: "scene",
      sceneId: SCENE,
      bootMs: RECORD.bootMs,
    });
    expect(told.slice(0, 2)).toEqual([
      { restartIntoTesting: true, storyId: SCENE },
      { sceneId: SCENE, settings: STABILIZATION_SETTINGS },
    ]);
  });

  it("an app running old code or without launch code is told how to fix it", async () => {
    world.clock.freeze("2026-11-01T09:00:00.000Z");
    for (const [codeStamp, why, advice] of [
      ["an-earlier-bundler", "old-code", "shake the phone and choose Reload"],
      [null, "no-launch-code", "withStorybook"],
    ] as const) {
      const port = await realBundler();
      const told: Instruction[] = [];
      const starts = () => ran().filter((command) => command.includes("am start")).length;
      const before = starts();
      const running = run(port);
      await expect.poll(starts, PATIENCE).toBeGreaterThan(before);
      const app = await connectApp(port, (instruction) => told.push(instruction));
      app.wait(null, { codeStamp: codeStamp ?? undefined });

      const ending = await drive(running, 1000);
      expect(ending).toMatchObject({ kind: "no-app", why });
      expect((ending as { detail?: string }).detail).toContain(advice);
      // The app is let go with an empty instruction, never handed the scene.
      expect(told).toEqual([{}]);
    }
  });

  it("it says why there is no app", async () => {
    const quiet = await pretendBundler(() => ({ kind: "no-app" }));
    const found = [{ platform: "ios" as const, appId: APP, hasApp: false }];
    for (const cause of ["no-phone", "several-phones", "no-app-id"] as const) {
      expect(await run(quiet.port, { cause, found })).toEqual({
        kind: "no-app",
        why: cause,
        found,
      });
    }
    expect(quiet.heard).toEqual([]);

    const broken = await pretendBundler(() => ({ kind: "no-app" }), 4001);
    expect(await run(broken.port)).toEqual({
      kind: "no-app",
      why: "line-broke",
      detail: "the socket closed with code 4001",
    });

    world.clock.freeze("2026-11-01T09:00:00.000Z");
    expect(await drive(run(quiet.port), 10_000)).toEqual({
      kind: "no-app",
      why: "never-said-hello",
    });

    // The app took the scene and nothing ever came back.
    for (const [restarts, ending] of [
      [0, { kind: "no-app", why: "gave-up-waiting" }],
      [3, { kind: "restarted-mid-capture", sceneId: SCENE, restarts: 3 }],
    ] as const) {
      const silent = await pretendBundler((question) =>
        question.action === "readLogLines" ? { lines: [], restarts } : SILENCE,
      );
      const running = run(silent.port, IPHONE);
      const asked = () => silent.heard.some(({ action }) => action === "captureStory");
      await expect.poll(asked, PATIENCE).toBe(true);
      await world.clock.advance(130_000);

      expect(await running).toEqual(ending);
    }
  });

  it("a scene that is never ready says what was on screen", async () => {
    const node = (attributes: Record<string, string>) =>
      `<node ${Object.entries({ class: "android.widget.TextView", package: APP, ...attributes })
        .map(([name, value]) => `${name}="${value}"`)
        .join(" ")} />`;
    const dialog = "com.google.android.permissioncontroller";
    const screens = [
      [[node({ class: "android.view.View" })], { kind: "blank" }, 10_000],
      [
        [
          node({ package: dialog, text: "Allow Chat to take pictures and record video?" }),
          node({ package: dialog, text: "Camera" }),
        ],
        { kind: "covered" },
        undefined,
      ],
      [[node({ text: "Sign in" })], { kind: "on-another-screen" }, 10_000],
      // A spinner says a request is still pending.
      [
        [node({ text: "Loading" }), node({ class: "android.widget.ProgressBar" })],
        { kind: "on-another-screen" },
        20_000,
      ],
    ] as const;

    world.clock.freeze("2026-11-01T09:00:00.000Z");
    for (const [nodes, stop, waitMs] of screens) {
      onPhone("adb", {
        argsInclude: ["uiautomator"],
        stdout: `<hierarchy rotation="0">${nodes.join("")}</hierarchy>`,
      });
      // The app logs its first line once it is asked for the scene, and nothing after.
      let lines: string[] = [];
      const bundler = await pretendBundler((question) => {
        if (question.action === "captureStory") lines = ["the app is up"];
        return question.action === "readLogLines" ? { lines: lines.splice(0) } : SILENCE;
      });
      const startedAt = Date.now();

      const ending = await drive(run(bundler.port), 2500);

      expect(ending).toMatchObject({ kind: "never-reached", stop, logs: ["the app is up"] });
      const waited = Date.now() - startedAt;
      if (waitMs) {
        expect(waited).toBeGreaterThanOrEqual(waitMs);
      } else {
        expect(ending).toMatchObject({ permission: "camera" });
      }
    }
  });

  it("the whole scrolled screen is saved", async () => {
    // A page 150 rows tall on a screen of 100, each row its own colour.
    const show = (top: number) => {
      const png = new PNG({ width: 2, height: 100 });
      for (let y = 0; y < 100; y++) {
        for (let x = 0; x < 2; x++) png.data.set([top + y, 0, 0, 255], (y * 2 + x) * 4);
      }
      onPhone("xcrun", { argsInclude: ["screenshot"], picture: PNG.sync.write(png) });
    };
    show(0);
    const bundler = await pretendBundler((question) => {
      if (question.action === "readLogLines") return { lines: [] };
      if (question.action !== "askTheApp") return RECORD;
      if (question.ask.action === "is-scrollable") {
        return { kind: "answered", answer: { scrollable: true } };
      }
      const top = Math.min(question.ask.index * question.ask.offset, 50);
      show(top);
      return { kind: "answered", answer: { reachedBottom: top === 50, appliedOffsetPx: top } };
    });

    // The waits for the page to settle pass on the stopped clock.
    world.clock.freeze("2026-11-01T09:00:00.000Z");
    const running = captureLiveScene({
      sceneId: SCENE,
      port: bundler.port,
      settings: STABILIZATION_SETTINGS,
      target: IPHONE,
      wholeScroll: true,
    });
    const ending = await drive(running, 500);

    const joined = PNG.sync.read((ending as { scroll: { picture: Buffer } }).scroll.picture);
    expect(joined.height).toBe(150);
    expect(Array.from({ length: 150 }, (_, y) => joined.data[y * 2 * 4])).toEqual(
      Array.from({ length: 150 }, (_, y) => y),
    );
  });
});

describe("starting the app on a scene", () => {
  /** A port with nothing on it. */
  async function freePort() {
    const server = http.createServer();
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const { port } = server.address() as AddressInfo;
    await new Promise((closed) => server.close(closed));
    return port;
  }

  it("the scene is launched with its arguments on both platforms", async () => {
    const port = await freePort();

    await launchFresh(IPHONE, SCENE, port);
    await launchFresh(ANDROID, SCENE, port);
    expect(ran().join("\n")).not.toContain("sherloDiscover");

    await launchFresh(IPHONE, SCENE, port, true);
    await launchFresh(ANDROID, SCENE, port, true);

    const start = `adb -s emulator-5554 shell am start -n ${APP}/.ChatActivity -a android.intent.action.MAIN -c android.intent.category.LAUNCHER --es sherloCapture ${SCENE}`;
    expect(ran()).toEqual(
      expect.arrayContaining([
        `xcrun simctl terminate SIM-1 ${APP}`,
        `xcrun simctl launch SIM-1 ${APP} -sherloCapture ${SCENE}`,
        `xcrun simctl launch SIM-1 ${APP} -sherloCapture ${SCENE} -sherloDiscover YES`,
        start,
        `${start} --ez sherloDiscover true`,
        `adb -s emulator-5554 reverse tcp:${port} tcp:${port}`,
      ]),
    );

    onPhone("adb", { argsInclude: ["resolve-activity"], stdout: "No activity found" });
    await expect(launchFresh(ANDROID, SCENE, port)).rejects.toThrow("No activity found");
    const { output } = await world.run(() => relaunchWithNoScene(ANDROID, port));
    expect(output).toContain(
      "Sherlo could not start the app again after the scene (No activity found). Start it by hand before you capture a story.",
    );
  });

  it("a refused Android launch is reported", async () => {
    onPhone("adb", {
      argsInclude: ["start"],
      stdout: "Error: Activity class does not exist.\n",
    });

    await expect(launchFresh(ANDROID, SCENE, await freePort())).rejects.toThrow(
      "Error: Activity class does not exist.",
    );
  });

  it("a development launcher gets its link only when it can use it", async () => {
    const port = await freePort();
    const link = `exp+chat://expo-development-client/?url=${encodeURIComponent(
      `http://localhost:${port}`,
    )}`;
    const launches = async () => {
      const before = ran().length;
      await launchFresh(IPHONE, SCENE, port);
      await launchFresh(ANDROID, SCENE, port);
      return ran().slice(before).join("\n");
    };
    onPhone("xcrun", { argsInclude: ["get_app_container"], stdout: "/apps/Chat.app\n" });

    // No scheme registered: a plain start, told where the bundler is.
    const plain = await launches();
    expect(plain).not.toContain("expo-development-client");
    expect(plain).toContain(`defaults write ${APP} RCT_jsLocation localhost:${port}`);
    expect(plain).toContain(`${APP}_preferences.xml`);

    onPhone("xcrun", { argsInclude: ["plutil"], stdout: '"exp+chat"\n' });
    onPhone("adb", { argsInclude: ["dumpsys"], stdout: 'Scheme: "exp+chat"\n' });
    const noLauncherOnAndroid = await launches();
    expect(noLauncherOnAndroid).toContain(`--initialUrl ${link}`);
    expect(noLauncherOnAndroid).not.toContain("android.intent.action.VIEW");

    onPhone("adb", {
      argsInclude: ["dumpsys"],
      stdout: 'expo.modules.devlauncher Scheme: "exp+chat"\n',
    });
    await launchFresh(ANDROID, SCENE, port);
    expect(ran().join("\n")).toContain(`-a android.intent.action.VIEW -d '${link}'`);

    // On 8081 a plain app already asks the right place, so nothing is written for it.
    const written: string[][] = [];
    const record = async (_tool: string, args: string[]) => String(written.push(args));
    await pointIosAppAtBundler(record, "SIM-1", APP, 8081);
    await pointAndroidAppAtBundler((...args) => record("adb", args), APP, 8081);
    expect(written).toEqual([]);
  });

  it("a clean start switches the dev menu button off", async () => {
    const port = await freePort();
    onPhone("xcrun", { argsInclude: ["get_app_container"], stdout: "/apps/Chat.app\n" });
    onPhone("xcrun", { argsInclude: ["plutil"], stdout: '"exp+chat"\n' });
    onPhone("adb", {
      argsInclude: ["dumpsys"],
      stdout: 'expo.modules.devlauncher Scheme: "exp+chat"\n',
    });

    await launchFresh(IPHONE, SCENE, port);
    await launchFresh(ANDROID, SCENE, port);

    const commands = ran();
    for (const setting of [
      "EXDevMenuIsOnboardingFinished -bool YES",
      "EXDevMenuShowsAtLaunch -bool NO",
      "EXDevMenuShowFloatingActionButton -bool NO",
    ]) {
      expect(commands).toContain(`xcrun simctl spawn SIM-1 defaults write ${APP} ${setting}`);
    }
    const written = commands.find((command) =>
      command.includes("expo.modules.devmenu.sharedpreferences.xml"),
    )!;
    const xml = Buffer.from(/echo (\S+) \| base64 -d/.exec(written)![1], "base64").toString();
    expect(xml).toContain('<boolean name="isOnboardingFinished" value="true" />');
    expect(xml).toContain('<boolean name="showsAtLaunch" value="false" />');
    expect(xml).toContain('<boolean name="showFab" value="false" />');
    // Written while the app is stopped, before it starts.
    expect(commands.indexOf(written)).toBeGreaterThan(
      commands.findIndex((command) => command.includes("am force-stop")),
    );
    expect(commands.indexOf(written)).toBeLessThan(
      commands.findIndex((command) => command.includes("am start")),
    );
  });
});
