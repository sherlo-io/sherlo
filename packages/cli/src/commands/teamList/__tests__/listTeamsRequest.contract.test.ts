/**
 * Contract tests for the `listTeams` payload - the CLI -> api front door of
 * `sherlo team list`. No `teamId` here: `listTeams` is account-scoped, not
 * team-scoped, answered from the caller's own memberships - see
 * ../listTeamsRequest's header.
 *
 * No network: the request's effects are injected.
 */
import { describe, expect, it, vi } from "vitest";
import { SETUP_REQUEST_TIMEOUT_MS } from "../../../constants";
import listTeamsRequest, { ListTeamsAuthError, type ListTeamsEffects } from "../listTeamsRequest";

const ENDPOINT = "https://api.example.test/graphql";
const PERSONAL_TOKEN = "sht_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

const TEAMS = [
  { id: "team1234", name: "Acme", role: "owner", projectsCount: 2 },
  { id: "team5678", name: "Solo Co", role: "member", projectsCount: 0 },
];

function effectsAnswering(
  response: unknown,
  status = 200,
): ListTeamsEffects & { fetch: ReturnType<typeof vi.fn> } {
  const fetchSpy = vi.fn().mockResolvedValue({
    status,
    ok: status >= 200 && status < 300,
    statusText: "OK",
    json: async () => response,
  });

  return { fetch: fetchSpy as never, endpointUrl: () => ENDPOINT } as never;
}

/** The single request the function made, parsed. */
function sentRequest(effects: { fetch: ReturnType<typeof vi.fn> }) {
  const [url, init] = effects.fetch.mock.calls[0];
  return { url, init, body: JSON.parse(init.body as string) };
}

describe("listTeams on the wire and in failure", () => {
  it("waits the setup request timeout, and joins the service's error messages the way the other requests do", async () => {
    const effects = effectsAnswering({ data: { listTeams: TEAMS } });

    await listTeamsRequest({ personalToken: PERSONAL_TOKEN }, effects);

    expect(sentRequest(effects).init.timeout).toBe(SETUP_REQUEST_TIMEOUT_MS);

    await expect(
      listTeamsRequest(
        { personalToken: PERSONAL_TOKEN },
        effectsAnswering({ errors: [{ message: "first" }, {}, { message: "third" }] }),
      ),
    ).rejects.toThrow(/^first; unknown error; third$/);
  });
});

