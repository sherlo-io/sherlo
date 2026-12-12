/**
 * Tests for waitForBuildResult - the --wait polling helper.
 *
 * Each exit-code case is covered by mocking the fetch response from the
 * GraphQL endpoint. Timer mocks accelerate the polling loop so tests
 * complete instantly.
 */

import fetch from "node-fetch";
import chalk from "chalk";
import { afterEach, beforeEach, describe, expect, it, vi, Mock } from "vitest";
import waitForBuildResult, { fetchServerBypassReason, waitForTest } from "../waitForBuildResult";
import { fetchBuildStatus } from "../buildStatusRequest";
import { closeTheRun } from "../../commands/test/closeTheRun";
import {
  EXIT_BLOCK,
  EXIT_ERROR,
  EXIT_GREEN,
  EXIT_REVIEW,
  EXIT_SIGINT,
  EXIT_TIMEOUT,
} from "../exitCodes";

chalk.level = 0;

// The token format used throughout: 32-char apiToken + 8-char teamId + projectIndex
const API_TOKEN = "A".repeat(32);
const TEAM_ID = "B".repeat(8);
const PROJECT_INDEX = 42;
const TOKEN = `${API_TOKEN}${TEAM_ID}${PROJECT_INDEX}`;
const BUILD_INDEX = 1;

vi.mock("node-fetch", () => ({
  default: vi.fn(),
}));

const mockFetch = fetch as unknown as Mock;

/**
 * The spinner a wait draws, recorded instead of drawn: every words it showed, in order, and whether
 * it was stopped. Only a terminal asks for one, so a case that wants it makes the run a terminal.
 */
const spinnersDrawn = vi.hoisted(() => [] as { texts: string[]; stopped: boolean }[]);
vi.mock("../spinner", () => ({
  default: (options: { text: string }) => {
    const drawn = { texts: [options.text], stopped: false };
    spinnersDrawn.push(drawn);
    const shown = {
      start: () => shown,
      stop: () => {
        drawn.stopped = true;
      },
      set text(words: string) {
        drawn.texts.push(words);
      },
    };
    return shown;
  },
}));

// Helper: build a minimal GraphQL response body
function buildResponse(
  runStatus: string,
  viewStatusesCount?: { approved: number; noChanges: number; reported: number; unreviewed: number },
  runError?: unknown,
  diffScopeInfo?: {
    capturedSnapshotCount?: number;
    inheritedSnapshotCount?: number;
    platforms?: {
      android?: { reason?: string };
      ios?: { reason?: string };
    };
  },
): { getBuildStatus: Record<string, unknown> } {
  return {
    getBuildStatus: {
      runStatus,
      viewStatusesCount: viewStatusesCount ?? null,
      runError: runError ?? null,
      diffScopeInfo: diffScopeInfo ?? null,
      startedAt: null,
      queuedAt: null,
      finishedAt: null,
    },
  };
}

/** The text between the first `marker` (ending in an opening brace) and its closing brace. */
function blockAfter(text: string, marker: string): string {
  const start = text.indexOf(marker) + marker.length;
  let depth = 1;
  for (let at = start; at < text.length; at++) {
    if (text[at] === "{") depth++;
    if (text[at] === "}") depth--;
    if (depth === 0) return text.slice(start, at);
  }
  return text.slice(start);
}

function mockGraphqlResponse(status: number, data: unknown) {
  mockFetch.mockResolvedValueOnce({
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? "OK" : "Error",
    json: async () => ({ data }),
  });
}

