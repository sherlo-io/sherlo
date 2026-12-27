/**
 * WHAT A FOLDED SCREEN CAN BE TRUSTED FOR. `sherlo pose` folds every value that differs between two
 * runs to a placeholder, and `sherlo mask` folds a real run's screen the same way, so the two can be
 * compared. What a scenario chose on purpose stays on the screen as it was written.
 */
import fs from "fs";
import path from "path";
import { describe, expect, it, vi } from "vitest";
import { version as cliVersion } from "../../../../package.json";
import cli from "../../..";
import {
  CLASSES_THE_TOOL_FOLDS,
  POSES_ROOT,
  applyMasks,
  catalogue,
  maskScreen,
  readPoseDocument,
} from "..";

const ESC = String.fromCharCode(27);
const bold = (text: string): string => `${ESC}[1m${text}${ESC}[22m`;
const dim = (text: string): string => `${ESC}[2m${text}${ESC}[22m`;
const cyan = (text: string): string => `${ESC}[36m${text}${ESC}[39m`;
const green = (text: string): string => `${ESC}[32m${text}${ESC}[39m`;
const withoutColour = (text: string): string =>
  text.replace(new RegExp(`${ESC}\\[[0-9;?]*[A-Za-z]`, "g"), "");
const lines = (...all: string[]): string => all.join("\n");

const major = cliVersion.split(".")[0];
const SDK = "@sherlo/react-native-storybook";

/** A run of a CLI built as this version, not as the one in package.json. */
const ALPHA = { sherloVersion: "3.0.0-alpha.0" };

/** A committed screen of a waited push, and the pose that rendered it. */
const WAITED_PUSH = path.join(POSES_ROOT, "test", "push-android-wait-names-the-screens");

/** One run said twice: as a pose renders it, and as a live run prints it. */
const POSED_RUN = lines(
  "Test 4 will run on 1 device (1 Android)",
  "➜  uploading build... (48.12 MB)",
  "✔  reusing unchanged build (Test 1, 7 minutes ago)",
  `base-fingerprint=${"a0".repeat(32)}`,
  "🔗 https://app.sherlo.io/build?t=tm000001&p=7&b=4",
  "Waiting for the test to finish (up to 45 min)...",
  "   🟢 Finished",
  "",
  "✅ All stories passed - no visual changes require review.",
);
const LIVE_RUN = lines(
  "Test 4 will run on 1 device (1 Android)",
  "➜  uploading build... (51.7 MB)",
  "✔  reusing unchanged build (Test 1, 3 hours ago)",
  `base-fingerprint=${"b3".repeat(32)}`,
  "🔗 https://app.test.sherlo.io/build?t=tm913377&p=7&b=91",
  "Waiting for the test to finish (up to 45 min)...",
  "   🟡 Queued",
  "   🔵 Running",
  "   still running... (5m elapsed)",
  "   Network error, retrying... (socket hang up)",
  "   🟢 Finished",
  "",
  "[Sherlo] TurboSnap: 14 of 61 stories reachable from the changed files",
  `✅ All stories passed - no visual changes require review.${ESC}[?25h`,
);

const waited = (...progress: string[]): string =>
  lines(
    "Waiting for Test 1 to finish (up to 45 min)...",
    ...progress,
    "            ✔ Finished in 1m 34s",
  );

const testRows = ["Test 1      Started", "Sanity/Hello (1 story)"];
const simOpening = lines(
  "Testing your app...",
  "",
  bold(""),
  bold("🧪 Sim mode: testing the declared world (/tmp/project/sim-world)..."),
  bold(""),
  cyan(""),
  cyan("⬆️  Uploading android sim world + manifest..."),
  ...testRows,
);
const bundleOpening = (result: string): string =>
  lines(
    "Testing your app...",
    "",
    "🤖 Android  Bundling the JavaScript...",
    `🤖 Android  ${green("✔")} ${result}`,
    "",
    ...testRows,
  );
const bothPlatforms = lines(
  "Testing your app...",
  "",
  "🤖 Android  Bundling the JavaScript...",
  "🤖 Android  ✔ Reused",
  "🍎 iOS      Bundling the JavaScript...",
  "🍎 iOS      ✔ Bundled",
  "",
  ...testRows,
);

