/**
 * THE SDK CLIENT'S DOOR - every live call that goes through the sdk client fails as a disabled
 * account when the service answers with that error type, whichever way the client carries it.
 */
import { describe, expect, it, vi } from "vitest";

const sdkClientMock = vi.hoisted(() => ({
  error: undefined as unknown,
}));

vi.mock("@sherlo/sdk-client", () => ({
  default: () => ({
    joinBuild: async () => {
      throw sdkClientMock.error;
    },
    logOutCli: async () => {
      throw sdkClientMock.error;
    },
    sendFeedback: async () => {
      throw sdkClientMock.error;
    },
    startCliLogin: async () => {
      throw sdkClientMock.error;
    },
  }),
}));

import { AccountDisabledError } from "../../helpers/accountDisabled";
import { liveServerCalls } from "../serverCalls";
import { ServiceRefusedTokenError } from "../serviceRefusedToken";

const calls = {
  "a call with a project token": () => liveServerCalls.joinBuild({ token: "t" } as never),
  "the log out of a personal token": () => liveServerCalls.logOutCli({ personalToken: "t" }),
  "the feedback of a personal token": () =>
    liveServerCalls.sendFeedback({ personalToken: "t", context: {} } as never),
  "a call with no credential": () => liveServerCalls.startCliLogin(),
};

describe("the sdk client door of the live server calls", () => {
  for (const [name, call] of Object.entries(calls)) {
    it(`fails ${name} as a disabled account when the client error is typed so, bare or inside graphQLErrors`, async () => {
      sdkClientMock.error = { errorType: "AccountDisabled" };
      await expect(call()).rejects.toBeInstanceOf(AccountDisabledError);

      sdkClientMock.error = { graphQLErrors: [{ errorType: "AccountDisabled" }] };
      await expect(call()).rejects.toBeInstanceOf(AccountDisabledError);
    });
  }

  it("fails a call as a disabled account even when the client error also carries a 401", async () => {
    sdkClientMock.error = { networkError: { statusCode: 401 }, errorType: "AccountDisabled" };

    await expect(liveServerCalls.joinBuild({ token: "t" } as never)).rejects.toBeInstanceOf(
      AccountDisabledError,
    );
    await expect(liveServerCalls.logOutCli({ personalToken: "t" })).rejects.toBeInstanceOf(
      AccountDisabledError,
    );
  });

  it("hands any other client error on as it is, and a refused token as a refused token", async () => {
    const other = new Error("network down");
    sdkClientMock.error = other;
    await expect(liveServerCalls.joinBuild({ token: "t" } as never)).rejects.toBe(other);

    sdkClientMock.error = { networkError: { statusCode: 401 } };
    await expect(liveServerCalls.logOutCli({ personalToken: "t" })).rejects.toBeInstanceOf(
      ServiceRefusedTokenError,
    );
  });
});