describe("waitForBuildResult exits with the code its build outcome earns", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockFetch.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /* ------------------------------------------------------------------ */
  /* EXIT 0 - GREEN                                                      */
  /* ------------------------------------------------------------------ */

  it("exits 0 (GREEN) when build finishes with no unreviewed and no reported", async () => {
    mockGraphqlResponse(
      200,
      buildResponse("finished", { approved: 5, noChanges: 10, reported: 0, unreviewed: 0 }),
    );

    const promise = waitForBuildResult({
      token: TOKEN,
      buildIndex: BUILD_INDEX,
      projectIndex: PROJECT_INDEX,
      teamId: TEAM_ID,
    });

    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result).toBe(EXIT_GREEN);
  });

  it("exits 0 (GREEN) when viewStatusesCount has no reported/unreviewed (even if nullish)", async () => {
    // simulate a build that finished before view statuses populated
    mockGraphqlResponse(
      200,
      buildResponse("finished", { approved: 0, noChanges: 3, reported: 0, unreviewed: 0 }),
    );

    const promise = waitForBuildResult({
      token: TOKEN,
      buildIndex: BUILD_INDEX,
      projectIndex: PROJECT_INDEX,
      teamId: TEAM_ID,
    });

    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result).toBe(EXIT_GREEN);
  });

  it("keeps polling when finished arrives without viewStatusesCount (counts race), then exits on the counted poll", async () => {
    // `finished` with no counts is a race with the counts not being written
    // yet - defaulting them to 0 would declare a false GREEN, so the poll
    // treats it as not-yet-terminal and the next (counted) poll decides.
    mockGraphqlResponse(200, buildResponse("finished"));
    mockGraphqlResponse(
      200,
      buildResponse("finished", { approved: 0, noChanges: 3, reported: 0, unreviewed: 0 }),
    );

    const promise = waitForBuildResult({
      token: TOKEN,
      buildIndex: BUILD_INDEX,
      projectIndex: PROJECT_INDEX,
      teamId: TEAM_ID,
    });

    await vi.runAllTimersAsync();
    const result = await promise;

    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(result).toBe(EXIT_GREEN);
  });

  /* ------------------------------------------------------------------ */
  /* EXIT 0 - GREEN, server-bypassed build (SHERLO-1959/1962/1963)        */
  /* the API closed the build without ever running it: zero captures,    */
  /* every snapshot inherited, per-platform prose reason preserved.       */
  /*                                                                      */
  /* Fixtures mirror the REAL persisted shape pinned by the API's own     */
  /* closeAsZeroCaptureNoOp.unit.test.ts: the reason lives in             */
  /* diffScopeInfo.platforms.<platform>.reason (plain prose), and there   */
  /* is NO fullCaptureTriggerReason (a machine enum code only ever set on */
  /* a FULL capture, never on a bypassed partial-capture build).          */
  /* ------------------------------------------------------------------ */

  describe("server-bypassed build closing message", () => {
    function printedOutput(spy: ReturnType<typeof vi.spyOn>): string {
      return spy.mock.calls.map((call: unknown[]) => call[0] ?? "").join("\n");
    }

    // A build the caller already flagged as server-bypassed off the openBuild
    // counts (SHERLO-1952) passes `serverBypassed: true` - that is how testBundled
    // invokes it in the real flow. The poll response is set up per test via
    // mockGraphqlResponse before this is called.
    function bypassedBuild() {
      return waitForBuildResult({
        token: TOKEN,
        buildIndex: BUILD_INDEX,
        projectIndex: PROJECT_INDEX,
        teamId: TEAM_ID,
        serverBypassed: true,
      });
    }

    let logSpy: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);
    });

    afterEach(() => {
      logSpy.mockRestore();
    });

    it("pins the compact bypassed closer and the absence of all device-run output", async () => {
      mockGraphqlResponse(
        200,
        buildResponse(
          "finished",
          { approved: 5, noChanges: 10, reported: 0, unreviewed: 0 },
          undefined,
          {
            capturedSnapshotCount: 0,
            inheritedSnapshotCount: 15,
            platforms: { android: { reason: "no change reaches any story" } },
          },
        ),
      );

      const promise = bypassedBuild();

      await vi.runAllTimersAsync();
      const result = await promise;

      // The exit-code contract is unchanged: a closed, clean build is GREEN.
      expect(result).toBe(EXIT_GREEN);

      const printed = printedOutput(logSpy);
      // The test's row, finished - with no platform rows, since `sherlo view` recorded none.
      expect(printed).toBe(
        `Test ${BUILD_INDEX}      ✔ Finished: nothing to test: no change reaches any story`,
      );

      // Absence assertions are the point of SHERLO-1952: no wait theatre, no URL.
      expect(printed).not.toContain("Waiting for");
      expect(printed).not.toContain("   Finished");
      expect(printed).not.toContain("http"); // neither a review nor a build URL
    });

    it("prints the bypassed closer off the real API shape even with no fullCaptureTriggerReason (regression, SHERLO-1963)", async () => {
      // Exactly what the deployed API persists for a server-bypassed build:
      // zero captured, some inherited, a per-platform prose reason, and NO
      // fullCaptureTriggerReason. Under the pre-fix gate (which required
      // fullCaptureTriggerReason) this case wrongly printed the generic line.
      mockGraphqlResponse(
        200,
        buildResponse(
          "finished",
          { approved: 0, noChanges: 2, reported: 0, unreviewed: 0 },
          undefined,
          {
            capturedSnapshotCount: 0,
            inheritedSnapshotCount: 2,
            platforms: { android: { reason: "no change reaches any story" } },
          },
        ),
      );

      const promise = bypassedBuild();

      await vi.runAllTimersAsync();
      const result = await promise;

      expect(result).toBe(EXIT_GREEN);

      const printed = printedOutput(logSpy);
      // The test's row, finished, with the server's own reason after "nothing to test".
      expect(printed).toContain(`Test ${BUILD_INDEX}      ✔ Finished:`);
      expect(printed).toContain("nothing to test: no change reaches any story");
      expect(printed).not.toContain("every screenshot was reused");
      expect(printed).not.toContain("All stories passed");
    });

    it("picks the android reason when both platforms carry prose (deterministic tie-break)", async () => {
      // Both platforms present with distinct prose: the fixed
      // PLATFORM_REASON_ORDER (android, then ios) makes the chosen line
      // deterministic regardless of JSON key order.
      mockGraphqlResponse(
        200,
        buildResponse(
          "finished",
          { approved: 0, noChanges: 4, reported: 0, unreviewed: 0 },
          undefined,
          {
            capturedSnapshotCount: 0,
            inheritedSnapshotCount: 4,
            platforms: {
              android: { reason: "no change reaches any story" },
              ios: { reason: "ios: nothing to capture" },
            },
          },
        ),
      );

      const promise = bypassedBuild();

      await vi.runAllTimersAsync();
      await promise;

      // The android reason is the one printed; the other platform's prose never is.
      const printed = printedOutput(logSpy);
      expect(printed).toContain("nothing to test: no change reaches any story");
      expect(printed).not.toContain("ios: nothing to capture");
    });

    it("falls back to the ios reason when only ios carries prose", async () => {
      mockGraphqlResponse(
        200,
        buildResponse(
          "finished",
          { approved: 0, noChanges: 3, reported: 0, unreviewed: 0 },
          undefined,
          {
            capturedSnapshotCount: 0,
            inheritedSnapshotCount: 3,
            platforms: { ios: { reason: "no change reaches any story" } },
          },
        ),
      );

      const promise = bypassedBuild();

      await vi.runAllTimersAsync();
      await promise;

      const printed = printedOutput(logSpy);
      expect(printed).toContain("nothing to test: no change reaches any story");
    });

    it("falls back to the generic green message when diffScopeInfo is absent", async () => {
      // Not a bypass at openBuild (no counts) -> serverBypassed omitted -> today's
      // behaviour, waiting line included.
      mockGraphqlResponse(
        200,
        buildResponse("finished", { approved: 5, noChanges: 10, reported: 0, unreviewed: 0 }),
      );

      const promise = waitForBuildResult({
        token: TOKEN,
        buildIndex: BUILD_INDEX,
        projectIndex: PROJECT_INDEX,
        teamId: TEAM_ID,
      });

      await vi.runAllTimersAsync();
      await promise;

      const printed = printedOutput(logSpy);
      expect(printed).toContain("All stories passed");
      expect(printed).not.toContain("no device ran");
    });

    it("falls back to the generic green message when capturedSnapshotCount is not 0", async () => {
      mockGraphqlResponse(
        200,
        buildResponse(
          "finished",
          { approved: 5, noChanges: 10, reported: 0, unreviewed: 0 },
          undefined,
          {
            capturedSnapshotCount: 2,
            inheritedSnapshotCount: 13,
            platforms: { android: { reason: "no change reaches any story" } },
          },
        ),
      );

      const promise = waitForBuildResult({
        token: TOKEN,
        buildIndex: BUILD_INDEX,
        projectIndex: PROJECT_INDEX,
        teamId: TEAM_ID,
      });

      await vi.runAllTimersAsync();
      await promise;

      const printed = printedOutput(logSpy);
      expect(printed).toContain("All stories passed");
      expect(printed).not.toContain("no device ran");
    });

    it("forward-compat degrade: counts say bypass but the poll carries no reason -> generic green, no link", async () => {
      // The gate condition (SHERLO-1952): 0 captured, >0 inherited, AND a
      // per-platform reason. Reason absent (older API) -> generic green
      // message. The caller still flags the bypass off the counts
      // (serverBypassed: true), so the wait theatre is suppressed. No ending
      // ever reprints the build link - it was already printed once, right
      // when the build became ready.
      mockGraphqlResponse(
        200,
        buildResponse(
          "finished",
          { approved: 5, noChanges: 10, reported: 0, unreviewed: 0 },
          undefined,
          { capturedSnapshotCount: 0, inheritedSnapshotCount: 15 },
        ),
      );

      const promise = bypassedBuild();

      await vi.runAllTimersAsync();
      await promise;

      const printed = printedOutput(logSpy);
      expect(printed).toContain("All stories passed");
      expect(printed).not.toContain("no device ran");
      expect(printed).not.toContain("http");
    });
  });

  /* ------------------------------------------------------------------ */
  /* EXIT 4 - REVIEW (unreviewed changes); EXIT 1 - BLOCK (reported)    */
  /* ------------------------------------------------------------------ */

  it("a finished run with changes to review exits with the review code, not the failure code", async () => {
    mockGraphqlResponse(
      200,
      buildResponse("finished", { approved: 3, noChanges: 5, reported: 0, unreviewed: 3 }),
    );

    const promise = waitForBuildResult({
      token: TOKEN,
      buildIndex: BUILD_INDEX,
      projectIndex: PROJECT_INDEX,
      teamId: TEAM_ID,
    });

    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result).toBe(EXIT_REVIEW);
    expect(result).not.toBe(EXIT_BLOCK);
    expect(result).not.toBe(EXIT_ERROR);
  });

  it("exits 1 (BLOCK) when build finishes with reported (denied) changes", async () => {
    mockGraphqlResponse(
      200,
      buildResponse("finished", { approved: 3, noChanges: 5, reported: 2, unreviewed: 0 }),
    );

    const promise = waitForBuildResult({
      token: TOKEN,
      buildIndex: BUILD_INDEX,
      projectIndex: PROJECT_INDEX,
      teamId: TEAM_ID,
    });

    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result).toBe(EXIT_BLOCK);
  });

  it("exits 1 (BLOCK) when both unreviewed and reported are present", async () => {
    mockGraphqlResponse(
      200,
      buildResponse("finished", { approved: 1, noChanges: 2, reported: 1, unreviewed: 2 }),
    );

    const promise = waitForBuildResult({
      token: TOKEN,
      buildIndex: BUILD_INDEX,
      projectIndex: PROJECT_INDEX,
      teamId: TEAM_ID,
    });

    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result).toBe(EXIT_BLOCK);
  });

  /* ------------------------------------------------------------------ */
  /* EXIT 2 - ERROR / CANCELED                                           */
  /* ------------------------------------------------------------------ */

  it('exits 2 (ERROR) when build runStatus is "error"', async () => {
    mockGraphqlResponse(200, buildResponse("error"));

    const promise = waitForBuildResult({
      token: TOKEN,
      buildIndex: BUILD_INDEX,
      projectIndex: PROJECT_INDEX,
      teamId: TEAM_ID,
    });

    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result).toBe(EXIT_ERROR);
  });

  it('exits 2 (ERROR) when build runStatus is "canceled"', async () => {
    mockGraphqlResponse(200, buildResponse("canceled"));

    const promise = waitForBuildResult({
      token: TOKEN,
      buildIndex: BUILD_INDEX,
      projectIndex: PROJECT_INDEX,
      teamId: TEAM_ID,
    });

    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result).toBe(EXIT_ERROR);
  });

  /* ------------------------------------------------------------------ */
  /* EXIT 3 - TIMEOUT                                                    */
  /* ------------------------------------------------------------------ */

  it("exits 3 (TIMEOUT) when build never reaches terminal state within waitTimeout", async () => {
    // Build stays "inProgress" forever
    mockFetch.mockImplementation(() =>
      Promise.resolve({
        ok: true,
        status: 200,
        statusText: "OK",
        json: async () => ({ data: buildResponse("inProgress") }),
      }),
    );

    const promise = waitForBuildResult({
      token: TOKEN,
      buildIndex: BUILD_INDEX,
      projectIndex: PROJECT_INDEX,
      teamId: TEAM_ID,
      waitTimeoutMinutes: 1, // 1 minute timeout
    });

    // Advance well past the timeout (1min timeout + enough 15s polling cycles)
    // With 15s polls: 0s, 15s, 30s, 45s, 60s (not > yet), 75s → timeout fires
    await vi.advanceTimersByTimeAsync(120_000);
    const result = await promise;

    expect(result).toBe(EXIT_TIMEOUT);
  }, 10_000);

  /* ------------------------------------------------------------------ */
  /* RESILIENCE - network errors are retried                              */
  /* ------------------------------------------------------------------ */

  it("exits 3 (TIMEOUT) at its deadline when one poll never settles", async () => {
    mockFetch.mockImplementation(() => new Promise(() => {}));

    const promise = waitForBuildResult({
      token: TOKEN,
      buildIndex: BUILD_INDEX,
      projectIndex: PROJECT_INDEX,
      teamId: TEAM_ID,
      waitTimeoutMinutes: 1,
    });

    await vi.advanceTimersByTimeAsync(120_000);

    expect(await promise).toBe(EXIT_TIMEOUT);
  }, 10_000);

  it("asks for every poll with a request timeout", async () => {
    mockFetch.mockImplementationOnce(() => new Promise(() => {}));

    const promise = waitForBuildResult({
      token: TOKEN,
      buildIndex: BUILD_INDEX,
      projectIndex: PROJECT_INDEX,
      teamId: TEAM_ID,
      waitTimeoutMinutes: 1,
    });
    await vi.advanceTimersByTimeAsync(1);

    expect(mockFetch.mock.calls[0][1]).toHaveProperty("timeout");
    await vi.advanceTimersByTimeAsync(120_000);
    await promise;
  }, 10_000);

  it("retries on network error and eventually succeeds", async () => {
    // First call fails with network error
    mockFetch.mockRejectedValueOnce(new Error("ECONNREFUSED"));
    // Second call succeeds with finished/green
    mockGraphqlResponse(
      200,
      buildResponse("finished", { approved: 2, noChanges: 4, reported: 0, unreviewed: 0 }),
    );

    const promise = waitForBuildResult({
      token: TOKEN,
      buildIndex: BUILD_INDEX,
      projectIndex: PROJECT_INDEX,
      teamId: TEAM_ID,
    });

    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result).toBe(EXIT_GREEN);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("retries on HTTP error and eventually succeeds", async () => {
    // First call returns HTTP 500
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      statusText: "Internal Server Error",
      json: async () => ({}),
    });
    // Second call succeeds
    mockGraphqlResponse(
      200,
      buildResponse("finished", { approved: 1, noChanges: 1, reported: 0, unreviewed: 0 }),
    );

    const promise = waitForBuildResult({
      token: TOKEN,
      buildIndex: BUILD_INDEX,
      projectIndex: PROJECT_INDEX,
      teamId: TEAM_ID,
    });

    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result).toBe(EXIT_GREEN);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  /* ------------------------------------------------------------------ */
  /* AUTH - header format and auth-failure handling                      */
  /* ------------------------------------------------------------------ */

  it("sends the correct Authorization header and getBuildStatus query", async () => {
    mockGraphqlResponse(
      200,
      buildResponse("finished", { approved: 0, noChanges: 1, reported: 0, unreviewed: 0 }),
    );

    const promise = waitForBuildResult({
      token: TOKEN,
      buildIndex: BUILD_INDEX,
      projectIndex: PROJECT_INDEX,
      teamId: TEAM_ID,
    });

    await vi.runAllTimersAsync();
    await promise;

    expect(mockFetch).toHaveBeenCalledTimes(1);

    // Verify the exact Authorization header the Lambda authorizer expects
    const fetchCallArgs = mockFetch.mock.calls[0];
    const headers = fetchCallArgs[1]?.headers;
    expect(headers).toBeDefined();
    expect(headers.Authorization).toBe(JSON.stringify({ authToken: API_TOKEN }));

    // Verify the POST body uses getBuildStatus (machine-auth query), not getBuild
    const body = JSON.parse(fetchCallArgs[1]?.body);
    expect(body.query).toMatch("getBuildStatus");
    expect(body.query).not.toMatch(/\bgetBuild\b/);
  });

  it("exits 2 (ERROR) immediately on HTTP 401 without retrying", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 401,
      statusText: "Unauthorized",
      json: async () => ({}),
    });

    const promise = waitForBuildResult({
      token: TOKEN,
      buildIndex: BUILD_INDEX,
      projectIndex: PROJECT_INDEX,
      teamId: TEAM_ID,
    });

    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result).toBe(EXIT_ERROR);
    expect(mockFetch).toHaveBeenCalledTimes(1); // no retries
  });

  it("exits 2 (ERROR) immediately on HTTP 403 without retrying", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 403,
      statusText: "Forbidden",
      json: async () => ({}),
    });

    const promise = waitForBuildResult({
      token: TOKEN,
      buildIndex: BUILD_INDEX,
      projectIndex: PROJECT_INDEX,
      teamId: TEAM_ID,
    });

    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result).toBe(EXIT_ERROR);
    expect(mockFetch).toHaveBeenCalledTimes(1); // no retries
  });

  it("exits 2 (ERROR) immediately on GraphQL auth error without retrying", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      statusText: "OK",
      json: async () => ({
        errors: [{ errorType: "UnauthorizedException", message: "Not authorized" }],
      }),
    });

    const promise = waitForBuildResult({
      token: TOKEN,
      buildIndex: BUILD_INDEX,
      projectIndex: PROJECT_INDEX,
      teamId: TEAM_ID,
    });

    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result).toBe(EXIT_ERROR);
    expect(mockFetch).toHaveBeenCalledTimes(1); // no retries
  });

  /* ------------------------------------------------------------------ */
  /* STATE TRANSITIONS - polls through in-progress states                 */
  /* ------------------------------------------------------------------ */

  it("polls through queued → inProgress → finished states", async () => {
    mockGraphqlResponse(200, buildResponse("queued"));
    mockGraphqlResponse(200, buildResponse("inProgress"));
    mockGraphqlResponse(
      200,
      buildResponse("finished", { approved: 1, noChanges: 1, reported: 0, unreviewed: 0 }),
    );

    const promise = waitForBuildResult({
      token: TOKEN,
      buildIndex: BUILD_INDEX,
      projectIndex: PROJECT_INDEX,
      teamId: TEAM_ID,
    });

    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result).toBe(EXIT_GREEN);
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });

  /* ------------------------------------------------------------------ */
  /* NULL BUILD - build not found yet                                     */
  /* ------------------------------------------------------------------ */

  it("retries when getBuildStatus returns null (build not found)", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      statusText: "OK",
      json: async () => ({ data: { getBuildStatus: null } }),
    });
    mockGraphqlResponse(
      200,
      buildResponse("finished", { approved: 0, noChanges: 1, reported: 0, unreviewed: 0 }),
    );

    const promise = waitForBuildResult({
      token: TOKEN,
      buildIndex: BUILD_INDEX,
      projectIndex: PROJECT_INDEX,
      teamId: TEAM_ID,
    });

    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result).toBe(EXIT_GREEN);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  /* ------------------------------------------------------------------ */
  /* LINK-ONCE-PER-PUSH - the build link is printed once, by the caller,  */
  /* right after the build is ready. No --wait ending (clean finish,      */
  /* timeout, or SIGINT) may reprint it.                                  */
  /* ------------------------------------------------------------------ */

  describe("epilogue never reprints the build link", () => {
    let logSpy: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);
    });

    afterEach(() => {
      logSpy.mockRestore();
    });

    function printedOutput(): string {
      return logSpy.mock.calls.map((call: unknown[]) => call[0] ?? "").join("\n");
    }

    it("clean finish (GREEN) does not reprint the link", async () => {
      mockGraphqlResponse(
        200,
        buildResponse("finished", { approved: 5, noChanges: 10, reported: 0, unreviewed: 0 }),
      );

      const promise = waitForBuildResult({
        token: TOKEN,
        buildIndex: BUILD_INDEX,
        projectIndex: PROJECT_INDEX,
        teamId: TEAM_ID,
      });

      await vi.runAllTimersAsync();
      const result = await promise;

      expect(result).toBe(EXIT_GREEN);
      expect(printedOutput()).not.toContain("/build?");
    });

    it("clean finish (REVIEW) does not reprint the link", async () => {
      mockGraphqlResponse(
        200,
        buildResponse("finished", { approved: 3, noChanges: 5, reported: 0, unreviewed: 3 }),
      );

      const promise = waitForBuildResult({
        token: TOKEN,
        buildIndex: BUILD_INDEX,
        projectIndex: PROJECT_INDEX,
        teamId: TEAM_ID,
      });

      await vi.runAllTimersAsync();
      const result = await promise;

      expect(result).toBe(EXIT_REVIEW);
      expect(printedOutput()).not.toContain("/build?");
    });

    it("clean finish (ERROR) does not reprint the link", async () => {
      mockGraphqlResponse(200, buildResponse("error"));

      const promise = waitForBuildResult({
        token: TOKEN,
        buildIndex: BUILD_INDEX,
        projectIndex: PROJECT_INDEX,
        teamId: TEAM_ID,
      });

      await vi.runAllTimersAsync();
      const result = await promise;

      expect(result).toBe(EXIT_ERROR);
      expect(printedOutput()).not.toContain("/build?");
    });

    it("TIMEOUT does not reprint the link", async () => {
      mockFetch.mockImplementation(() =>
        Promise.resolve({
          ok: true,
          status: 200,
          statusText: "OK",
          json: async () => ({ data: buildResponse("inProgress") }),
        }),
      );

      const promise = waitForBuildResult({
        token: TOKEN,
        buildIndex: BUILD_INDEX,
        projectIndex: PROJECT_INDEX,
        teamId: TEAM_ID,
        waitTimeoutMinutes: 1,
      });

      await vi.advanceTimersByTimeAsync(120_000);
      const result = await promise;

      expect(result).toBe(EXIT_TIMEOUT);
      expect(printedOutput()).not.toContain("/build?");
    }, 10_000);

    it("SIGINT does not reprint the link", async () => {
      mockFetch.mockImplementation(() =>
        Promise.resolve({
          ok: true,
          status: 200,
          statusText: "OK",
          json: async () => ({ data: buildResponse("inProgress") }),
        }),
      );

      const promise = waitForBuildResult({
        token: TOKEN,
        buildIndex: BUILD_INDEX,
        projectIndex: PROJECT_INDEX,
        teamId: TEAM_ID,
      });

      // Let the first poll land and the loop reach its sleep, then Ctrl-C.
      await vi.advanceTimersByTimeAsync(0);
      process.emit("SIGINT", "SIGINT");
      await vi.advanceTimersByTimeAsync(0);

      const result = await promise;

      expect(result).toBe(EXIT_SIGINT);
      expect(printedOutput()).not.toContain("/build?");
    });

    it("AuthError at poll time does not reprint the link", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        statusText: "Unauthorized",
        json: async () => ({}),
      });

      const promise = waitForBuildResult({
        token: TOKEN,
        buildIndex: BUILD_INDEX,
        projectIndex: PROJECT_INDEX,
        teamId: TEAM_ID,
      });

      await vi.runAllTimersAsync();
      const result = await promise;

      expect(result).toBe(EXIT_ERROR);
      expect(printedOutput()).not.toContain("/build?");
    });
  });
});

