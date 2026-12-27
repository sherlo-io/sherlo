/**
 * `sherlo feedback`: what it refuses, what it sends beside a report, and what never leaves the
 * machine.
 */
import { defaultAgents } from "agent-cli-detector";
import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { version as TOOL_VERSION } from "../../../../package.json";
import { openOutsideWorld, type OutsideWorld } from "../../../__tests__/outsideWorld";
import { type ProjectFiles } from "../../../__tests__/outsideWorld/project";
import start from "../../../start";

const PERSONAL_TOKEN = "sht_annatoken0000000000000000000000";
const PROJECT_TOKEN = `${"a".repeat(32)}k3j9x2ab4`;
const DEVICES = [
  { id: "iphone-15", osVersion: "17.0", theme: "light", locale: "en_US", fontScale: "1" },
];
const BUG_REPORT = "## Steps\nran sherlo test\n## Happened\nit crashed\n## Expected\nit passes";

let world: OutsideWorld;
let argv: string[];
let environment: NodeJS.ProcessEnv;

beforeEach(async () => {
  argv = process.argv;
  environment = { ...process.env };
  world = await openOutsideWorld();
  // The machine running this test may itself be inside an agent: start from a bare environment.
  for (const agent of defaultAgents) {
    for (const signal of agent.env ?? []) delete process.env[signal.name];
    for (const name of agent.sessionEnv ?? []) delete process.env[name];
  }
});

afterEach(async () => {
  process.argv = argv;
  await world.close();
  Object.assign(process.env, environment);
});

function project(files: ProjectFiles = {}, report: string = BUG_REPORT): void {
  world.project({ "report.md": report, ...files });
}

function logIn(address: string = world.service.url): void {
  world.savedLogins({ [address]: { token: PERSONAL_TOKEN, email: "anna@example.com" } });
}

function hasSavedLogin(): boolean {
  const kept = path.join(world.home, ".config", "sherlo", "credentials.json");
  return fs.existsSync(kept) && fs.readFileSync(kept, "utf8").includes(PERSONAL_TOKEN);
}

function sherlo(...args: string[]) {
  process.argv = ["node", "sherlo", ...args];
  return world.run(() => start());
}

const send = (...more: string[]) =>
  sherlo("feedback", "--kind", "bug", "--file", "report.md", ...more);

/** What each request the service was sent carried. */
function sentReports() {
  return world.service.requests("sendFeedback").map(({ variables }) => ({
    kind: variables.kind as string,
    report: variables.report as string,
    context: JSON.parse(variables.context as string),
  }));
}

