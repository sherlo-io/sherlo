/**
 * What the tool makes of a phone's screen: when it has sat still, what is on it, and how a screen
 * that scrolls is put into one picture. The phone is a fake `adb`, the clock is stopped, and every
 * picture is built in memory.
 */
import { PNG } from "pngjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openOutsideWorld } from "../../__tests__/outsideWorld";
import {
  endingOfStillScreen,
  lookAtScreen,
  shootScrollParts,
  shootWholeScroll,
  STILL_LIMIT,
  stitchScrollParts,
  waitForStillScreen,
  type ScrollApp,
} from "..";

const ANDROID = { platform: "android", serial: "emulator-5554" } as const;

let world: Awaited<ReturnType<typeof openOutsideWorld>>;

beforeEach(async () => {
  world = await openOutsideWorld();
});

afterEach(async () => {
  await world.close();
});

const nodeOf = (attributes: Record<string, string>) =>
  `<node ${Object.entries({
    class: "android.widget.TextView",
    package: "com.example.chat",
    ...attributes,
  })
    .map(([name, value]) => `${name}="${value}"`)
    .join(" ")} />`;
const dumpOf = (...nodes: string[]) => `<hierarchy rotation="0">${nodes.join("")}</hierarchy>`;
const text = (words: string) => nodeOf({ text: words });
const spinner = nodeOf({ class: "android.widget.ProgressBar" });

/** From now on the phone's screen dumps as this. */
const shows = (dump: string) => world.programs.on("adb", { stdout: dump });

/** Waits for a still screen, moving the stopped clock a second each time the wait sleeps. */
async function watch({
  eachSecond = () => {},
  bundleLoaded,
  giveUpAt = 30,
}: {
  eachSecond?: (second: number) => void;
  bundleLoaded?: () => Promise<boolean>;
  giveUpAt?: number;
} = {}) {
  world.clock.freeze("2026-11-01T09:00:00.000Z");
  const stop = new AbortController();
  let ended = false;
  const waiting = waitForStillScreen(ANDROID, STILL_LIMIT, stop.signal, bundleLoaded).finally(
    () => (ended = true),
  );
  for (let second = 1; !ended; second++) {
    while (!ended && vi.getTimerCount() === 0) {
      await new Promise((turned) => setImmediate(turned));
    }
    if (ended) break;
    eachSecond(second);
    if (second > giveUpAt) stop.abort();
    await world.clock.advance(1000);
  }
  return waiting;
}

describe("a screen that sits still", () => {
  it("a screen is still only after matching frames", async () => {
    shows(dumpOf(text("Login")));
    expect(await watch()).toMatchObject({ afterMs: 10_000, look: { words: ["Login"] } });

    // One that changes starts its wait again from the change.
    shows(dumpOf(text("Splash")));
    const changed = await watch({
      eachSecond: (second) => second === 2 && shows(dumpOf(text("Login"))),
    });
    // One second of the first screen, then ten of the second.
    expect(changed?.afterMs).toBe(11_000);
    expect(changed?.look.words).toEqual(["Login"]);

    // One that never stops changing is never still.
    const moving = await watch({
      eachSecond: (second) => shows(dumpOf(text(`Frame ${second}`))),
      giveUpAt: 12,
    });
    expect(moving).toBeUndefined();
  });

  it("a progress indicator gets the longer limit", async () => {
    shows(dumpOf(text("Loading"), spinner));

    expect((await watch())?.afterMs).toBe(20_000);
  });

  it("a look that fails is tried again", async () => {
    shows("ERROR: could not get idle state.");

    const still = await watch({
      eachSecond: (second) => second === 3 && shows(dumpOf(text("Login"))),
    });

    expect(still?.look.words).toEqual(["Login"]);
  });

  it("the wait starts only once the app has loaded its code", async () => {
    shows(dumpOf(text("Loading from the bundler")));
    let loaded = false;

    const still = await watch({
      eachSecond: (second) => (loaded = second >= 5),
      bundleLoaded: async () => loaded,
    });

    // The four seconds of the bundler's own screen are not counted against the app.
    expect(still?.afterMs).toBe(10_000);
    expect(Date.now() - new Date("2026-11-01T09:00:00.000Z").getTime()).toBeGreaterThanOrEqual(
      14_000,
    );
  });

  it("an iOS simulator is not asked", async () => {
    const iPhone = { platform: "ios", udid: "SIM-1" } as const;

    expect(
      await waitForStillScreen(iPhone, STILL_LIMIT, new AbortController().signal),
    ).toBeUndefined();
    expect(await lookAtScreen(iPhone)).toBeUndefined();
    expect(world.programs.calls()).toEqual([]);
  });

  it.each([
    ["blank", dumpOf(nodeOf({ class: "android.view.ViewGroup" })), "blank", ["a blank screen"]],
    [
      "covered by a permission dialog",
      dumpOf(
        nodeOf({
          text: "Allow Chat to access your location?",
          package: "com.google.android.permissioncontroller",
        }),
      ),
      "covered",
      ["the location permission dialog"],
    ],
    [
      "drawn",
      dumpOf(text("Login"), text("Email"), text("Password"), text("Next")),
      "on-another-screen",
      ["Login", "Email", "Password"],
    ],
  ])("blank and covered screens are told apart from a drawn one: %s", async (_, dump, kind, on) => {
    shows(dump);

    const look = (await lookAtScreen(ANDROID))!;
    const ending = endingOfStillScreen("chat--open", { afterMs: 10_000, look });

    expect(ending.stop?.kind).toBe(kind);
    expect(ending.stayedOn).toEqual(on);
    expect(ending.permission).toBe(kind === "covered" ? "location" : undefined);
    expect(world.programs.calls("adb")[0].args.join(" ")).toBe(
      "-s emulator-5554 shell uiautomator dump /dev/tty",
    );
  });
});