/** What a run prints, each way it may print it, and what all of them fold to. */
const CHANGES_BETWEEN_RUNS: Array<{ printed: string[]; folded: string }> = [
  // Addresses.
  {
    printed: [
      "🔗 https://app.sherlo.io/build?t=tm000001&p=7&b=4",
      "🔗 https://app.test.sherlo.io/build?t=tm913377&p=7&b=91",
    ],
    folded: "🔗 https://<WEB_APP_HOST>/build?t=<TEAM_ID>&p=7&b=<BUILD_ID>",
  },
  {
    printed: [
      "https://app.sherlo.io/project?t=tm000001&p=7",
      "http://localhost:3000/project?t=tm913377&p=7",
    ],
    folded: "https://<WEB_APP_HOST>/project?t=<TEAM_ID>&p=7",
  },
  {
    printed: [
      "https://app.sherlo.io/cli-login/lg7Qm2Xa",
      "https://app.test.sherlo.io/cli-login/8f2c1a9e-4b7d-4e0a-9c1f-2d3e4f5a6b7c",
      "http://localhost:3000/cli-login/abc123",
    ],
    folded: "<LOGIN_LINK>",
  },
  // Sizes, durations and measurements.
  {
    printed: ["uploading build... (48.12 MB)", "uploading build... (912.40 KB)"],
    folded: "uploading build... (<FILE_SIZE>)",
  },
  {
    printed: ["(Test 1, 7 minutes ago)", "(Test 1, 3 hours ago)"],
    folded: "(Test 1, <TIME_AGO>)",
  },
  {
    printed: ["   settled in 2.3s over 4 frames", "   settled in 1.4s over 4 frames"],
    folded: "   settled in <SETTLE_TIME> over 4 frames",
  },
  {
    printed: ["   captured in 3 screenfuls - the story scrolls past the first"],
    folded: "   captured in <SCREEN_COUNT> screenfuls - the story scrolls past the first",
  },
  {
    printed: ["     <ScrollView> (360 x 800)", "     <ScrollView> (328 x 16)"],
    folded: "     <ScrollView> (<VIEW_SIZE>)",
  },
  // Ids, and places in the code.
  {
    printed: [`base-fingerprint=${"a0".repeat(32)}`, `base-fingerprint=${"b3".repeat(32)}`],
    folded: "base-fingerprint=<FINGERPRINT>",
  },
  {
    printed: ['"sha": "4f3a9c1d2e5b6a7c8d9e0f1a2b3c4d5e6f7a8b9c",'],
    folded: '"sha": "<COMMIT_SHA>",',
  },
  { printed: ['"branch": "e2e/1758700000000-ab12/dev",'], folded: '"branch": "e2e/<run>/dev",' },
  {
    printed: [lines("teamId=tm913377", "projectIndex=12")],
    folded: lines("teamId=<TEAM_ID>", "projectIndex=12"),
  },
  {
    printed: [`Added project ${bold("oGl_kc-A/1")} to sherlo.config.json`],
    folded: `Added project ${bold("<TEAM_ID>/1")} to sherlo.config.json`,
  },
  {
    printed: ["(in cli/dist/index.js:96393:27)", "(in cli/dist/index.js:12:3)"],
    folded: "(in <SOURCE_LOCATION>)",
  },
  // Build steps: the progress of a wait, and a native build a push was handed.
  {
    printed: [waited(), waited("   Queued", "   Running"), waited("   🟢 Finished")],
    folded: lines(
      "Waiting for Test 1 to finish (up to 45 min)...",
      "   <build progress masked>",
      "            ✔ Finished in <BUILD_DURATION>",
    ),
  },
  {
    printed: ["--android-path /tmp/x/app.apk and app.apk"],
    folded: "--android-path <SHERLO_ANDROID_BUILD_PATH> and <SHERLO_ANDROID_BUILD_FILE_NAME>",
  },
  {
    printed: ["/tmp/x/app.tar.gz in /Applications/Xcode.app"],
    folded: "<SHERLO_IOS_BUILD_PATH> in /Applications/Xcode.app",
  },
  // Bundle steps: a sim run and either platform's bundling read as one step.
  {
    printed: [
      simOpening,
      bundleOpening("Reused"),
      bundleOpening("Reused from Test 1"),
      bundleOpening("Bundled"),
      bothPlatforms,
    ],
    folded: lines("Testing your app...", "", "<APP_BUNDLE_STEP>", ...testRows),
  },
  // Versions.
  {
    printed: ["  Sherlo CLI: 3.0.0\n  Operating system: Darwin 25.5.0"],
    folded: "  Sherlo CLI: <SHERLO_VERSION>\n  Operating system: <OPERATING_SYSTEM>",
  },
  {
    printed: [lines("  Sherlo SDK: 3.0.0-alpha.0", "  React Native: 0.88.1", "  Expo: 58.0.26")],
    folded: lines(
      "  Sherlo SDK: <SHERLO_VERSION>",
      "  React Native: <REACT_NATIVE_VERSION>",
      "  Expo: <EXPO_VERSION>",
    ),
  },
  {
    printed: [`✔ Installed Sherlo       ${cliVersion}`],
    folded: "✔ Installed Sherlo       <SHERLO_VERSION>",
  },
  {
    printed: [`✔ Updated Sherlo         ${cliVersion}`],
    folded: "✔ Updated Sherlo         <SHERLO_VERSION>",
  },
  {
    printed: [
      `  yarn add ${SDK}@${cliVersion}`,
      `  yarn add ${SDK}@^${major}`,
      `  yarn add ${SDK}@file:/tmp/sdk.tgz`,
    ],
    folded: `  yarn add ${SDK}@<SHERLO_VERSION>`,
  },
  // Bun and Yarn 1 quote the range apart from the package.
  {
    printed: [`error: No version matching "^${major}" found for specifier "${SDK}"`],
    folded: `error: No version matching "<SHERLO_VERSION>" found for specifier "${SDK}"`,
  },
  {
    printed: [`error Couldn't find any versions for "${SDK}" that matches "^${major}"`],
    folded: `error Couldn't find any versions for "${SDK}" that matches "<SHERLO_VERSION>"`,
  },
];