describe("a build the server closed at once ends on the review link only when a story waits", () => {
  const REVIEW_URL = "https://app.sherlo.test/build?b=1";
  const CLOSED_AT_ONCE = {
    capturedSnapshotCount: 0,
    inheritedSnapshotCount: 6,
    platforms: { android: { reason: "no change reaches any story" } },
  };
  let logSpy: ReturnType<typeof vi.spyOn>;
  let exitSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.useFakeTimers();
    mockFetch.mockReset();
    logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);
    exitSpy = vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);
  });

  afterEach(() => {
    vi.useRealTimers();
    logSpy.mockRestore();
    exitSpy.mockRestore();
  });

  async function closeTheClosedBuild(wait: boolean): Promise<string> {
    const running = closeTheRun({
      commandParams: {
        credential: {
          kind: "projectToken",
          token: TOKEN,
          apiToken: API_TOKEN,
          teamId: TEAM_ID,
          projectIndex: PROJECT_INDEX,
        },
        wait,
      } as never,
      buildIndex: BUILD_INDEX,
      url: REVIEW_URL,
      serverBypassed: true,
      platformRows: [],
    });
    await vi.runAllTimersAsync();
    await running;
    return logSpy.mock.calls.map((call: unknown[]) => call[0] ?? "").join("\n");
  }

  it("a build closed at once with a story waiting ends on the review link", async () => {
    mockGraphqlResponse(
      200,
      buildResponse(
        "finished",
        { approved: 0, noChanges: 5, reported: 0, unreviewed: 1 },
        undefined,
        CLOSED_AT_ONCE,
      ),
    );

    const printed = await closeTheClosedBuild(true);

    expect(printed.trimEnd().split("\n").pop()).toContain(`Review: ${REVIEW_URL}`);
  });

  it("a build closed at once with nothing waiting ends with no link", async () => {
    mockGraphqlResponse(
      200,
      buildResponse(
        "finished",
        { approved: 0, noChanges: 6, reported: 0, unreviewed: 0 },
        undefined,
        CLOSED_AT_ONCE,
      ),
    );

    expect(await closeTheClosedBuild(true)).not.toContain(REVIEW_URL);
  });

  it("a build closed at once with a story waiting ends on the review link without --wait", async () => {
    const waiting = buildResponse(
      "finished",
      { approved: 0, noChanges: 5, reported: 0, unreviewed: 1 },
      undefined,
      CLOSED_AT_ONCE,
    );
    mockGraphqlResponse(200, waiting);

    const printed = await closeTheClosedBuild(false);

    expect(printed.trimEnd().split("\n").pop()).toContain(`Review: ${REVIEW_URL}`);
  });
});