describe("listTeams payload", () => {
  it("sends no variables - this operation is account-scoped, not team-scoped", async () => {
    const effects = effectsAnswering({ data: { listTeams: TEAMS } });

    await listTeamsRequest({ personalToken: PERSONAL_TOKEN }, effects);

    const { body } = sentRequest(effects);

    expect(body.variables).toBeUndefined();
  });

  it("names listTeams as the first field, which is how the authorizer routes it", async () => {
    const effects = effectsAnswering({ data: { listTeams: TEAMS } });

    await listTeamsRequest({ personalToken: PERSONAL_TOKEN }, effects);

    const { body } = sentRequest(effects);
    const firstField = body.query.replace(/\s+/g, "").match(/{(\w+){/)?.[1];

    expect(firstField).toBe("listTeams");
  });

  it("carries the personal token in the Authorization envelope and in nothing else", async () => {
    const effects = effectsAnswering({ data: { listTeams: TEAMS } });

    await listTeamsRequest({ personalToken: PERSONAL_TOKEN }, effects);

    const { init, body } = sentRequest(effects);

    expect(JSON.parse(init.headers.Authorization)).toEqual({ authToken: PERSONAL_TOKEN });
    expect(JSON.stringify(body)).not.toContain(PERSONAL_TOKEN);
  });
});

describe("listTeams response", () => {
  it("maps the api shape to what render/teamList prints, with the caller's own non-null role", async () => {
    const effects = effectsAnswering({ data: { listTeams: TEAMS } });

    const list = await listTeamsRequest({ personalToken: PERSONAL_TOKEN }, effects);

    expect(list).toEqual({
      teams: [
        { id: "team1234", name: "Acme", projectCount: 2, role: "owner" },
        { id: "team5678", name: "Solo Co", projectCount: 0, role: "member" },
      ],
    });
  });

  it("asks for each team's scenes and agent skills flags and carries what the service answers", async () => {
    const effects = effectsAnswering({
      data: {
        listTeams: [
          { id: "a", name: "A", role: "owner", projectsCount: 1, featureFlags: { scenes: true } },
          {
            id: "b",
            name: "B",
            role: "owner",
            projectsCount: 1,
            featureFlags: { scenes: false, agentSkills: true },
          },
        ],
      },
    });

    const list = await listTeamsRequest({ personalToken: PERSONAL_TOKEN }, effects);

    expect(sentRequest(effects).body.query.replace(/\s+/g, "")).toContain(
      "featureFlags{scenesagentSkills}",
    );
    expect(list.teams[0].featureFlags).toEqual({ scenes: true, agentSkills: false });
    expect(list.teams[1].featureFlags).toEqual({ scenes: false, agentSkills: true });
  });

  it("uses projectsCount directly rather than counting a nested list", async () => {
    // No `projects` array in the response at all - `listTeams` never sends one;
    // a mapping that still reached for `team.projects.length` would throw here.
    const effects = effectsAnswering({
      data: { listTeams: [{ id: "team1234", name: "Acme", role: "owner", projectsCount: 5 }] },
    });

    const list = await listTeamsRequest({ personalToken: PERSONAL_TOKEN }, effects);

    expect(list.teams[0].projectCount).toBe(5);
  });

  it("answers an empty list rather than refusing when the caller belongs to no team", async () => {
    const effects = effectsAnswering({ data: { listTeams: [] } });

    const list = await listTeamsRequest({ personalToken: PERSONAL_TOKEN }, effects);

    expect(list.teams).toEqual([]);
  });

  it("treats a null listTeams the same as an empty list", async () => {
    const effects = effectsAnswering({ data: { listTeams: null } });

    const list = await listTeamsRequest({ personalToken: PERSONAL_TOKEN }, effects);

    expect(list.teams).toEqual([]);
  });

  it("maps a 401 to an auth error so the command can name the credential", async () => {
    const effects = effectsAnswering({}, 401);

    await expect(
      listTeamsRequest({ personalToken: PERSONAL_TOKEN }, effects),
    ).rejects.toBeInstanceOf(ListTeamsAuthError);
  });

  it("passes a non-auth GraphQL error through in the api's own words", async () => {
    const effects = effectsAnswering({
      errors: [{ errorType: "InternalError", message: "listTeams:unexpectedError" }],
    });

    await expect(listTeamsRequest({ personalToken: PERSONAL_TOKEN }, effects)).rejects.toThrow(
      "listTeams:unexpectedError",
    );
  });

  it("keeps the short words of a refusal, which setup can show as the reason a call failed", async () => {
    await expect(
      listTeamsRequest({ personalToken: PERSONAL_TOKEN }, effectsAnswering({}, 403)),
    ).rejects.toThrow(/^HTTP 403$/);

    await expect(
      listTeamsRequest(
        { personalToken: PERSONAL_TOKEN },
        effectsAnswering({ errors: [{ errorType: "UnauthorizedException", message: "no" }] }),
      ),
    ).rejects.toThrow(/^GraphQL authorization error$/);
  });

  it("names the service's own GraphQL answer so a log tells it from a plain error", async () => {
    const effects = effectsAnswering({ errors: [{ message: "listTeams:unexpectedError" }] });

    await expect(
      listTeamsRequest({ personalToken: PERSONAL_TOKEN }, effects),
    ).rejects.toMatchObject({ name: "ServiceAnswerError" });
  });
});
