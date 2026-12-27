/**
 * The login is the only credential a person spends: what each command sends, and what it tells the
 * person when the service will not take it.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openOutsideWorld, type OutsideWorld } from "../../__tests__/outsideWorld";
import { NAME_OPTION, TEAM_OPTION, TEST_COMMAND } from "../../constants";
import type { InvalidatedConfig } from "../../types";
import { logIn } from "../init/steps";
import projectCreate from "../projectCreate";
import projectList from "../projectList";
import { resolvePushCredential } from "../shared";
import teamCreate from "../teamCreate";
import teamList from "../teamList";
import { checkGate } from "../test";

const LOGIN_TOKEN = "sht_savedlogintoken0000000000000000";
const PERSONAL_TOKEN = "sht_handmadepersonaltoken000000000";
const EMAIL = "anna@example.com";
const TEAM_ID = "tm000001";
const CONFIG = { projectId: `${TEAM_ID}/3` } as InvalidatedConfig;

const ACCOUNT_COMMANDS: Array<{ name: string; run: () => Promise<void> }> = [
  { name: "team create", run: () => teamCreate({ [NAME_OPTION]: "Acme" }) },
  { name: "team list", run: () => teamList() },
  {
    name: "project create",
    run: () => projectCreate({ [NAME_OPTION]: "Storefront", [TEAM_OPTION]: TEAM_ID }),
  },
  { name: "project list", run: () => projectList({ [TEAM_OPTION]: TEAM_ID }) },
];

let world: OutsideWorld;

beforeEach(async () => {
  world = await openOutsideWorld();
});

afterEach(() => world.close());

describe("the login as the credential", () => {
  it("account commands use the saved login, not SHERLO_PERSONAL_TOKEN", async () => {
    saveLogin();
    process.env.SHERLO_PERSONAL_TOKEN = PERSONAL_TOKEN;
    world.service.answer("createTeam", { id: TEAM_ID, name: "Acme" });
    world.service.answer("listTeams", [{ id: TEAM_ID, name: "Acme" }]);
    world.service.answer("createProject", { name: "Storefront", index: 3 });
    world.service.answer("listProjects", []);

    for (const command of ACCOUNT_COMMANDS) {
      const { error } = await world.run(command.run);
      expect(error?.message, command.name).toBeUndefined();
    }
    const push = await world.run(() => resolvePushCredential(TEST_COMMAND, CONFIG));

    for (const request of world.service.requests()) {
      expect(request.headers.authorization, request.operation).toContain(LOGIN_TOKEN);
    }
    expect(world.service.requests().length).toBeGreaterThanOrEqual(ACCOUNT_COMMANDS.length);
    expect(push.value).toMatchObject({ kind: "person", token: LOGIN_TOKEN });
  });

  it("a personal token in SHERLO_TOKEN is refused and never printed", async () => {
    saveLogin();
    process.env.SHERLO_TOKEN = PERSONAL_TOKEN;

    const { output, error } = await world.run(() => resolvePushCredential(TEST_COMMAND, CONFIG));

    expect(error?.message).toContain(
      "SHERLO_TOKEN wants a project token, and this is a personal token.",
    );
    expect(error?.message).toContain("`npx sherlo login`");
    expect(error?.message).not.toContain("--personal-token");
    expect(error?.message).not.toContain("SHERLO_PERSONAL_TOKEN");
    expect(output + error?.message).not.toContain(PERSONAL_TOKEN);
  });

  it("a login inside init never says to run init next", async () => {
    world.programs.on("browser");
    world.service.answer("startCliLogin", {
      loginId: "lg7Qm2Xa",
      pollSecret: "poll-secret",
      authorizeUrl: "https://app.sherlo.io/cli-login/lg7Qm2Xa",
      expiresAt: "2099-01-01T00:00:00.000Z",
    });
    world.service.answer("pollCliLogin", { status: "approved", email: EMAIL, token: LOGIN_TOKEN });

    const { output, error } = await world.run(() => logIn());

    expect(error).toBeUndefined();
    expect(output).toMatch(new RegExp(`Logged in +${EMAIL}`));
    expect(output).not.toContain("npx sherlo init");
    expect(output).not.toContain("Next:");
  });

  it("each refused login gets its own advice", async () => {
    for (const command of ACCOUNT_COMMANDS) {
      const { error } = await world.run(command.run);

      expect(error?.message, command.name).toBe(
        `ERROR: \`npx sherlo ${command.name}\` needs you to be logged in. Run \`npx sherlo login\`.\n`,
      );
    }
    const pushWithNothing = await world.run(() => resolvePushCredential(TEST_COMMAND, CONFIG));
    expect(pushWithNothing.error?.message).toContain(
      "On your own computer, run `npx sherlo login`.",
    );
    expect(pushWithNothing.error?.message).not.toMatch(/personal/i);
    expect(world.service.requests()).toEqual([]);

    saveLogin();
    world.service.route("POST", "/graphql", () => ({ status: 401 }));
    for (const command of ACCOUNT_COMMANDS) {
      const { error } = await world.run(command.run);

      expect(error?.message, command.name).toContain(
        "Sherlo no longer accepts the login saved on this computer.",
      );
      expect(error?.message, command.name).toContain("Run `npx sherlo login` to log in again.");
    }

    // A push is refused with the same 401 for a dead login and for a project that is not yours.
    const deadLogin = await world.run(askTheGate);
    expect(deadLogin.error?.message).toContain("Run `npx sherlo login` to log in again.");

    teamListStillAnswers();
    const wrongProject = await world.run(askTheGate);
    expect(wrongProject.error?.message).toContain("This project is not in your teams.");
    expect(wrongProject.error?.message).toContain('Check the "projectId" in sherlo.config.json.');
    expect(wrongProject.error?.message).not.toContain("npx sherlo login");

    world.service.route("POST", "/graphql", () => ({
      body: { errors: [{ errorType: "AccountDisabled", message: "disabled" }] },
    }));
    const push = {
      name: "push",
      run: async () => {
        await askTheGate();
      },
    };
    for (const command of [...ACCOUNT_COMMANDS, push]) {
      const { error } = await world.run(command.run);

      expect(error?.message, command.name).toBe(
        "ERROR: Your Sherlo account is disabled. Contact us at contact@sherlo.io.\n",
      );
    }
  });
});

function saveLogin(): void {
  world.savedLogins({ [world.service.url]: { token: LOGIN_TOKEN, email: EMAIL } });
}

/** A push's first question to the service, sent with the saved login. */
function askTheGate() {
  return checkGate({
    token: LOGIN_TOKEN,
    platformsToTest: ["android"],
    baseFingerprints: { android: "abc" },
    buildSettings: {} as never,
    gateMetadata: () => ({ derivedFrom: "none" }),
    projectIndex: 7,
    teamId: TEAM_ID,
  });
}

/** The service refuses everything with a 401 except the question which teams the login has. */
function teamListStillAnswers(): void {
  world.service.route("POST", "/graphql", ({ body }) =>
    body.toString().includes("listTeams") ? { body: { data: { listTeams: [] } } } : { status: 401 },
  );
}
