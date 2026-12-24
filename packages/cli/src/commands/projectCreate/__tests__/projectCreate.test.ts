/**
 * `sherlo project create` end to end on posed server calls: the page it names for the new project.
 */
import { describe, expect, it, vi } from "vitest";
import getAppDomain from "../../../helpers/getAppDomain";
import { captureTranscript } from "../../../helpers/transcriptSink";
import { installServerCalls, posedServerCalls } from "../../../seams/serverCalls";
import projectCreate from "../projectCreate";

vi.mock("../../shared", () => ({
  resolveLogin: () => ({ email: "anna@example.com", token: "sht_savedlogintoken0000000000000000" }),
  resolveTeamId: (teamId: string) => teamId,
  refuseRejectedLogin: () => {
    throw new Error("the login was refused");
  },
}));

describe("sherlo project create", () => {
  it("names the new project's page by its team and its number", async () => {
    const uninstall = installServerCalls(
      posedServerCalls([
        {
          call: "createProject",
          with: { teamId: "tm000001", name: "Design System" },
          answer: { name: "Design System", index: 7 },
        },
      ]),
    );

    try {
      const { stdout } = await captureTranscript(() =>
        projectCreate({ name: "Design System", team: "tm000001" }),
      );

      expect(stdout).toContain(`${getAppDomain()}/project?t=tm000001&p=7`);
    } finally {
      uninstall();
    }
  });
});
