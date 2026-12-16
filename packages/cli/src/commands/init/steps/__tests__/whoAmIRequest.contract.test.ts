/**
 * Contract tests for the `whoAmI` payload: what setup sends to learn whose login it holds, and how
 * it reads the answer. No network: the request's effects are injected.
 */
import fetch from "node-fetch";
import { describe, expect, it, vi } from "vitest";
import { GRAPHQL_ERRORS_PREFIX, postGraphql } from "../../../../helpers/graphqlRequest";
import { ListTeamsAuthError } from "../../../teamList/listTeamsRequest";
import whoAmIRequest from "../whoAmIRequest";

vi.mock("node-fetch", () => ({ default: vi.fn() }));

const fetchMock = vi.mocked(fetch);
const ENDPOINT = "https://api.example.test/graphql";
const PERSONAL_TOKEN = `sht_${"a".repeat(32)}`;

function effectsAnswering(response: unknown, status = 200) {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({
    status,
    ok: status >= 200 && status < 300,
    statusText: "OK",
    json: async () => response,
  } as never);

  return { endpointUrl: () => ENDPOINT };
}

describe("whoAmI payload", () => {
  it("names whoAmI as the first field, which is how the authorizer routes it", async () => {
    const effects = effectsAnswering({
      data: { whoAmI: { name: "Anna", email: "a@example.test" } },
    });

    await whoAmIRequest({ personalToken: PERSONAL_TOKEN }, effects);

    const [url, init] = fetchMock.mock.calls[0] as [string, any];
    const body = JSON.parse(init.body as string);

    expect(url).toBe(ENDPOINT);
    expect(body.variables).toEqual({});
    expect(body.query.replace(/\s+/g, "").match(/{(\w+){/)?.[1]).toBe("whoAmI");
  });

  it("carries the login in the Authorization envelope and in nothing else", async () => {
    const effects = effectsAnswering({
      data: { whoAmI: { name: "Anna", email: "a@example.test" } },
    });

    await whoAmIRequest({ personalToken: PERSONAL_TOKEN }, effects);

    const [, init] = fetchMock.mock.calls[0] as [string, any];

    expect(JSON.parse(init.headers.Authorization)).toEqual({ authToken: PERSONAL_TOKEN });
    expect(init.body).not.toContain(PERSONAL_TOKEN);
  });
});

describe("whoAmI response", () => {
  it("answers the name and the email", async () => {
    const effects = effectsAnswering({
      data: { whoAmI: { name: "Anna", email: "a@example.test" } },
    });

    expect(await whoAmIRequest({ personalToken: PERSONAL_TOKEN }, effects)).toEqual({
      name: "Anna",
      email: "a@example.test",
    });
  });

  it("an account with no email is read as no email, never as the word null", async () => {
    for (const email of [null, undefined, ""]) {
      const effects = effectsAnswering({ data: { whoAmI: { name: "Anna", email } } });

      expect(await whoAmIRequest({ personalToken: PERSONAL_TOKEN }, effects)).toEqual({
        name: "Anna",
        email: null,
      });
    }
  });

  it("reads a refused login, by status or by GraphQL error, as the same auth error the team list raises", async () => {
    await expect(
      whoAmIRequest({ personalToken: PERSONAL_TOKEN }, effectsAnswering({}, 401)),
    ).rejects.toBeInstanceOf(ListTeamsAuthError);

    await expect(
      whoAmIRequest(
        { personalToken: PERSONAL_TOKEN },
        effectsAnswering({ errors: [{ errorType: "UnauthorizedException", message: "no" }] }),
      ),
    ).rejects.toBeInstanceOf(ListTeamsAuthError);
  });

  it("reads the service's errors through the prefix the request writes", async () => {
    const errors = [{ message: "one" }, { message: "two" }];
    const effects = effectsAnswering({ errors });

    await expect(whoAmIRequest({ personalToken: PERSONAL_TOKEN }, effects)).rejects.toThrow(
      /^one; two$/,
    );

    effectsAnswering({ errors });
    await expect(
      postGraphql({
        endpointUrl: ENDPOINT,
        apiToken: PERSONAL_TOKEN,
        query: "query x { x }",
        variables: {},
      }),
    ).rejects.toThrow(`${GRAPHQL_ERRORS_PREFIX}${JSON.stringify(errors)}`);
  });

  it("joins the service's error messages the way the other requests do", async () => {
    await expect(
      whoAmIRequest(
        { personalToken: PERSONAL_TOKEN },
        effectsAnswering({ errors: [{ message: "first" }, {}, { message: "third" }] }),
      ),
    ).rejects.toThrow(/^first; unknown error; third$/);
  });

  it("fails with the service words for any other error, and for an answer naming no account", async () => {
    await expect(
      whoAmIRequest(
        { personalToken: PERSONAL_TOKEN },
        effectsAnswering({ errors: [{ message: "boom" }] }),
      ),
    ).rejects.toThrow(/^boom$/);

    const notARefusal = whoAmIRequest(
      { personalToken: PERSONAL_TOKEN },
      effectsAnswering({ errors: [{ errorType: "AuthorNotFound", message: "no such author" }] }),
    );

    await expect(notARefusal).rejects.not.toBeInstanceOf(ListTeamsAuthError);
    await expect(notARefusal).rejects.toThrow(/^no such author$/);

    await expect(
      whoAmIRequest(
        { personalToken: PERSONAL_TOKEN },
        effectsAnswering({ data: { whoAmI: null } }),
      ),
    ).rejects.toThrow("named no account");
  });
});
