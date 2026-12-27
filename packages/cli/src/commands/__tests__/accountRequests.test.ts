/**
 * What the team, project and "who am I" commands ask the service, and what they make of its
 * answers.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openOutsideWorld, type OutsideWorld } from "../../__tests__/outsideWorld";
import { NAME_OPTION, TEAM_OPTION } from "../../constants";
import { getAppDomain } from "../../helpers";
import {
  CreateProjectNameTooLongError,
  createProjectRequest,
  createTeamRequest,
  listProjectsRequest,
  listTeamsRequest,
  TeamNotFoundError,
  whoAmIRequest,
} from "../../seams";
import projectCreate from "../projectCreate";

const TOKEN = "sht_savedlogintoken0000000000000000";
const TEAM_ID = "tm000001";
const TEAM = {
  id: TEAM_ID,
  name: "Acme",
  role: "OWNER",
  projectsCount: 5,
  featureFlags: { scenes: true, agentSkills: false },
};
const PROJECT = { index: 3, name: "Storefront", buildsCount: 2, mainBranch: "main" };

let world: OutsideWorld;

beforeEach(async () => {
  world = await openOutsideWorld();
});

afterEach(() => world.close());

describe("the account requests", () => {
  it("each account request sends only what it must", async () => {
    const sent = serviceAnswers({
      createProject: { name: "Storefront", index: 3, apiTokenHash: "hash" },
      createTeam: { id: TEAM_ID, name: "Acme" },
      listTeams: [TEAM],
      listProjects: [PROJECT],
      whoAmI: { name: "Anna", email: "anna@example.com" },
    });
    const personalToken = TOKEN;

    expect(
      await createProjectRequest({ name: "Storefront", teamId: TEAM_ID, personalToken }),
    ).toEqual({ name: "Storefront", index: 3 });
    expect(await createTeamRequest({ name: "Acme", personalToken })).toEqual({
      id: TEAM_ID,
      name: "Acme",
    });
    expect(await listTeamsRequest({ personalToken })).toEqual({
      teams: [
        {
          id: TEAM_ID,
          name: "Acme",
          role: "OWNER",
          projectCount: 5,
          featureFlags: { scenes: true, agentSkills: false },
        },
      ],
    });
    expect(await listProjectsRequest({ teamId: TEAM_ID, personalToken })).toEqual({
      team: { id: TEAM_ID, name: "Acme" },
      projects: [{ index: 3, name: "Storefront", buildCount: 2, mainBranch: "main" }],
    });
    expect(await whoAmIRequest({ personalToken })).toEqual({
      name: "Anna",
      email: "anna@example.com",
    });

    const listTeams =
      "{ listTeams { id name role projectsCount featureFlags { scenes agentSkills } } }";
    // The service routes a request by its first field, and reads the team from the variables.
    expect(sent.map(({ selection, variables }) => [selection, variables])).toEqual([
      [
        "{ createProject(name: $name, teamId: $teamId) { name index } }",
        { name: "Storefront", teamId: TEAM_ID },
      ],
      ["{ createTeam(name: $name) { id name } }", { name: "Acme" }],
      [listTeams, undefined],
      [listTeams, undefined],
      [
        "{ listProjects(teamId: $teamId) { index name buildsCount mainBranch } }",
        { teamId: TEAM_ID },
      ],
      ["{ whoAmI { name email } }", {}],
    ]);
    for (const { authorization, body } of sent) {
      expect(JSON.parse(authorization)).toEqual({ authToken: TOKEN });
      expect(body).not.toContain(TOKEN);
    }
  });

  it("an answer with nothing in it is refused or read as empty", async () => {
    const answers: Record<string, unknown> = {};
    serviceAnswers(answers);
    const personalToken = TOKEN;

    await expect(
      createProjectRequest({ name: "Storefront", teamId: TEAM_ID, personalToken }),
    ).rejects.toThrow("The API answered without the project it created.");
    await expect(createTeamRequest({ name: "Acme", personalToken })).rejects.toThrow(
      "answered without the team",
    );
    await expect(whoAmIRequest({ personalToken })).rejects.toThrow("named no account.");
    expect(await listTeamsRequest({ personalToken })).toEqual({ teams: [] });

    answers.listTeams = [TEAM];
    expect((await listProjectsRequest({ teamId: TEAM_ID, personalToken })).projects).toEqual([]);

    answers.whoAmI = { name: "Anna", email: null };
    expect(await whoAmIRequest({ personalToken })).toEqual({ name: "Anna", email: null });
  });

  it("a project name too long is told apart", async () => {
    const message = "resolvers:mutations:createProject:tooLongName";
    world.service.refuse("createProject", { errorType: "Error", message: `${message}\nat x` });

    const asked = { name: "Storefront", teamId: TEAM_ID };
    const refused = await createProjectRequest({ ...asked, personalToken: TOKEN }).catch(
      (error) => error,
    );

    expect(refused).toBeInstanceOf(CreateProjectNameTooLongError);
    expect(refused.message).toBe(`${message}\nat x`);
    expect(refused.asked).toEqual(asked);
  });

  it("the service's own words about a refusal are passed on", async () => {
    world.service.refuse("createProject", { errorType: "Error", message: "name is empty" });

    await expect(
      createProjectRequest({ name: "", teamId: TEAM_ID, personalToken: TOKEN }),
    ).rejects.toThrow(/^name is empty$/);
  });

  it("a service that never answers is given up on", async () => {
    world.clock.freeze("2026-10-01T12:00:00.000Z");
    world.service.route("POST", "/graphql", () => new Promise<never>(() => {}));

    const asking = listTeamsRequest({ personalToken: TOKEN }).catch((error) => error);
    const gaveUp = await world.clock.passUntil(asking);

    expect(gaveUp.message).toContain("timeout");
  });

  it("a team that is not yours lists no projects", async () => {
    const sent = serviceAnswers({ listTeams: [TEAM] });

    const refused = await listProjectsRequest({ teamId: "tm000002", personalToken: TOKEN }).catch(
      (error) => error,
    );

    expect(refused).toBeInstanceOf(TeamNotFoundError);
    expect(refused.message).toContain(
      "Team `tm000002` was not found among the teams this token's owner belongs to.",
    );
    expect(sent).toHaveLength(1);
  });

  it("a new project answers its page address", async () => {
    world.savedLogins({ [world.service.url]: { token: TOKEN, email: "anna@example.com" } });
    world.service.answer("createProject", { name: "Storefront", index: 7 });

    const { exitCode, output } = await world.run(() =>
      projectCreate({ [NAME_OPTION]: "Storefront", [TEAM_OPTION]: TEAM_ID }),
    );

    expect(exitCode).toBe(0);
    expect(output).toContain(`${getAppDomain()}/project?t=${TEAM_ID}&p=7`);
  });
});

/** Answers each request by its first field, and records what was sent. */
function serviceAnswers(answers: Record<string, unknown>) {
  const sent: Array<{
    selection: string;
    variables: unknown;
    authorization: string;
    body: string;
  }> = [];

  world.service.route("POST", "/graphql", ({ body, headers }) => {
    const { query, variables } = JSON.parse(body.toString());
    const selection = query
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^[^{]*/, "");
    const field = selection.match(/\w+/)[0];
    sent.push({
      selection,
      variables,
      authorization: String(headers.authorization),
      body: body.toString(),
    });
    return { body: { data: { [field]: answers[field] ?? null } } };
  });

  return sent;
}
