import { describe, expect, it, vi } from "vitest";
import { AccountDisabledError } from "../../../../helpers/accountDisabled";
import { installServerCalls, posedServerCalls } from "../../../../seams/serverCalls";
import { CreateProjectAuthError } from "../../../projectCreate/createProjectRequest";
import { ListProjectsAuthError } from "../../../projectList/listProjectsRequest";
import { CreateTeamAuthError } from "../../../teamCreate/createTeamRequest";
import { ListTeamsAuthError } from "../../../teamList/listTeamsRequest";
import refuseFailedServiceCall, { whyRefused } from "../refuseFailedServiceCall";

describe("whose refusal a failed service call was", () => {
  it("a refusal of the team list or of a new team is the login, with no call asked", async () => {
    const uninstall = installServerCalls(posedServerCalls([]));

    try {
      await expect(whyRefused(new ListTeamsAuthError("HTTP 401"), "tok")).resolves.toBe(
        "dead-login",
      );
      await expect(whyRefused(new CreateTeamAuthError("HTTP 401"), "tok")).resolves.toBe(
        "dead-login",
      );
    } finally {
      uninstall();
    }
  });

  it("a refusal of a project call while the team list answers is no access", async () => {
    const uninstall = installServerCalls(
      posedServerCalls([
        { call: "listTeams", with: {}, answer: { teams: [] } },
        { call: "listTeams", with: {}, answer: { teams: [] } },
      ]),
    );

    try {
      await expect(whyRefused(new ListProjectsAuthError("HTTP 401"), "tok")).resolves.toBe(
        "no-access",
      );
      await expect(whyRefused(new CreateProjectAuthError("HTTP 401"), "tok")).resolves.toBe(
        "no-access",
      );
    } finally {
      uninstall();
    }
  });

  it("a failure that is no refusal is none", async () => {
    await expect(whyRefused(new Error("boom"), "tok")).resolves.toBeNull();
  });
});

describe("what a failed service call says", () => {
  async function saidBy(error: Error): Promise<string> {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    try {
      await refuseFailedServiceCall(error, "creating-a-team", null);
    } catch (thrown) {
      // eslint-disable-next-line no-control-regex
      return (thrown as Error).message.replace(/\x1b\[[0-9;]*[A-Za-z]/g, "");
    } finally {
      logSpy.mockRestore();
    }

    throw new Error("the failed call was not refused");
  }

  it("a disabled account says so and how to reach us, not the service-failed screen", async () => {
    const said = await saidBy(new AccountDisabledError());

    expect(said).toContain("Your Sherlo account is disabled. Contact us at contact@sherlo.io.");
    expect(said).not.toContain("Wait a few minutes.");
    // The error itself reaches the top-level catch: wrapped again it would read ERROR: ERROR:.
    expect(said.trim()).toBe(
      "ERROR: Your Sherlo account is disabled. Contact us at contact@sherlo.io.",
    );
  });

  it("a call that never reached the service names the network code, whether on the error or under it", async () => {
    const onTheError = Object.assign(new Error("socket"), { type: "system", code: "ENOTFOUND" });
    const underIt = Object.assign(new Error("Network error"), {
      networkError: { type: "system", code: "ECONNREFUSED" },
    });

    expect(await saidBy(onTheError)).toContain("Setup couldn't reach Sherlo");
    expect(await saidBy(onTheError)).toContain("ENOTFOUND");
    expect(await saidBy(underIt)).toContain("ECONNREFUSED");
  });

  it("a 5xx, a timeout or a status under the client is a passing failure, and any other answer is not", async () => {
    const wait = "Wait a few minutes.";
    const underIt = Object.assign(new Error("Network error"), {
      networkError: { statusCode: 503 },
    });
    const timeout = Object.assign(new Error("slow"), { type: "request-timeout" });
    const timeoutUnderIt = Object.assign(new Error("slow"), {
      networkError: { type: "request-timeout" },
    });

    expect(await saidBy(new Error("HTTP 503: Service Unavailable"))).toContain(wait);
    expect(await saidBy(underIt)).toContain(wait);
    expect(await saidBy(timeout)).toContain(wait);
    expect(await saidBy(timeoutUnderIt)).toContain(wait);
    expect(await saidBy(new Error("HTTP 404: Not Found"))).not.toContain(wait);
  });
});