describe("sherlo feedback", () => {
  const file = (kind: string) => ["--kind", kind, "--file", "report.md"];

  it.each([
    {
      why: "a report missing sections its kind needs, every one named at once",
      args: file("bug"),
      report: "## Steps\nran sherlo test",
      says: "a bug report is sent with Steps, Happened and Expected, and this one has no Happened or Expected.",
    },
    {
      why: "a report under 10 characters",
      args: file("other"),
      report: "too short",
      says: "a report is between 10 and 4,000 characters, and this one is 9.",
    },
    {
      why: "a report over 4,000 characters",
      args: file("other"),
      report: "a b ".repeat(1001),
      says: "and this one is 4003.",
    },
    {
      why: "a kind that does not exist",
      args: file("poem"),
      says: '"poem" is not a kind of report. The kinds are bug, missing, unclear and other.',
    },
    {
      why: "no kind",
      args: ["--file", "report.md"],
      says: "the report has no kind. Set one with --kind.",
    },
    {
      why: "words after the command",
      args: [...file("bug"), "it", "crashed"],
      says: "a report is read from a file, not from words",
    },
    {
      why: "no --file",
      args: ["--kind", "bug"],
      says: "npx sherlo feedback --kind bug --file - <<'EOF'",
    },
    {
      why: "--file - with nothing piped in",
      args: ["--kind", "bug", "--file", "-"],
      atATerminal: true,
      says: "nothing was piped in.",
    },
  ])("refuses $why, and sends nothing", async ({ args, report, atATerminal, says }) => {
    project({}, report);
    logIn();
    if (atATerminal) world.terminal({ isTTY: true });

    const { exitCode, output } = await sherlo("feedback", ...args);

    expect(exitCode).not.toBe(0);
    expect(output).toContain("Not sent: ");
    expect(output).toContain(says);
    expect(world.service.requests()).toEqual([]);
  });

  it("takes the word unknown as the answer to a section, and thanks with the reference", async () => {
    project({}, "## Steps\nunknown\n## Happened\nunknown\n## Expected\nunknown");
    logIn();
    world.service.answer("sendFeedback", { reference: "FB-1" });

    const { exitCode, output } = await send();

    expect(exitCode).toBe(0);
    expect(sentReports()).toHaveLength(1);
    expect(output).toContain("Feedback sent - thank you! Reference: FB-1");
    expect(output).toContain("Sent with it:");
    expect(output).toContain("The Sherlo, React Native, Expo and Storybook versions");
    expect(output).toContain("The package manager and the operating system");
    expect(output).toContain("The project and its devices");
  });

  it("sends beside the report only what it lists: no token, login, environment value or agent session", async () => {
    project({
      "sherlo.config.json": { token: PROJECT_TOKEN, devices: DEVICES, android: "app.apk" },
      "package-lock.json": { lockfileVersion: 3 },
      "node_modules/react-native/package.json": { name: "react-native", version: "0.99.1" },
    });
    logIn();
    world.service.answer("sendFeedback", { reference: "FB-1" });
    Object.assign(process.env, {
      CLAUDECODE: "1",
      CLAUDE_CODE_SESSION_ID: "agent-session-4821",
      SOME_SETTING: "environment-value-7734",
    });

    await send();

    const [{ kind, report, context }] = sentReports();
    expect({ kind, report }).toEqual({ kind: "bug", report: BUG_REPORT });
    expect(context).toEqual({
      agent: "Claude Code",
      cliVersion: TOOL_VERSION,
      reactNativeVersion: "0.99.1",
      packageManager: "npm",
      operatingSystem: `${os.type()} ${os.release()}`,
      project: { teamId: "k3j9x2ab", projectIndex: 4 },
      devices: DEVICES,
    });
    const wire = JSON.stringify(world.service.requests()[0].variables);
    for (const kept of [
      PROJECT_TOKEN,
      PERSONAL_TOKEN,
      "environment-value-7734",
      "agent-session-4821",
      "app.apk",
    ]) {
      expect(wire).not.toContain(kept);
    }
  });

  it("after a failed push, sends the error it ended with and the version of the tool", async () => {
    const errorLines = ["✖ Pushing the build failed", "The token was not accepted"];
    project({
      ".sherlo/last-command.json": { command: "test", flags: {}, exitCode: 1, errorLines },
    });
    logIn();
    world.service.answer("sendFeedback", { reference: "FB-1" });

    await send();

    const [{ context }] = sentReports();
    expect(context.lastCommand).toEqual({ command: "test", exitCode: 1, errorLines });
    expect(context.cliVersion).toBe(TOOL_VERSION);
  });

  it("blanks anything shaped like a token or a key, in what it sends and in what a dry run shows", async () => {
    project(
      {
        ".sherlo/last-command.json": {
          command: "test",
          flags: {},
          exitCode: 1,
          errorLines: [`The token ${PERSONAL_TOKEN} was not accepted`],
        },
      },
      `${BUG_REPORT}\nmy token is sht_abcdefghijklmnopqrstuvwx and Authorization: Bearer abcdef0123456789`,
    );
    logIn();
    world.service.answer("sendFeedback", { reference: "FB-1" });

    await send();
    const dryRun = await send("--dry-run");

    const [{ report, context }] = sentReports();
    expect(report).toContain("my token is [blanked] and Authorization: [blanked]");
    expect(context.lastCommand.errorLines).toEqual(["The token [blanked] was not accepted"]);
    expect(dryRun.output).toContain("my token is [blanked] and Authorization: [blanked]");
    expect(dryRun.output).not.toMatch(/abcdef0123456789|annatoken/);
  });

  it("prints the report and everything that would go with it on a dry run, needing no login and sending nothing", async () => {
    project({ "sherlo.config.json": { token: PROJECT_TOKEN, devices: DEVICES } });

    const { exitCode, output } = await send("--dry-run");

    expect(exitCode).toBe(0);
    expect(world.service.requests()).toEqual([]);
    expect(output).toContain("Dry run - nothing was sent. This bug report is what would be sent:");
    expect(output).toContain("  ## Steps");
    expect(output).toContain("Sent with it, tokens and keys blanked out:");
    expect(output).toContain("  Project: team k3j9x2ab, project number 4");
    expect(output).toContain("  Devices: iphone-15");
    expect(output).toMatch(/ {2}Sherlo SDK: .*\n {2}Sherlo CLI: \d/);
    for (const fact of ["React Native", "Expo", "Storybook", "Package manager"]) {
      expect(output).toContain(`  ${fact}: `);
    }
    expect(output).toMatch(/ {2}Operating system: \S+ \d/);
    expect(output).toContain("  AI agent: none");
    expect(output).toContain("  Last command: none recorded");
  });

  it("shows a fact it cannot read as not known", async () => {
    project();

    const { output } = await send("--dry-run");

    expect(output).toContain("  Project: not known");
    expect(output).toContain("  Devices: not known");
    expect(output).toContain("  React Native: not known");
  });

  it.each([
    { agentSets: "GEMINI_CLI", name: "Gemini CLI" },
    { agentSets: "CLAUDECODE", name: "Claude Code" },
  ])("names $name as the writer when the environment has $agentSets", async (agent) => {
    project();
    process.env[agent.agentSets] = "1";

    const { output } = await send("--dry-run");

    expect(output).toContain(`  AI agent: ${agent.name}`);
  });

  it("refuses without a saved login, naming the command that logs in", async () => {
    project();

    const { exitCode, output } = await send();

    expect(exitCode).not.toBe(0);
    expect(output).toContain("this computer has none saved");
    expect(output).toContain("npx sherlo login");
    expect(world.service.requests()).toEqual([]);
  });

  it("asks for the same command again when the service cannot be reached", async () => {
    const nobodyListens = "http://127.0.0.1:1/graphql";
    project();
    logIn(nobodyListens);
    process.env.SHERLO_API_URL = nobodyListens;

    const { exitCode, output } = await send();

    expect(exitCode).not.toBe(0);
    expect(output).toContain("Not sent: Sherlo could not be reached");
    expect(output).toContain("The same command sends the report again");
    expect(output).not.toContain("Feedback sent");
  });

  it.each([
    {
      refusal: "the login itself",
      errorType: "UnauthorizedException",
      says: ["Not sent: Sherlo refused the saved login", "npx sherlo login"],
      keepsTheLogin: false,
    },
    {
      refusal: "a report past the day limit",
      errorType: "FeedbackDayLimitReached",
      says: [
        "one Sherlo login sends at most 20 reports a day",
        "The report can be sent again tomorrow.",
      ],
      keepsTheLogin: true,
    },
    {
      refusal: "a disabled account",
      errorType: "AccountDisabled",
      says: ["Your Sherlo account is disabled. Contact us at contact@sherlo.io."],
      keepsTheLogin: true,
    },
  ])("when the service refuses $refusal, says so", async ({ errorType, says, keepsTheLogin }) => {
    project();
    logIn();
    world.service.refuse("sendFeedback", { errorType, message: errorType });

    const { exitCode, output } = await send();

    expect(exitCode).not.toBe(0);
    for (const words of says) expect(output).toContain(words);
    expect(output).not.toMatch(/could not be reached|sends the report again|Feedback sent/);
    expect(hasSavedLogin()).toBe(keepsTheLogin);
  });
});