/* ========================================================================== */
/* fetchServerBypassReason - the non-wait single-shot reason read (SHERLO-1952) */
/*                                                                              */
/* This is the function guard rail 2 rests on: it must degrade EVERY failure    */
/* (network, auth, timeout, malformed, or simply no per-platform reason) to     */
/* `undefined` and NEVER throw, so the closing of a build that actually         */
/* succeeded can never be turned into a failure by a cosmetic display query.    */
/* Tested directly here (the testBundled tests mock it out and so cannot catch  */
/* it throwing). Real timers - the mocked fetch resolves synchronously.         */
/* ========================================================================== */

describe("fetchServerBypassReason reads the bypass reason once and never throws", () => {
  const args = {
    token: TOKEN,
    buildIndex: BUILD_INDEX,
    projectIndex: PROJECT_INDEX,
    teamId: TEAM_ID,
  };

  beforeEach(() => {
    mockFetch.mockReset();
  });

  it("returns the verbatim per-platform reason for a bypassed poll shape", async () => {
    mockGraphqlResponse(
      200,
      buildResponse(
        "finished",
        { approved: 0, noChanges: 3, reported: 0, unreviewed: 0 },
        undefined,
        {
          capturedSnapshotCount: 0,
          inheritedSnapshotCount: 15,
          platforms: { android: { reason: "no change reaches any story" } },
        },
      ),
    );

    await expect(fetchServerBypassReason(args)).resolves.toEqual({
      reason: "no change reaches any story",
      storyWaits: false,
      build: expect.objectContaining({ runStatus: "finished" }),
    });
  });

  it("resolves undefined (never throws) when the request rejects - network error", async () => {
    mockFetch.mockRejectedValueOnce(new Error("ECONNREFUSED"));

    await expect(fetchServerBypassReason(args)).resolves.toEqual({ storyWaits: false });
  });

  it("resolves undefined (never throws) on an auth failure - an expired token must not turn a green build red", async () => {
    // fetchBuildStatus throws AuthError on HTTP 401; fetchServerBypassReason must
    // convert that into undefined rather than let it escape.
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 401,
      statusText: "Unauthorized",
      json: async () => ({}),
    });

    await expect(fetchServerBypassReason(args)).resolves.toEqual({ storyWaits: false });
  });

  it("resolves undefined for a non-bypassed shape (counts do not match)", async () => {
    mockGraphqlResponse(
      200,
      buildResponse(
        "finished",
        { approved: 5, noChanges: 10, reported: 0, unreviewed: 0 },
        undefined,
        {
          capturedSnapshotCount: 2,
          inheritedSnapshotCount: 13,
          platforms: { android: { reason: "no change reaches any story" } },
        },
      ),
    );

    await expect(fetchServerBypassReason(args)).resolves.toEqual({ storyWaits: false });
  });

  it("resolves undefined for a bypassed shape carrying no per-platform reason", async () => {
    mockGraphqlResponse(
      200,
      buildResponse(
        "finished",
        { approved: 5, noChanges: 10, reported: 0, unreviewed: 0 },
        undefined,
        {
          capturedSnapshotCount: 0,
          inheritedSnapshotCount: 15,
        },
      ),
    );

    await expect(fetchServerBypassReason(args)).resolves.toEqual({ storyWaits: false });
  });

  it("makes EXACTLY ONE request and passes the 10s timeout to fetch (a read, not a poll)", async () => {
    mockGraphqlResponse(
      200,
      buildResponse(
        "finished",
        { approved: 0, noChanges: 1, reported: 0, unreviewed: 0 },
        undefined,
        {
          capturedSnapshotCount: 0,
          inheritedSnapshotCount: 4,
          platforms: { ios: { reason: "nothing changed" } },
        },
      ),
    );

    await fetchServerBypassReason(args);

    // One shot - a regression that turned this into a retry loop must fail here.
    expect(mockFetch).toHaveBeenCalledTimes(1);
    // The single call is bounded so a wedged API cannot hang a non-wait run.
    expect(mockFetch.mock.calls[0][1]).toMatchObject({ timeout: 10_000 });
  });
});

