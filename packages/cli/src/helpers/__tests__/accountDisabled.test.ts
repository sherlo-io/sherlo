/**
 * A DISABLED ACCOUNT, in every way the tool calls the service.
 *
 * Each way is given the GraphQL error the API answers for a disabled person and must raise
 * {@link AccountDisabledError}; no command checks for it, `throwError` passes it through, and the
 * top-level catch prints the one signed line.
 */
import chalk from "chalk";
import fs from "fs";
import path from "path";
import { describe, expect, it, vi } from "vitest";
import createProjectRequest from "../../commands/projectCreate/createProjectRequest";
import listProjectsRequest from "../../commands/projectList/listProjectsRequest";
import createTeamRequest from "../../commands/teamCreate/createTeamRequest";
import listTeamsRequest from "../../commands/teamList/listTeamsRequest";
import refuseFailedServiceCall from "../../commands/init/project/refuseFailedServiceCall";
import {
  AccountDisabledError,
  errorOfScriptedType,
  errorTypesOfClientError,
  isAccountDisabled,
} from "../accountDisabled";
import handleClientError from "../handleClientError";

chalk.level = 0;

const fetchMock = vi.hoisted(() => vi.fn());
vi.mock("node-fetch", () => ({ default: fetchMock }));

const { postGraphql } = await import("../graphqlRequest");

const SIGNED_LINE = "ERROR: Your Sherlo account is disabled. Contact us at contact@sherlo.io.";
const DISABLED_ANSWER = { errors: [{ errorType: "AccountDisabled", message: "disabled" }] };

/** A fetch that answers every request with the disabled-account GraphQL error. */
const disabledEffects = {
  fetch: (async () => ({
    status: 200,
    ok: true,
    statusText: "OK",
    json: async () => DISABLED_ANSWER,
  })) as never,
  endpointUrl: () => "https://api.example.test/graphql",
};

/** The source files of the cli (tests left out) whose text matches, as paths inside `src`. */
function sourceFilesMatching(pattern: RegExp): string[] {
  const sourceFolder = path.resolve(__dirname, "../..");
  const sourceFiles = (folder: string): string[] =>
    fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
      const entryPath = path.join(folder, entry.name);
      if (entry.isDirectory()) return entry.name === "__tests__" ? [] : sourceFiles(entryPath);
      return /\.tsx?$/.test(entry.name) ? [entryPath] : [];
    });

  return sourceFiles(sourceFolder)
    .filter((file) => pattern.test(fs.readFileSync(file, "utf8")))
    .map((file) => path.relative(sourceFolder, file))
    .sort();
}

async function failureOf(run: () => unknown): Promise<unknown> {
  try {
    await run();
  } catch (error) {
    return error;
  }
  throw new Error("the call ended without a failure");
}

describe("a disabled account stops every command", () => {
  it("prints the account-disabled line and exits 1 for every command that calls the service", async () => {
    fetchMock.mockResolvedValue({ status: 200, ok: true, json: async () => DISABLED_ANSWER });

    const callsOfTheService = {
      "a read of a test": () =>
        postGraphql({ endpointUrl: "x", apiToken: "t", query: "query q { q }", variables: {} }),
      "team list": () => listTeamsRequest({ personalToken: "t" }, disabledEffects),
      "team create": () => createTeamRequest({ name: "a", personalToken: "t" }, disabledEffects),
      "project list": () =>
        listProjectsRequest({ teamId: "tm000001", personalToken: "t" }, disabledEffects),
      "project create": () =>
        createProjectRequest(
          { name: "a", teamId: "tm000001", personalToken: "t" },
          disabledEffects,
        ),
    };

    for (const [name, call] of Object.entries(callsOfTheService)) {
      const failure = await failureOf(call);

      expect(failure, name).toBeInstanceOf(AccountDisabledError);
      await expect(
        refuseFailedServiceCall(failure as Error, "creating-a-team", null),
        name,
      ).rejects.toThrow(SIGNED_LINE);
    }

    await expect(handleClientError(new AccountDisabledError())).rejects.toThrow(SIGNED_LINE);
  });

  it("reads a refusal of a token as a refused token, not as a disabled account", async () => {
    fetchMock.mockResolvedValue({
      status: 200,
      ok: true,
      json: async () => ({ errors: [{ errorType: "Unauthorized" }] }),
    });

    await expect(
      postGraphql({ endpointUrl: "x", apiToken: "t", query: "query q { q }", variables: {} }),
    ).rejects.toThrow("Authentication failed");
  });

  it("only the two doors to the server turn AccountDisabled into an error", () => {
    const allowedPlaces: Record<string, string> = {
      "helpers/accountDisabled.ts":
        "defines the error, and raises it for the error type a pose scripted",
      "helpers/graphqlRequest.ts": "the door of the direct calls: the one request function",
      "seams/serverCalls.ts":
        "the door of the sdk client: the client throws its own error, so one wrapper of its calls reads it",
    };

    expect(sourceFilesMatching(/throwIfAccountDisabled\(|new AccountDisabledError/)).toEqual(
      Object.keys(allowedPlaces).sort(),
    );
  });

  it("only the places that must decide something name a disabled account", () => {
    const allowedPlaces: Record<string, string> = {
      "helpers/accountDisabled.ts":
        "defines the error and its line, which the error carries to the top-level catch that prints every error",
      "helpers/throwError.ts":
        "the one error ending of every catch: it passes a disabled account through untouched",
      "helpers/graphqlRequest.ts": "the door of the direct calls: the one request function",
      "seams/serverCalls.ts": "the door of the sdk client: one wrapper of its calls reads the type",
      "commands/feedback/feedback.ts":
        "every other failure is worded as an unreachable service, which a disabled account is not",
      "commands/login/login.ts":
        "a disabled account is not a spent login: it must not start a new login",
      "commands/logout/logout.ts":
        "a disabled account keeps its saved login: logging out would only hide the reason",
      "helpers/waitForBuildResult.ts":
        "the `--wait` loop cannot throw: it hands the words back as its result",
    };

    expect(
      sourceFilesMatching(
        /AccountDisabledError|letAccountDisabledThrough|Your Sherlo account is disabled|ACCOUNT_DISABLED_MESSAGE/,
      ),
    ).toEqual(Object.keys(allowedPlaces).sort());
  });

  it("carries the one signed line, unreported, so the top-level catch prints it as it is", () => {
    const error = new AccountDisabledError();

    expect(error.message).toContain(SIGNED_LINE);
    expect(error).toMatchObject({ skipReporting: true });
  });

  it("names the disabled-account error so a log tells it from a plain error", () => {
    expect(new AccountDisabledError().name).toBe("AccountDisabledError");
  });

  it("names the error types of an sdk client error, bare or inside graphQLErrors", () => {
    expect(
      errorTypesOfClientError({ errorType: "A", graphQLErrors: [{ errorType: "B" }] }),
    ).toEqual(["A", "B"]);
    expect(errorTypesOfClientError(undefined)).toEqual([undefined]);
    expect(isAccountDisabled(["Other", "AccountDisabled"])).toBe(true);
    expect(isAccountDisabled([undefined, "Other"])).toBe(false);
  });

  it("raises a scripted error type of a pose as the real requests do", () => {
    expect(errorOfScriptedType("AccountDisabled")).toBeInstanceOf(AccountDisabledError);
    expect(errorOfScriptedType("boom").message).toBe("boom");
  });
});