const WIDTH = 4;
const SCREEN = 100;

/** A picture whose every row is its own colour, so a repeated or missing row shows. */
function pictureOfRows(rows: number[]): Buffer {
  const png = new PNG({ width: WIDTH, height: rows.length });
  rows.forEach((row, y) => {
    for (let x = 0; x < WIDTH; x++) {
      const at = (y * WIDTH + x) * 4;
      png.data[at] = row % 256;
      png.data[at + 1] = Math.floor(row / 256);
      png.data[at + 3] = 255;
    }
  });
  return PNG.sync.write(png);
}

/** The row numbers of a picture, read back from its colours. */
function rowsOf(picture: Buffer): number[] {
  const png = PNG.sync.read(picture);
  const at = (y: number) => y * WIDTH * 4;
  return Array.from({ length: png.height }, (_, y) => png.data[at(y)] + 256 * png.data[at(y) + 1]);
}

const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);

/** A scene `pageHeight` rows tall; after the first take, a shot lands `drift` rows off. */
function scene(pageHeight: number | undefined, drift = 0) {
  let position = 0;
  let shots = 0;
  const asked: number[] = [];
  const app: ScrollApp = {
    isScrollable: async () => ({ scrollable: pageHeight !== undefined }),
    scrollTo: async (index, offset) => {
      asked.push(index * offset);
      const bottom = (pageHeight ?? SCREEN) - SCREEN;
      position = Math.min(index * offset, bottom);
      return { reachedBottom: position === bottom, appliedOffsetPx: position };
    },
  };
  const shoot = async () => {
    const from = position + (shots++ >= 5 ? drift : 0);
    return pictureOfRows(range(from, from + SCREEN));
  };
  return { app, asked, shoot, settleMs: 0 };
}

describe("a screen that scrolls", () => {
  it.each([
    ["a page three screens tall", 300, 0, range(0, 300), undefined],
    ["a page that does not scroll", undefined, 0, range(0, SCREEN), undefined],
    ["takes that differ", 300, 7, range(0, SCREEN), "takes-differ"],
  ])(
    "scroll parts cover the list with no row repeated or missing: %s",
    async (_, pageHeight, drift, rows, firstScreenOnly) => {
      const whole = await shootWholeScroll(scene(pageHeight, drift));

      expect(rowsOf(whole.picture)).toEqual(rows);
      expect(whole.firstScreenOnly).toBe(firstScreenOnly);
    },
  );

  it("is moved half a screen at a time, and given up on when it stops moving", async () => {
    const page = scene(300);
    await shootScrollParts(page);
    expect(page.asked).toEqual([50, 100, 150, 200]);

    const stuck = scene(300);
    let asks = 0;
    stuck.app.scrollTo = async () => {
      asks++;
      return { reachedBottom: false, appliedOffsetPx: 0 };
    };
    await shootScrollParts(stuck);
    expect(asks).toBe(3);
  });

  it("keeps a pinned header and footer once", () => {
    // Rows 1000+ are pinned above the scrolling area, rows 2000+ below it.
    const screen = (offset: number) =>
      pictureOfRows([
        ...range(1000, 1020),
        ...range(20 + offset, 80 + offset),
        ...range(2000, 2020),
      ]);

    const joined = stitchScrollParts(
      [0, 30, 60].map((offset, index) => ({ png: screen(offset), offset, index })),
      { x: 0, y: 20, width: WIDTH, height: 60 },
    );

    expect(rowsOf(joined)).toEqual([...range(1000, 1020), ...range(20, 140), ...range(2000, 2020)]);
  });
});