/*
 * THE STORIES MUST HAVE STOPPED MOVING BEFORE A VERDICT IS PRINTED (2026-09-09).
 * `finished` is the runner's word; the per-story rows land after it, one at a
 * time, and a verdict printed over a half-written list is a wrong verdict a
 * chained `--metadata` read would repeat as the truth.
 */
describe("waitForBuildResult settles stories[] before closing on a finished build", () => {
  const GREEN = { approved: 0, noChanges: 2, reported: 0, unreviewed: 0 };
  const CAPTURED = { capturedSnapshotCount: 2, inheritedSnapshotCount: 0 };
  const story = (name: string, baseline: number | null) => ({
    name,
    status: "unchanged",
    baseline: baseline === null ? null : { buildIndex: baseline },
  });
  const finished = (stories: unknown[] | undefined) => ({
    getBuildStatus: {
      runStatus: "finished",
      viewStatusesCount: GREEN,
      diffScopeInfo: CAPTURED,
      ...(stories ? { stories } : {}),
    },
  });

  beforeEach(() => {
    vi.useFakeTimers();
    mockFetch.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("reads a finished build twice and closes when the second read carries the same stories", async () => {
    mockGraphqlResponse(200, finished([story("Hello - Basic", 1), story("Typography - Dense", 1)]));
    mockGraphqlResponse(200, finished([story("Hello - Basic", 1), story("Typography - Dense", 1)]));

    const promise = waitForBuildResult({
      token: TOKEN,
      buildIndex: BUILD_INDEX,
      projectIndex: PROJECT_INDEX,
      teamId: TEAM_ID,
    });
    await vi.runAllTimersAsync();

    expect(await promise).toBe(EXIT_GREEN);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("keeps reading while the stories are still arriving, and closes once they hold still", async () => {
    mockGraphqlResponse(200, finished([story("Hello - Basic", 1)]));
    mockGraphqlResponse(
      200,
      finished([story("Hello - Basic", 1), story("Typography - Dense", null)]),
    );
    mockGraphqlResponse(200, finished([story("Hello - Basic", 1), story("Typography - Dense", 1)]));
    mockGraphqlResponse(200, finished([story("Hello - Basic", 1), story("Typography - Dense", 1)]));

    const promise = waitForBuildResult({
      token: TOKEN,
      buildIndex: BUILD_INDEX,
      projectIndex: PROJECT_INDEX,
      teamId: TEAM_ID,
    });
    await vi.runAllTimersAsync();

    expect(await promise).toBe(EXIT_GREEN);
    expect(mockFetch).toHaveBeenCalledTimes(4);
  });

  it("closes at once on a finished build whose wire carries no stories - there is nothing to settle", async () => {
    mockGraphqlResponse(200, finished(undefined));

    const promise = waitForBuildResult({
      token: TOKEN,
      buildIndex: BUILD_INDEX,
      projectIndex: PROJECT_INDEX,
      teamId: TEAM_ID,
    });
    await vi.runAllTimersAsync();

    expect(await promise).toBe(EXIT_GREEN);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("does not hold an errored build - there is no comparison to wait for", async () => {
    mockGraphqlResponse(200, buildResponse("error", undefined, "boom"));

    const promise = waitForBuildResult({
      token: TOKEN,
      buildIndex: BUILD_INDEX,
      projectIndex: PROJECT_INDEX,
      teamId: TEAM_ID,
    });
    await vi.runAllTimersAsync();

    expect(await promise).toBe(EXIT_ERROR);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("closes at once on a finished build whose wire sends stories as null - treated the same as no stories at all", async () => {
    mockGraphqlResponse(200, {
      getBuildStatus: {
        runStatus: "finished",
        viewStatusesCount: GREEN,
        diffScopeInfo: CAPTURED,
        stories: null,
      },
    });

    const promise = waitForBuildResult({
      token: TOKEN,
      buildIndex: BUILD_INDEX,
      projectIndex: PROJECT_INDEX,
      teamId: TEAM_ID,
    });
    await vi.runAllTimersAsync();

    expect(await promise).toBe(EXIT_GREEN);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  /**
   * Counts console.log calls whose FIRST argument contains `text` - the verdict
   * lines this loop prints are each their own `console.log` call (one line per
   * emitted segment), so counting matching calls is counting printed verdicts.
   */
  function countPrinted(logSpy: ReturnType<typeof vi.spyOn>, text: string): number {
    return logSpy.mock.calls.filter((call: unknown[]) => String(call[0] ?? "").includes(text))
      .length;
  }

  it("a finished build with stories prints its verdict once - after the settle-confirm re-read, never before it", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);

    // Same two stories on both reads: the first read stores the fingerprint and
    // waits out SETTLE_CONFIRM_MS, the second confirms it unchanged and closes.
    // Before this fix, the closer printed on BOTH reads.
    mockGraphqlResponse(200, finished([story("Hello - Basic", 1), story("Typography - Dense", 1)]));
    mockGraphqlResponse(200, finished([story("Hello - Basic", 1), story("Typography - Dense", 1)]));

    const promise = waitForBuildResult({
      token: TOKEN,
      buildIndex: BUILD_INDEX,
      projectIndex: PROJECT_INDEX,
      teamId: TEAM_ID,
    });
    await vi.runAllTimersAsync();

    expect(await promise).toBe(EXIT_GREEN);
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(countPrinted(logSpy, "All stories passed")).toBe(1);

    logSpy.mockRestore();
  });

  it("a finished build that carries no stories, and an errored or canceled build, still close on the first read with one verdict", async () => {
    // No `stories[]` at all - nothing to settle, so the single read both
    // decides and closes.
    const noStoriesLog = vi.spyOn(console, "log").mockImplementation(() => undefined);
    mockGraphqlResponse(200, finished(undefined));

    const noStoriesPromise = waitForBuildResult({
      token: TOKEN,
      buildIndex: BUILD_INDEX,
      projectIndex: PROJECT_INDEX,
      teamId: TEAM_ID,
    });
    await vi.runAllTimersAsync();

    expect(await noStoriesPromise).toBe(EXIT_GREEN);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(countPrinted(noStoriesLog, "All stories passed")).toBe(1);
    noStoriesLog.mockRestore();

    mockFetch.mockReset();

    // Errored - no comparison to wait for, closes on the first read.
    const erroredLog = vi.spyOn(console, "log").mockImplementation(() => undefined);
    mockGraphqlResponse(200, buildResponse("error", undefined, "boom"));

    const erroredPromise = waitForBuildResult({
      token: TOKEN,
      buildIndex: BUILD_INDEX,
      projectIndex: PROJECT_INDEX,
      teamId: TEAM_ID,
    });
    await vi.runAllTimersAsync();

    expect(await erroredPromise).toBe(EXIT_ERROR);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(countPrinted(erroredLog, `Test ${BUILD_INDEX} ended as "error".`)).toBe(1);
    erroredLog.mockRestore();

    mockFetch.mockReset();

    // Canceled - same as errored, no settle to wait for.
    const canceledLog = vi.spyOn(console, "log").mockImplementation(() => undefined);
    mockGraphqlResponse(200, buildResponse("canceled"));

    const canceledPromise = waitForBuildResult({
      token: TOKEN,
      buildIndex: BUILD_INDEX,
      projectIndex: PROJECT_INDEX,
      teamId: TEAM_ID,
    });
    await vi.runAllTimersAsync();

    expect(await canceledPromise).toBe(EXIT_ERROR);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(countPrinted(canceledLog, `Test ${BUILD_INDEX} ended as "canceled".`)).toBe(1);
    canceledLog.mockRestore();
  });

  it("a finished build whose stories move between reads prints nothing until they stop, then one verdict", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);

    // Three unsettled reads (the story list keeps changing), then a fourth that
    // finally repeats the third - only that last read may print.
    mockGraphqlResponse(200, finished([story("Hello - Basic", 1)]));
    mockGraphqlResponse(
      200,
      finished([story("Hello - Basic", 1), story("Typography - Dense", null)]),
    );
    mockGraphqlResponse(200, finished([story("Hello - Basic", 1), story("Typography - Dense", 1)]));
    mockGraphqlResponse(200, finished([story("Hello - Basic", 1), story("Typography - Dense", 1)]));

    const promise = waitForBuildResult({
      token: TOKEN,
      buildIndex: BUILD_INDEX,
      projectIndex: PROJECT_INDEX,
      teamId: TEAM_ID,
    });
    await vi.runAllTimersAsync();

    expect(await promise).toBe(EXIT_GREEN);
    expect(mockFetch).toHaveBeenCalledTimes(4);
    expect(countPrinted(logSpy, "All stories passed")).toBe(1);

    logSpy.mockRestore();
  });
});

describe("the wait shows the test live, and in a JSON wait keeps stdout clean", () => {
  const GREEN = { approved: 0, noChanges: 2, reported: 0, unreviewed: 0 };
  const waitArguments = {
    token: TOKEN,
    buildIndex: BUILD_INDEX,
    projectIndex: PROJECT_INDEX,
    teamId: TEAM_ID,
  };

  /** Make this run a terminal (or a pipe) on each stream, for one case. */
  function streamsAre({ stdout, stderr }: { stdout: boolean; stderr: boolean }) {
    vi.stubEnv("TERM", "xterm-256color");
    vi.stubEnv("CI", "");
    Object.defineProperty(process.stdout, "isTTY", { value: stdout, configurable: true });
    Object.defineProperty(process.stderr, "isTTY", { value: stderr, configurable: true });
  }

  const ttyBefore = {
    stdout: Object.getOwnPropertyDescriptor(process.stdout, "isTTY"),
    stderr: Object.getOwnPropertyDescriptor(process.stderr, "isTTY"),
  };

  /** Put each stream's `isTTY` back as the test process had it. */
  function restoreStreams() {
    for (const [stream, before] of [
      [process.stdout, ttyBefore.stdout],
      [process.stderr, ttyBefore.stderr],
    ] as const) {
      if (before) Object.defineProperty(stream, "isTTY", before);
      else delete (stream as { isTTY?: boolean }).isTTY;
    }
  }

  beforeEach(() => {
    vi.useFakeTimers();
    mockFetch.mockReset();
    spinnersDrawn.length = 0;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    restoreStreams();
  });

  it("the wait's spinner shows the live status and the time it has run", async () => {
    streamsAre({ stdout: true, stderr: true });
    mockGraphqlResponse(200, buildResponse("queued"));
    mockGraphqlResponse(200, buildResponse("inProgress"));
    mockGraphqlResponse(200, buildResponse("inProgress"));
    mockGraphqlResponse(200, buildResponse("finished", GREEN));
    vi.spyOn(console, "log").mockImplementation(() => undefined);

    const promise = waitForBuildResult(waitArguments);
    await vi.runAllTimersAsync();
    await promise;

    expect(spinnersDrawn, "one spinner, not one per read").toHaveLength(1);
    expect(spinnersDrawn[0].texts).toEqual([
      "Waiting for Test 1 to finish (up to 45 min)...",
      "Waiting for Test 1 to finish (up to 45 min)... Queued, 0s",
      "Waiting for Test 1 to finish (up to 45 min)... Running, 15s",
      "Waiting for Test 1 to finish (up to 45 min)... Running, 30s",
      // The test has ended; the wait holds one more read while its stories settle.
      "Waiting for Test 1 to finish (up to 45 min)... Finished, 45s",
    ]);
    expect(spinnersDrawn[0].stopped, "the spinner is gone before the verdict prints").toBe(true);
  });

  it("the default wait grows with the number of pictures the plan takes", async () => {
    streamsAre({ stdout: true, stderr: true });
    vi.spyOn(console, "log").mockImplementation(() => undefined);

    /** The minutes the wait's spinner says it waits, for a plan of this many pictures. */
    async function minutesWaitedFor(
      picturesPlanned: number | undefined,
      waitTimeoutMinutes?: number,
    ) {
      spinnersDrawn.length = 0;
      mockGraphqlResponse(200, buildResponse("finished", GREEN));
      const promise = waitForBuildResult({ ...waitArguments, picturesPlanned, waitTimeoutMinutes });
      await vi.runAllTimersAsync();
      await promise;
      return spinnersDrawn[0].texts[0];
    }

    expect(await minutesWaitedFor(undefined)).toContain("(up to 45 min)");
    expect(await minutesWaitedFor(100), "a small plan keeps the 45-minute floor").toContain(
      "(up to 45 min)",
    );
    expect(await minutesWaitedFor(420), "ten seconds a picture").toContain("(up to 70 min)");
    expect(await minutesWaitedFor(420, 20), "--wait-timeout still wins").toContain(
      "(up to 20 min)",
    );
  });

  it("a JSON wait prints nothing on stdout and its progress on stderr only when stderr is a terminal", async () => {
    const stdoutLog = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const stderrLog = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const stdoutWrite = vi.spyOn(process.stdout, "write").mockImplementation(() => true);

    // stdout is a pipe, stderr is not a terminal either: nothing is shown anywhere.
    streamsAre({ stdout: false, stderr: false });
    mockGraphqlResponse(200, buildResponse("inProgress"));
    mockGraphqlResponse(200, buildResponse("finished", GREEN));
    let promise = waitForTest({ ...waitArguments, json: true });
    await vi.runAllTimersAsync();
    const quietly = await promise;

    expect(quietly.exitCode).toBe(EXIT_GREEN);
    expect(quietly.lastRead?.runStatus, "the last read comes back for the record").toBe("finished");
    expect(spinnersDrawn).toHaveLength(0);

    // stdout is still a pipe, stderr is a terminal: the spinner draws, on stderr's terminal.
    streamsAre({ stdout: false, stderr: true });
    mockGraphqlResponse(200, buildResponse("inProgress"));
    mockGraphqlResponse(200, buildResponse("finished", GREEN));
    promise = waitForTest({ ...waitArguments, json: true });
    await vi.runAllTimersAsync();
    await promise;

    expect(spinnersDrawn).toHaveLength(1);
    expect(spinnersDrawn[0].texts).toContain(
      "Waiting for Test 1 to finish (up to 45 min)... Running, 0s",
    );

    expect(stderrLog, "progress is the spinner, never a line").not.toHaveBeenCalled();

    // A refused login is said once, on stderr, and still exits 2.
    streamsAre({ stdout: false, stderr: false });
    mockGraphqlResponse(401, {});
    promise = waitForTest({ ...waitArguments, json: true });
    await vi.runAllTimersAsync();
    const refused = await promise;

    expect(refused.exitCode).toBe(EXIT_ERROR);
    expect(stderrLog).toHaveBeenCalledTimes(1);
    expect(stderrLog.mock.calls[0].join(" ")).toContain("Authentication failed");

    expect(stdoutLog, "stdout stays free for the record").not.toHaveBeenCalled();
    expect(stdoutWrite).not.toHaveBeenCalled();
  });
});

describe("the wait names an app that could not start", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockFetch.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** Waits on a build that errored with `details` beside its run error; returns the lines printed. */
  async function linesPrintedFor(details: Record<string, unknown>): Promise<string[]> {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const response = buildResponse("error", undefined, "user_runner");
    Object.assign(response.getBuildStatus, details);
    mockGraphqlResponse(200, response);

    const promise = waitForBuildResult({
      token: TOKEN,
      buildIndex: BUILD_INDEX,
      projectIndex: PROJECT_INDEX,
      teamId: TEAM_ID,
    });
    await vi.runAllTimersAsync();

    expect(await promise).toBe(EXIT_ERROR);
    return logSpy.mock.calls.map((call) => String(call[0]));
  }

  it("an app that failed to start prints the platform, the error's first line and the build link", async () => {
    const lines = await linesPrintedFor({
      runErrorReason: "appFailedToStart",
      runErrorPlatform: "android",
      runErrorMessage: "TypeError: Cannot read property 'getItem' of undefined\n    at loadSession",
    });

    const at = lines.indexOf("App failed to start on Android");
    expect(at).toBeGreaterThan(-1);
    expect(lines[at + 1]).toBe("TypeError: Cannot read property 'getItem' of undefined");
    expect(lines[at + 2]).toContain("Review");
    expect(lines.join("\n")).not.toContain('Error: "user_runner"');
  });

  it("an app that failed to start with no message still prints the platform and the build link", async () => {
    const lines = await linesPrintedFor({
      runErrorReason: "appFailedToStart",
      runErrorPlatform: "ios",
      runErrorMessage: null,
    });

    const at = lines.indexOf("App failed to start on iOS");
    expect(at).toBeGreaterThan(-1);
    expect(lines[at + 1]).toContain("Review");
  });

  it("any other run error keeps printing its error code", async () => {
    const lines = await linesPrintedFor({
      runErrorReason: null,
      runErrorPlatform: "android",
      runErrorMessage: "ignored",
    });

    expect(lines.join("\n")).toContain('Error: "user_runner"');
    expect(lines.join("\n")).not.toContain("App failed to start");
  });
});

describe("a test the service closed for nothing to capture", () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it("a test closed with nothing to capture prints its counts from the answer's numbers", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const answered = buildResponse(
      "finished",
      { approved: 0, noChanges: 384, reported: 0, unreviewed: 0 },
      undefined,
      {
        capturedSnapshotCount: 0,
        inheritedSnapshotCount: 384,
        platforms: { android: { reason: "no change reaches any story" } },
      },
    );
    answered.getBuildStatus.platforms = {
      android: {
        arrived: true,
        capture: {
          full: false,
          reason: "src/utils/analytics.ts changed",
          storyFiles: [],
          quickCheck: "FINISHED",
          storiesChecked: 384,
          storiesLookDifferent: 0,
          storiesCouldNotBeChecked: 0,
          storiesCaptured: 0,
          storiesReused: 384,
        },
      },
    };
    mockGraphqlResponse(200, answered);

    await waitForBuildResult({
      token: TOKEN,
      buildIndex: BUILD_INDEX,
      projectIndex: PROJECT_INDEX,
      teamId: TEAM_ID,
      serverBypassed: true,
    });

    const printed = logSpy.mock.calls.map((call: unknown[]) => call[0] ?? "").join("\n");
    logSpy.mockRestore();
    expect(printed).toContain(`Test ${BUILD_INDEX}      ✔ Finished: nothing to capture`);
    expect(printed).toContain("384 checked, after src/utils/analytics.ts changed");
    expect(printed).toContain("0 captured: 0 look different, 0 could not be checked");
    expect(printed).toContain("384 reuse their last picture, no devices started");
    expect(printed).not.toContain("no change reaches any story");
  });

  it("the status read asks for the quick check state and the story counts of each platform", async () => {
    mockGraphqlResponse(200, buildResponse("inProgress"));

    await fetchBuildStatus("https://api.example", "token", {
      index: BUILD_INDEX,
      projectIndex: PROJECT_INDEX,
      teamId: TEAM_ID,
    });

    const { query } = JSON.parse(mockFetch.mock.calls[0][1].body);
    for (const platform of ["android", "ios"]) {
      const platformSelection = query.slice(query.indexOf(`${platform} {`));
      const captureSelection = blockAfter(platformSelection, "capture {");
      for (const field of [
        "quickCheck",
        "quickCheckFault",
        "storiesChecked",
        "storiesLookDifferent",
        "storiesCouldNotBeChecked",
        "storiesCaptured",
        "storiesReused",
        "changedFiles",
      ]) {
        expect(captureSelection).toMatch(new RegExp(`\\b${field}\\b`));
      }
    }
  });

  it("the status read selects no quick check field on the platform itself, where the service has none", async () => {
    mockGraphqlResponse(200, buildResponse("inProgress"));

    await fetchBuildStatus("https://api.example", "token", {
      index: BUILD_INDEX,
      projectIndex: PROJECT_INDEX,
      teamId: TEAM_ID,
    });

    const { query } = JSON.parse(mockFetch.mock.calls[0][1].body);
    for (const platform of ["android", "ios"]) {
      const platformSelection = query.slice(query.indexOf(`${platform} {`));
      const platformBlock = blockAfter(platformSelection, "{");
      const withoutNestedBlocks = platformBlock.replace(/\w+\s*\{[^{}]*\}/g, "");
      for (const field of ["quickCheck", "storiesChecked", "storiesCaptured", "changedFiles"]) {
        expect(withoutNestedBlocks).not.toMatch(new RegExp(`\\b${field}\\b`));
      }
    }
  });
});
