import path from "path";
import { format } from "util";
import { describe, expect, it, vi } from "vitest";
import getAppDomain from "../../../../helpers/getAppDomain";
import {
  installProjectFiles,
  posedProjectFiles,
  type PosedFiles,
} from "../../../../seams/projectFiles";
import {
  installServerCalls,
  posedServerCalls,
  type ScriptedCall,
} from "../../../../seams/serverCalls";
import checkProject from "../checkProject";
import teamAndProject, { type SettledProject } from "../teamAndProject";
import type { Person } from "../logIn";

const TOKEN = "sht_savedlogintoken0000000000000000";
const PERSON: Person = { login: { email: "anna@example.com", token: TOKEN }, isSaved: true };

const ACME = { id: "tm000001", name: "Acme", projectCount: 2, role: "owner" };
const SOLO = { id: "tm000002", name: "Solo Co", projectCount: 0, role: "member" };

function listTeams(...teams: (typeof ACME)[]): ScriptedCall {
  return { call: "listTeams", with: {}, answer: { teams } };
}

function createProject(teamId: string, name: string, index = 1): ScriptedCall {
  return { call: "createProject", with: { teamId, name }, answer: { name, index } };
}

/** WHICH TEAM AND PROJECT SETUP USES, on posed server calls and a posed project folder. */
describe("which team and project setup uses", () => {
  describe("the team", () => {
    it("setup uses the team --team names", async () => {
      const run = await runTeamAndProject({
        files: { "package.json": { name: "storefront" } },
        api: () => [listTeams(ACME, SOLO), createProject(SOLO.id, "storefront", 5)],
        flags: { teamFlag: SOLO.id },
      });

      expect(run.refusal).toBeUndefined();
      expect(run.settled?.projectId).toBe(`${SOLO.id}/5`);
      expect(run.printed).toContain("Solo Co");
      expect(run.printed).not.toContain("Acme");
    });

    it("setup uses the person's only team", async () => {
      const run = await runTeamAndProject({
        files: { "package.json": { name: "storefront" } },
        api: () => [listTeams(ACME), createProject(ACME.id, "storefront", 3)],
      });

      expect(run.refusal).toBeUndefined();
      expect(run.settled?.projectId).toBe(`${ACME.id}/3`);
      expect(run.printed).toContain("Acme");
    });

    it("setup in several teams with no --team stops, listing the teams and the command that names one", async () => {
      const run = await runTeamAndProject({
        files: { "package.json": { name: "storefront" } },
        // No project is made: the script holds no createProject, so a made one would be refused.
        api: () => [listTeams(ACME, SOLO)],
      });

      expect(run.settled).toBeUndefined();
      expect(run.refusal).toContain("You're in 2 teams, so setup can't choose one for you");
      expect(run.refusal).toContain("Acme");
      expect(run.refusal).toContain(ACME.id);
      expect(run.refusal).toContain("Solo Co");
      expect(run.refusal).toContain("--team <id>");
    });
  });

  describe("the project", () => {
    it("setup refuses a --project that is no project by its value, in the first step, before any login", async () => {
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

      try {
        await expect(checkProject("not-a-project")).rejects.toThrow(/`not-a-project`/);
        // A project is a team id, a slash and a number: its parts alone are not one.
        await expect(checkProject("tm000001/")).rejects.toThrow(/`tm000001\/`/);
        // The first step's own red line stands above the refusal.
        expect(plain(logSpy.mock.calls.map((call) => String(call[0])).join("\n"))).toContain(
          "Checking the app failed",
        );
      } finally {
        logSpy.mockRestore();
      }
    });

    it("setup uses the project the config names", async () => {
      const run = await runTeamAndProject({
        files: { "sherlo.config.json": { projectId: `${ACME.id}/3` } },
        // Looked up by name, never made again: no team list and no createProject is scripted.
        api: () => [
          {
            call: "listProjects",
            with: { teamId: ACME.id },
            answer: {
              team: { id: ACME.id, name: ACME.name },
              projects: [{ index: 3, name: "Checkout", buildCount: 4, mainBranch: null }],
            },
          },
        ],
      });

      expect(run.refusal).toBeUndefined();
      expect(run.settled?.projectId).toBe(`${ACME.id}/3`);
      expect(run.settled?.projectPageUrl).toBe(`${getAppDomain()}/project?t=${ACME.id}&p=3`);
      expect(run.printed).toContain("Checkout");
    });

    it("a given team makes a new project in that team, even when the config names one", async () => {
      const run = await runTeamAndProject({
        files: {
          "package.json": { name: "storefront" },
          "sherlo.config.json": { projectId: `${ACME.id}/3` },
        },
        // The config's project is never looked up: no listProjects is scripted, so a read is refused.
        api: () => [listTeams(ACME, SOLO), createProject(SOLO.id, "storefront", 5)],
        flags: { teamFlag: SOLO.id },
      });

      expect(run.refusal).toBeUndefined();
      expect(run.settled?.projectId).toBe(`${SOLO.id}/5`);
      expect(run.printed).not.toContain("Checkout");
    });

    it("setup names a new project from app.json's expo.name, then package.json's name, then the folder", async () => {
      const fromExpo = await runTeamAndProject({
        files: { "app.json": { expo: { name: "Expo Name" } }, "package.json": { name: "pkg" } },
        api: () => [listTeams(ACME), createProject(ACME.id, "Expo Name")],
      });
      const fromPackage = await runTeamAndProject({
        files: { "package.json": { name: "pkg" } },
        api: () => [listTeams(ACME), createProject(ACME.id, "pkg")],
      });
      const fromFolder = await runTeamAndProject({
        files: {},
        api: (root) => [listTeams(ACME), createProject(ACME.id, path.basename(root))],
      });

      expect(fromExpo.refusal).toBeUndefined();
      expect(fromPackage.refusal).toBeUndefined();
      expect(fromFolder.refusal).toBeUndefined();
    });
  });

  describe("an account with no email", () => {
    const NO_EMAIL = { call: "whoAmI", with: {}, answer: { name: "Anna", email: null } };

    it("a project the account cannot reach is refused naming the account by its name, never as null", async () => {
      const run = await runTeamAndProject({
        files: { "sherlo.config.json": { projectId: `${ACME.id}/3` } },
        api: () => [
          {
            call: "listProjects",
            with: { teamId: ACME.id },
            answer: { error: "no such team", errorName: "TeamNotFoundError" },
          },
          NO_EMAIL as unknown as ScriptedCall,
        ],
      });

      expect(run.refusal).toContain(`Anna has no access to project ${ACME.id}/3`);
      expect(run.refusal).toContain("Open it signed in as Anna.");
      expect(run.refusal).not.toMatch(/null|undefined/);
    });

    it("a project the role cannot create is refused naming the account by its name, never as null", async () => {
      const run = await runTeamAndProject({
        files: { "package.json": { name: "storefront" } },
        api: () => [
          listTeams(ACME),
          {
            call: "createProject",
            with: { teamId: ACME.id, name: "storefront" },
            answer: { error: "refused", errorName: "CreateProjectAuthError" },
          },
          listTeams(ACME),
          NO_EMAIL as unknown as ScriptedCall,
        ],
      });

      expect(run.refusal).toContain("Anna can't create projects in Acme");
      expect(run.refusal).not.toMatch(/null|undefined/);
    });
  });

  describe("a whoAmI the service fails", () => {
    const WHO_AM_I_DOWN = {
      call: "whoAmI",
      with: {},
      answer: { error: "service down" },
    } as unknown as ScriptedCall;

    it("stops the project lookup at its own step with the service words", async () => {
      const run = await runTeamAndProject({
        files: { "sherlo.config.json": { projectId: `${ACME.id}/3` } },
        api: () => [
          {
            call: "listProjects",
            with: { teamId: ACME.id },
            answer: { error: "no such team", errorName: "TeamNotFoundError" },
          },
          WHO_AM_I_DOWN,
        ],
      });

      expect(run.printed).toContain("Finding the project failed");
      expect(run.refusal).toContain("service down");
    });

    it("stops the new team at its own step with the service words", async () => {
      const run = await runTeamAndProject({
        files: { "package.json": { name: "storefront" } },
        api: () => [{ call: "listTeams", with: {}, answer: { teams: [] } }, WHO_AM_I_DOWN],
      });

      expect(run.printed).toContain("Creating a team failed");
      expect(run.refusal).toContain("service down");
    });

    it("reads a refused whoAmI in the project lookup and in the new team as a dead login", async () => {
      const WHO_AM_I_REFUSED = {
        call: "whoAmI",
        with: {},
        answer: { error: "who refused", errorName: "ListTeamsAuthError" },
      } as unknown as ScriptedCall;

      const lookup = await runTeamAndProject({
        files: { "sherlo.config.json": { projectId: `${ACME.id}/3` } },
        api: () => [
          {
            call: "listProjects",
            with: { teamId: ACME.id },
            answer: { error: "no such team", errorName: "TeamNotFoundError" },
          },
          WHO_AM_I_REFUSED,
        ],
      });
      const newTeam = await runTeamAndProject({
        files: { "package.json": { name: "storefront" } },
        api: () => [{ call: "listTeams", with: {}, answer: { teams: [] } }, WHO_AM_I_REFUSED],
      });

      for (const run of [lookup, newTeam]) {
        expect(run.refusal).toContain("Sherlo refused this login");
        expect(run.refusal).not.toContain("who refused");
      }
    });

    it("stops the new project at its own step, and reads a refused whoAmI there as the service words, not a dead login", async () => {
      const run = await runTeamAndProject({
        files: { "package.json": { name: "storefront" } },
        api: () => [
          listTeams(ACME),
          {
            call: "createProject",
            with: { teamId: ACME.id, name: "storefront" },
            answer: { error: "refused", errorName: "CreateProjectAuthError" },
          },
          listTeams(ACME),
          {
            call: "whoAmI",
            with: {},
            answer: { error: "who refused", errorName: "ListTeamsAuthError" },
          } as unknown as ScriptedCall,
        ],
      });

      expect(run.printed).toContain("Creating the project failed");
      expect(run.refusal).toContain("who refused");
    });
  });
});