describe("the values a screen hides, and the values it shows", () => {
  it("what changes between runs folds to a placeholder", async () => {
    for (const { printed, folded } of CHANGES_BETWEEN_RUNS) {
      for (const screen of printed) expect(maskScreen(screen, {})).toBe(folded);
      expect(maskScreen(folded, {})).toBe(folded);
    }
    expect(maskScreen("✔ Installed Sherlo 3.0.0-alpha.0-local.1472cf5", ALPHA)).toBe(
      "✔ Installed Sherlo <SHERLO_VERSION>",
    );

    // A whole run, live and posed, folds to one screen, and a committed screen stays as it is.
    expect(maskScreen(LIVE_RUN, {})).toBe(maskScreen(POSED_RUN, {}));
    const committed = fs.readFileSync(`${WAITED_PUSH}.txt`, "utf8");
    expect(maskScreen(committed, {})).toBe(committed);

    // `sherlo mask` folds what it reads on stdin as `sherlo pose` folds its own screen.
    const scenario = readPoseDocument(fs.readFileSync(`${WAITED_PUSH}.pose.json`, "utf8"));
    expect(await runMask(LIVE_RUN)).toBe(
      applyMasks(LIVE_RUN, scenario, { root: "", configPath: "" }),
    );

    // A live run has a project folder and a config file of its own, told to it as flags.
    const root = "/tmp/a-live-run-12345";
    const configPath = `${root}/sherlo.config.json`;
    const flags = ["--project-root", root, "--config-path", configPath];
    expect(
      await runMask(
        lines(`✔ Created: ${configPath}`, `ERROR: nothing at ${root}/builds`),
        ...flags,
      ),
    ).toBe(lines("✔ Created: <SHERLO_CONFIG_PATH>", "ERROR: nothing at <APP_FOLDER>/builds"));
  });

  it("a token or credential is folded anywhere", () => {
    const projectToken = "posetokenposetokenposetokenpose1tm0000017";
    const personalToken = "sht_apersonaltokennobodyshouldeversee";
    const headerValue = "YTp2ZXJ5LXNlY3JldC12YWx1ZQ";
    const session = "sgh_eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhYmNkZWZnaCJ9.c2lnbmF0dXJlMTIz";

    const folded = maskScreen(
      lines(
        `$ sherlo test --token ${projectToken}`,
        // An older version's screen may still show this flag.
        `$ sherlo team list --personal-token ${personalToken}`,
        `  "token": "${projectToken}",`,
        `🔗 https://app.sherlo.io/build?t=${personalToken}&p=7&b=4`,
        `Authorization: Basic ${headerValue}`,
        `session ${session} opened`,
        `the key ${personalToken} is on file`,
        "run `npx sherlo init --token <token>` or add it",
      ),
      {},
    );

    expect(folded).toBe(
      lines(
        "$ sherlo test --token <TOKEN>",
        "$ sherlo team list --personal-token <TOKEN>",
        '  "token": "<TOKEN>",',
        "🔗 https://<WEB_APP_HOST>/build?t=<TEAM_ID>&p=7&b=<BUILD_ID>",
        "Authorization: Basic <TOKEN>",
        "session <TOKEN> opened",
        "the key <TOKEN> is on file",
        "run `npx sherlo init --token <TOKEN>` or add it",
      ),
    );
  });

  it("a value the picture must show is never folded", () => {
    const declared = maskScreen(
      lines(
        "Test 4      ✔ Started: all 5 stories on 1 device (Pixel 7)",
        "Waiting for the test to finish (up to 45 min)...",
        "   Finished",
        "",
        "⚠️ 1 story needs review",
        "Storefront/ProductCard - Default   changed",
        "3 more stories need no review.",
        '    "branch": "feature/checkout",',
        "[exit 1]",
      ),
      {},
    );
    for (const said of [
      "Test 4      ✔ Started: all 5 stories on 1 device (Pixel 7)",
      "(up to 45 min)",
      "Storefront/ProductCard - Default   changed",
      "3 more stories need no review.",
      '"branch": "feature/checkout",',
      "[exit 1]",
    ]) {
      expect(declared).toContain(said);
    }

    // The versions of the app, a version a refusal names and the oldest supported one.
    const shown = lines(
      `✔ Checked the app        ${dim("Expo 58, React Native 0.88, Storybook 10.6")}`,
      `✔ Installed Storybook    ${dim("10.7.2")}`,
      `✔ Installed Sherlo       ${dim("2.9.9")}`,
      "  Storybook: not known",
      "ERROR: Storybook 8.6.4 is too old: Sherlo needs 9.0.0 or newer",
      "ERROR: Expo SDK 54 is too old: Sherlo needs Expo SDK 55 or newer",
      "  npx expo install expo@^55.0.0",
      "  yarn add react-native@0.82.0",
      `  yarn add ${SDK}`,
      `error Couldn't find any versions for "left-pad" that matches "^${major}"`,
      "Compared abc/1 with the last build",
      "abc123 is no team",
    );
    expect(maskScreen(shown, {})).toBe(shown);

    // Only the CLI's own locally built version reads as the Sherlo version.
    for (const other of [
      "3.0.0-alpha.0-local.1472cf",
      "3x0.0-alpha.0-local.1472cf5",
      "2.9.0-local.1472cf5",
    ]) {
      const installed = `✔ Installed Sherlo ${other}`;
      expect(maskScreen(installed, ALPHA)).toBe(installed);
    }

    // A pose that states its CLI version shows the range its picture was written with.
    const releaseDay = lines(`✔ Installed Sherlo       ${dim("v3.0.0")}`, `  yarn add ${SDK}@^3`);
    expect(maskScreen(releaseDay, { sherloVersion: "3.0.1" })).toBe(releaseDay);

    // A team the run knew is folded wherever it shows; without that knowledge it stays.
    const team = lines("✔ Created team Storefront (tm000001)", "  --project tm000001/3");
    expect(maskScreen(team, { teamIds: ["tm000001"] })).toBe(
      lines("✔ Created team Storefront (<TEAM_ID>)", "  --project <TEAM_ID>/3"),
    );
    expect(maskScreen(team, {})).toBe(team);
  });

  it("folds the signed-in address, and keeps the Storybook version, team, project and device literal", () => {
    const screen = lines(
      "✔ Installed Storybook    10.7.2",
      "ERROR: anna@example.com can't create projects in Storefront",
      "✔ Using team    Storefront",
      "✔ Created project    Acme Shop",
      "✔ Devices    Pixel 7 (Android 14)",
      "➜ Email: contact@sherlo.io",
    );

    expect(maskScreen(screen, { signedInAddresses: ["anna@example.com"] })).toBe(
      screen.replace("anna@example.com", "<USER_EMAIL>"),
    );
  });

  it("keeps an address the run was not signed in as", () => {
    const typed = "Invited piotr@example.com to Storefront";

    expect(maskScreen(typed, { signedInAddresses: ["anna@example.com"] })).toBe(typed);
  });

  it("colour and redraws are read as the screen showed them", () => {
    // Each value sits right after a colour switch, which is where the tool prints them.
    const painted = lines(
      `✔  reusing unchanged build (Test 1, ${ESC}[34m1 minute ago${ESC}[39m)`,
      `➜  uploading build... (${dim("48.12 MB")})`,
      green("4f3a9c1d2e5b6a7c8d9e0f1a2b3c4d5e6f7a8b9c"),
      green(`base-fingerprint=${"a0".repeat(32)}`),
      green("teamId=tm913377"),
      green("projectIndex=12"),
      `Using the project from your token: ${bold("tm000001/4")}`,
      `  ${cyan("https://app.sherlo.io/cli-login/lg7Qm2Xa")}`,
      `  ${cyan("https://app.sherlo.io/project?t=tm000001&p=7")}`,
      dim("(in cli/dist/index.js:96393:27)"),
    );
    const folded = lines(
      `✔  reusing unchanged build (Test 1, ${ESC}[34m<TIME_AGO>${ESC}[39m)`,
      `➜  uploading build... (${dim("<FILE_SIZE>")})`,
      green("<COMMIT_SHA>"),
      green("base-fingerprint=<FINGERPRINT>"),
      green("teamId=<TEAM_ID>"),
      green("projectIndex=12"),
      `Using the project from your token: ${bold("<TEAM_ID>/4")}`,
      `  ${cyan("<LOGIN_LINK>")}`,
      `  ${cyan("https://<WEB_APP_HOST>/project?t=<TEAM_ID>&p=7")}`,
      dim("(in <SOURCE_LOCATION>)"),
    );
    expect(maskScreen(painted, {})).toBe(folded);
    expect(maskScreen(withoutColour(painted), {})).toBe(withoutColour(folded));

    // A spinner that succeeded leaves the line it succeeded into, however many frames it drew.
    const frame = (dots: string): string => `${ESC}[1G${dots} Installing Sherlo${ESC}[1G${ESC}[0K`;
    const spun = (...frames: string[]): string =>
      `${ESC}[?25l${frames.map(frame).join("")}${ESC}[?25h✔ Installed Sherlo${ESC}[?25h`;
    expect(maskScreen(spun("⠋"), {})).toBe("✔ Installed Sherlo");
    expect(maskScreen(spun("⠋", "⠙", "⠹"), {})).toBe("✔ Installed Sherlo");

    // A spinner still drawing when the run stops keeps the one row the terminal shows.
    const waiting = "⠋ Waiting for you to click Authorize...";
    const still = `Opening your browser\n\n${ESC}[?25l${ESC}[1G${ESC}[1G${waiting}`;
    const redrawn = still + `${ESC}[1G${ESC}[0K${waiting}`.repeat(3);
    expect(maskScreen(still, {})).toBe(`Opening your browser\n\n${waiting}`);
    expect(maskScreen(redrawn, {})).toBe(`Opening your browser\n\n${waiting}`);

    // A move to the first column draws nothing of its own.
    expect(maskScreen(`ok\n${ESC}[1G${ESC}[1G${waiting}\n${ESC}[1Gnext`, {})).toBe(
      `ok\n${waiting}\nnext`,
    );
  });

  it("a pose mask that repeats a built-in one is refused", () => {
    const repeated = catalogue().flatMap(({ name, posePath }) =>
      Object.keys(readPoseDocument(fs.readFileSync(posePath, "utf8")).masks)
        .filter((placeholder) => CLASSES_THE_TOOL_FOLDS.includes(placeholder))
        .map((placeholder) => `${name} - ${placeholder}`),
    );

    expect(
      repeated,
      "these poses name a placeholder the tool already folds by shape. `masks` is for the one " +
        "thing only a scenario knows: a literal the pose itself put on the screen. Drop the entry.",
    ).toEqual([]);
  });
});

