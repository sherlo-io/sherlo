/**
 * THE WAIT AGAINST A SERVICE THAT MISBEHAVES: hangs, fails, refuses or answers late, and what the
 * person waiting sees of it.
 *
 * The wait runs for real against the faked outside world, with its clock moved by the test.
 */
import { PROJECT_API_TOKEN_LENGTH } from "@sherlo/shared";
import { afterEach, beforeEach, expect, it, type Mock } from "vitest";
import { openOutsideWorld, type OutsideWorld } from "../../__tests__/outsideWorld";
import { closeTheRun, waitForTest } from "../../commands/test";
import view from "../../commands/view";

const API_TOKEN = "s".repeat(PROJECT_API_TOKEN_LENGTH);
const TOKEN = `${API_TOKEN}tm0000017`;
const GREEN = {
  runStatus: "finished",
  viewStatusesCount: { approved: 0, noChanges: 5, reported: 0, unreviewed: 0 },
};
const RUNNING = { runStatus: "inProgress" };

let world: OutsideWorld;

beforeEach(async () => {
  world = await openOutsideWorld();
  world.clock.freeze("2026-01-15T12:00:00Z");
});
afterEach(() => world.close());

type WaitParams = Partial<Parameters<typeof waitForTest>[0]>;

async function wait(params: WaitParams = {}) {
  const run = await world.run(() =>
    world.clock.passUntil(
      waitForTest({
        token: TOKEN,
        buildIndex: 1,
        projectIndex: 7,
        teamId: "tm000001",
        ...params,
      }),
    ),
  );
  expect(run.error).toBeUndefined();
  return { code: run.value!.exitCode, output: run.output };
}

/** `npx sherlo view 1 --wait` in a project of its own, on a project token. */
async function viewAndWait(options: { json?: boolean; waitTimeout?: string } = {}) {
  world.project({ "sherlo.config.json": { devices: [{ id: "pixel.7", osVersion: "14" }] } });
  process.env.SHERLO_TOKEN = TOKEN;
  const stdout: string[] = [];
  const run = await world.run(async () => {
    const written = [console.log as Mock, process.stdout.write as unknown as Mock];
    try {
      await world.clock.passUntil(view("1", { wait: true, ...options } as never));
    } finally {
      stdout.push(...written.flatMap((spy) => spy.mock.calls.map((call) => String(call[0]))));
    }
  });
  expect(run.error).toBeUndefined();
  return { code: run.exitCode, output: run.output, stdout: stdout.join("") };
}

it("the deadline exits 3 even when a read hangs", async () => {
  world.service.route("POST", "/graphql", () => new Promise(() => {}));

  const ended = await wait({ waitTimeoutMinutes: 1 });

  expect(ended.code).toBe(3);
  expect(ended.output).not.toContain("All stories passed");
  // The link was printed when the test started; the wait's ending does not print it again.
  expect(ended.output).not.toContain("app.sherlo.io");
});

it("passing errors are retried and a refusal stops", async () => {
  const replies = [
    // The first read's connection is dropped before this reply can leave.
    { body: {} },
    { status: 500 },
    "never",
    { body: { data: { getBuildStatus: null } } },
  ];
  let reads = 0;
  const authorizations: unknown[] = [];
  world.service.route("POST", "/graphql", ({ headers }) => {
    authorizations.push(headers.authorization);
    const reply = replies[reads++];
    if (reply === "never") return new Promise(() => {});
    return (
      (reply as { status?: number; body?: object }) ?? { body: { data: { getBuildStatus: GREEN } } }
    );
  });
  world.service.server.prependOnceListener("request", (request) => request.socket.destroy());

  const retried = await wait({ waitTimeoutMinutes: 5 });

  expect(retried.code).toBe(0);
  expect(reads).toBeGreaterThan(replies.length);
  expect(String(authorizations[0])).toContain(API_TOKEN);

  const disabled = { data: null, errors: [{ errorType: "AccountDisabled", message: "disabled" }] };
  const refusals: [string, { status?: number; body?: object }, boolean, string][] = [
    ["a refused token", { status: 401 }, false, "Authentication failed"],
    ["a refused saved login", { status: 403 }, true, "sherlo login"],
    [
      "a disabled account",
      { body: disabled },
      false,
      "Your Sherlo account is disabled. Contact us at contact@sherlo.io.",
    ],
  ];

  for (const [name, refusal, fromSavedLogin, said] of refusals) {
    let asked = 0;
    world.service.route("POST", "/graphql", () => {
      asked++;
      return refusal;
    });

    const stopped = await wait({ fromSavedLogin });

    expect.soft(stopped.code, name).toBe(2);
    expect.soft(stopped.output, name).toContain(said);
    expect.soft(asked, name).toBe(1);
  }
});

