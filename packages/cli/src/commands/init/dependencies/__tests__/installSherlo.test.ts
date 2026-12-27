/**
 * THE SHERLO SDK INSTALL: what `sherlo init` asks the app's package manager for, what it says it
 * did, and what a person reads when the manager fails.
 *
 * The code runs for real against the faked outside world (`src/__tests__/outsideWorld`): the
 * package manager is a fake program that writes into node_modules what a case says it installed.
 */
import fs from "fs";
import { afterAll, afterEach, beforeEach, expect, it } from "vitest";
import { openOutsideWorld, type OutsideWorld } from "../../../../__tests__/outsideWorld";
import type { ProjectFiles } from "../../../../__tests__/outsideWorld/project";
import { installWorkstation, liveWorkstation } from "../../../../seams";
import { removeRunLogFolder } from "../../../../seams/__tests__/support/removeRunLogFolder";
import { sherloSdk } from "../../steps";

const SDK = "@sherlo/react-native-storybook";
const SDK_FOLDER = `node_modules/${SDK}/package.json`;

let world: OutsideWorld;
let restoreWorkstation: (() => void) | undefined;
/** Setup keeps one log folder for the whole run, so it is removed once all cases are done. */
let logFile: string | undefined;

beforeEach(async () => {
  world = await openOutsideWorld();
  runningAs("3.0.1");
});
afterEach(async () => {
  restoreWorkstation?.();
  await world.close();
});
afterAll(() => removeRunLogFolder(logFile));

it.each([
  {
    case: "no SDK yet: it is installed and the version is named",
    app: {},
    installs: "3.0.1",
    asked: [`i ${SDK}@^3`],
    says: /Installed Sherlo +3\.0\.1$/m,
  },
  {
    case: "the day the tool's version comes out, the older version that was installed is named",
    app: {},
    installs: "3.0.0",
    asked: [`i ${SDK}@^3`],
    says: /Installed Sherlo +3\.0\.0$/m,
  },
  {
    case: "the SDK at the tool's own version: nothing is installed",
    app: { declared: "3.0.1", installed: "3.0.1" },
    installs: "3.0.1",
    asked: [],
    says: /Installed Sherlo +3\.0\.1 +\(already done\)/,
  },
  {
    case: "the SDK at another version: it is updated",
    app: { declared: "2.0.2", installed: "2.0.2" },
    installs: "3.0.1",
    asked: [`i ${SDK}@^3`],
    says: /Updated Sherlo +3\.0\.1$/m,
  },
  {
    case: "a rerun where the manager keeps the version it installed before",
    app: { declared: "^3", installed: "3.0.0" },
    installs: "3.0.0",
    asked: [`i ${SDK}@^3`],
    says: /Installed Sherlo +3\.0\.0 +\(already done\)/,
  },
  {
    case: "an install that leaves no node_modules names the range asked for",
    app: {},
    installs: undefined,
    asked: [`i ${SDK}@^3`],
    says: /Installed Sherlo +\^3$/m,
  },
])(
  "what is installed depends on the SDK already there: $case",
  async ({ app, installs, asked, says }) => {
    const { declared, installed } = app as { declared?: string; installed?: string };
    npmApp({
      ...(declared && {
        "package.json": { name: "my-app", devDependencies: { [SDK]: declared } },
      }),
      ...(installed && { [SDK_FOLDER]: { name: SDK, version: installed } }),
    });
    world.programs.on("npm", {
      writes: installs
        ? [{ path: SDK_FOLDER, content: JSON.stringify({ name: SDK, version: installs }) }]
        : [],
    });

    const run = await world.run(sherloSdk);

    expect(run.error).toBeUndefined();
    expect(world.programs.calls("npm").map((call) => call.args.join(" "))).toEqual(asked);
    expect(run.output).toMatch(says);
  },
);

it.each([
  { tool: "npm", version: "3.0.1", command: `i ${SDK}@^3` },
  { tool: "npm", version: "12.4.0", command: `i ${SDK}@^12` },
  // A `^` range never matches a prerelease, so a prerelease asks for itself.
  { tool: "npm", version: "3.1.0-beta.2", command: `i ${SDK}@3.1.0-beta.2` },
  { tool: "yarn@berry", version: "3.0.1", command: `add ${SDK}@^3 --json` },
  { tool: "yarn", version: "3.0.1", command: `add ${SDK}@^3` },
])(
  'the version asked for: setup $version under $tool runs "$command"',
  async ({ tool, version, command }) => {
    runningAs(version);
    const lockFiles: Record<string, ProjectFiles> = {
      npm: { "package-lock.json": "{}" },
      yarn: { "yarn.lock": "# yarn lockfile v1\n" },
      "yarn@berry": { "yarn.lock": "__metadata:\n  version: 8\n" },
    };
    world.project(lockFiles[tool]);
    const program = tool === "npm" ? "npm" : "yarn";
    world.programs.on(program);

    const run = await world.run(sherloSdk);

    expect(run.error).toBeUndefined();
    expect(world.programs.calls(program).map((call) => call.args.join(" "))).toEqual([command]);
  },
);