/**
 * `sherlo mask` run through the CLI itself, in this process: `screen` on its stdin, and what it
 * printed. Ending the process throws instead, and only what was printed before it counts.
 */
async function runMask(screen: string, ...flags: string[]): Promise<string> {
  const printed: string[] = [];
  let exitCode: number | undefined;
  const realArgv = process.argv;
  const realReadFileSync = fs.readFileSync;
  const write = (into: string[]) => (chunk: unknown, done?: unknown) => {
    if (exitCode === undefined) into.push(String(chunk));
    if (typeof done === "function") done();
    return true;
  };

  process.argv = [realArgv[0], "sherlo", "mask", ...flags];
  vi.stubEnv("SHERLO_DEVTOOLS", "1");
  const spies = [
    vi
      .spyOn(fs, "readFileSync")
      .mockImplementation(((file: unknown, ...rest: unknown[]) =>
        file === 0
          ? screen
          : Reflect.apply(realReadFileSync, fs, [file, ...rest])) as typeof fs.readFileSync),
    vi.spyOn(process.stdout, "write").mockImplementation(write(printed)),
    vi.spyOn(process.stderr, "write").mockImplementation(write([])),
    vi.spyOn(console, "log").mockImplementation(() => {}),
    vi.spyOn(console, "error").mockImplementation(() => {}),
    vi.spyOn(process, "exit").mockImplementation((code) => {
      exitCode ??= Number(code ?? 0);
      // The CLI's catch reports what it cannot handle; an exit is not that.
      throw Object.assign(new Error("exited"), { skipReporting: true });
    }),
  ];

  try {
    await cli().catch(() => {});
  } finally {
    for (const spy of spies) spy.mockRestore();
    process.argv = realArgv;
    vi.unstubAllEnvs();
  }

  expect(exitCode).toBe(0);
  return printed.join("");
}