/** Run the step as the saved login, and answer what it settled, printed and refused with. */
async function runTeamAndProject({
  files,
  api,
  flags = {},
}: {
  files: PosedFiles;
  /** The service's answers, given the project folder's path (the last name a new project falls back to). */
  api: (root: string) => ScriptedCall[];
  flags?: { teamFlag?: string; projectFlag?: string };
}) {
  const folder = posedProjectFiles(files);
  const uninstall = [
    installProjectFiles(folder),
    installServerCalls(posedServerCalls(api(folder.root()))),
  ];

  let printed = "";
  const record = (...args: unknown[]) => {
    printed += `${format(...args)}\n`;
  };
  const logSpy = vi.spyOn(console, "log").mockImplementation(record);

  let settled: SettledProject | undefined;
  let refusal: string | undefined;
  try {
    settled = await teamAndProject(PERSON, {
      teamFlag: flags.teamFlag,
      projectFlag: flags.projectFlag,
    });
  } catch (error) {
    refusal = plain((error as Error).message);
  } finally {
    logSpy.mockRestore();
    for (const undo of uninstall.reverse()) undo();
    folder.remove();
  }

  return { settled, printed: plain(printed), refusal };
}

/** Text with its colour taken off, for a case about words rather than styling. */
function plain(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\x1b\[[0-9;]*[A-Za-z]/g, "");
}