const warnings = Array.from({ length: 30 }, (_, index) => `npm warn deprecated tool-${index}`);
const unmarkedLines = Array.from({ length: 40 }, (_, index) => `line ${index + 1}`);

it.each([
  {
    case: "the lines the manager marks as errors",
    printed: [
      ...warnings,
      "npm error code E404",
      "npm error 404 Not Found - GET https://registry.npmjs.org/@sherlo%2freact-native-storybook",
      "npm warn a late warning",
    ],
    shown: ["npm error code E404", "npm error 404 Not Found"],
    hidden: ["npm warn deprecated tool-0\n"],
  },
  {
    case: "its last 20 lines when none is marked",
    printed: unmarkedLines,
    shown: ["line 21\n", "line 40\n"],
    hidden: ["line 20\n"],
  },
])(
  "a failed install shows the error and logs the whole output: $case",
  async ({ printed, shown, hidden }) => {
    npmApp();
    world.programs.on("npm", { stderr: `${printed.join("\n")}\n`, code: 1 });

    const run = await world.run(sherloSdk);

    const message = run.error!.message;
    logFile = /Full output: (\S+)/.exec(message)![1];
    expect(message).toContain("Sherlo couldn't be installed");
    for (const line of shown) expect(message).toContain(line);
    for (const line of hidden) expect(message).not.toContain(line);
    expect(message).toContain(`npm i ${SDK}@^3`);
    expect(fs.readFileSync(logFile, "utf8")).toBe(`$ npm i ${SDK}@^3\n\n${printed.join("\n")}\n`);
  },
);

/** What npm 10.4 and newer prints when it cannot meet a peer; older npm writes `npm ERR!`. */
function peerConflict(peer: string, range: string, from: string, prefix = "npm error"): string {
  return [
    `${prefix} code ERESOLVE`,
    `${prefix} ERESOLVE could not resolve`,
    `${prefix} Could not resolve dependency:`,
    `${prefix} ${peer}@"${range}" from ${from}`,
    `${prefix}   @storybook/react-native@"10.6.1" from the root project`,
    "",
  ].join("\n");
}

const SAFE_AREA = peerConflict(
  "peer react-native-safe-area-context",
  "5.8.0",
  "@storybook/react-native@10.6.1",
);
const REANIMATED_OLD_NPM = peerConflict(
  "peerOptional react-native-reanimated",
  "4.5.1",
  "@storybook/react-native@10.5.2",
  "npm ERR!",
);

it.each([
  { storybook: "10.5.2", printed: REANIMATED_OLD_NPM, pinned: true },
  { storybook: "10.6.0", printed: SAFE_AREA, pinned: true },
  { storybook: "10.6.1", printed: SAFE_AREA, pinned: true },
  { storybook: "10.6.1-canary.3", printed: SAFE_AREA, pinned: true },
  { storybook: "10.5.1", printed: SAFE_AREA, pinned: false },
  { storybook: "10.6.2", printed: SAFE_AREA, pinned: false },
  { storybook: "11.5.2", printed: SAFE_AREA, pinned: false },
  { storybook: "10.6", printed: SAFE_AREA, pinned: false },
  {
    storybook: "10.6.1",
    printed: peerConflict("peer react-native-reanimated", "^3.16.0", "some-carousel@2.0.0"),
    pinned: false,
  },
  {
    storybook: "10.6.1",
    printed: peerConflict("peer @types/react", "^18", "storybook@10.6.0"),
    pinned: false,
  },
])(
  "the advice fits the kind of failure: Storybook $storybook, pinned peers $pinned",
  async ({ storybook, printed, pinned }) => {
    npmApp({
      "package.json": {
        name: "my-app",
        dependencies: { "@storybook/react-native": `^${storybook}` },
      },
      "node_modules/@storybook/react-native/package.json": {
        name: "@storybook/react-native",
        version: storybook,
      },
    });
    world.programs.on("npm", { stderr: printed, code: 1 });

    const run = await world.run(sherloSdk);

    const message = run.error!.message;
    logFile = /Full output: (\S+)/.exec(message)?.[1] ?? logFile;
    if (pinned) {
      expect(message).toContain(
        `Storybook ${storybook} demands exact versions of react-native-safe-area-context and react-native-reanimated`,
      );
      expect(message).toContain("Upgrade Storybook:");
      expect(message).toContain("npm i @storybook/react-native@^10 storybook@^10");
      expect(message).not.toContain(`npm i ${SDK}`);
    } else {
      expect(message).toContain("Sherlo couldn't be installed");
      expect(message).toContain(`npm i ${SDK}@^3`);
    }
  },
);

/** The tool as released at this version: its own version decides what it asks the manager for. */
function runningAs(version: string): void {
  restoreWorkstation?.();
  restoreWorkstation = installWorkstation({ ...liveWorkstation, sherloVersion: () => version });
}

/** An app npm installs into, told by its lockfile. */
function npmApp(files: ProjectFiles = {}): void {
  world.project({ "package-lock.json": "{}", ...files });
}