it("the default wait grows with the pictures", async () => {
  world.service.answer("getBuildStatus", GREEN);
  const rows: [string, WaitParams, number][] = [
    ["no plan", {}, 45],
    ["a small plan", { picturesPlanned: 100 }, 45],
    ["ten seconds a picture", { picturesPlanned: 420 }, 70],
    ["--wait-timeout wins", { picturesPlanned: 420, waitTimeoutMinutes: 20 }, 20],
  ];

  for (const [name, params, minutes] of rows) {
    expect.soft((await wait(params)).output, name).toContain(`(up to ${minutes} min)`);
  }

  const unusable = await viewAndWait({ waitTimeout: "soon" });
  expect(unusable.output).toContain('Invalid --wait-timeout "soon"; using the default wait.');
  expect(unusable.output).toContain("(up to 45 min)");
});

it("an unreadable bypass reason keeps the run green", async () => {
  world.service.refuse("getBuildStatus", { errorType: "Unauthorized", message: "expired" });

  const run = await world.run(() =>
    world.clock.passUntil(
      closeTheRun({
        commandParams: {
          credential: {
            kind: "projectToken",
            token: TOKEN,
            teamId: "tm000001",
            projectIndex: 7,
          },
          wait: false,
        } as never,
        buildIndex: 1,
        url: "https://app.sherlo.io/build?b=1",
        serverBypassed: true,
        platformRows: [],
      }),
    ),
  );

  expect(run.error).toBeUndefined();
  expect(run.exitCode).toBe(0);
  expect(run.output).toContain("https://app.sherlo.io/build?b=1");
});

it("Ctrl-C ends the wait", async () => {
  const listenersBefore = process.listenerCount("SIGINT");
  world.service.answer("getBuildStatus", () => {
    process.emit("SIGINT", "SIGINT");
    return RUNNING;
  });

  const ended = await wait();

  expect(ended.code).toBe(130);
  expect(ended.output).not.toContain("app.sherlo.io");
  expect(process.listenerCount("SIGINT")).toBe(listenersBefore);
});

it("a terminal shows the status and the time it has run", async () => {
  world.terminal({ isTTY: true, columns: 120 });
  process.env.TERM = "xterm-256color";
  const reads = [{ runStatus: "queued" }, RUNNING, RUNNING];
  world.service.answer("getBuildStatus", () => reads.shift() ?? GREEN);

  const ended = await wait();

  expect(ended.output).toContain("Queued, 0s");
  expect(ended.output).toContain("Running, 15s");
  expect(ended.output).toContain("Running, 30s");
});

it("a JSON wait keeps stdout clean", async () => {
  const reads = [RUNNING];
  world.service.answer("getBuildStatus", () => reads.shift() ?? GREEN);

  const piped = await viewAndWait({ json: true });
  expect(piped.code).toBe(0);
  expect(JSON.parse(piped.output)).toMatchObject({ runStatus: "finished" });

  // stderr is a terminal and stdout is not: progress shows there, and stdout stays the record.
  world.terminal({ isTTY: true, columns: 120 });
  Object.defineProperty(process.stdout, "isTTY", { value: false, configurable: true });
  process.env.TERM = "xterm-256color";
  reads.push(RUNNING);

  const watched = await viewAndWait({ json: true });
  expect(watched.output).toContain("Waiting for Test 1");
  expect(JSON.parse(watched.stdout)).toMatchObject({ runStatus: "finished" });

  world.terminal({ isTTY: false });
  world.service.route("POST", "/graphql", ({ body }) =>
    reads.shift()
      ? { body: { data: { getBuildStatus: RUNNING } } }
      : { status: String(body).includes("getBuildStatus") ? 401 : 500 },
  );
  reads.push(RUNNING);

  const refused = await viewAndWait({ json: true });
  expect(refused.code).toBe(2);
  expect(refused.stdout).toBe("");
  expect(refused.output.match(/Authentication failed/g)).toHaveLength(1);
});
