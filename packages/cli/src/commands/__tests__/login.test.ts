/** `sherlo login`, run against the fake service: what a person reads and what is saved. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { savedLogins } from "../../seams";
import { openOutsideWorld, type OutsideWorld } from "../../__tests__/outsideWorld";
import login from "../login";

const TOKEN = "sht_newlogintoken000000000000000000";
const OLD_TOKEN = "sht_oldlogintoken000000000000000000";
const EMAIL = "anna@example.com";
const NOW = "2026-10-01T12:00:00.000Z";
const LATER = "2026-10-01T13:00:00.000Z";

let world: OutsideWorld;

beforeEach(async () => {
  world = await openOutsideWorld();
  world.programs.on("browser");
});

afterEach(() => world.close());

describe("sherlo login", () => {
  it("the saved token is never printed", async () => {
    serviceStartsLogin();
    serviceAnswersPoll({ status: "approved", email: EMAIL, token: TOKEN });
    world.service.answer("listTeams", []);

    const loggingIn = await world.run(login);
    const alreadyIn = await world.run(login);

    expect(saved()).toEqual({ token: TOKEN, email: EMAIL });
    expect(loggingIn.output).toContain(`Logged in as ${EMAIL}`);
    expect(alreadyIn.output).toContain(`Already logged in as ${EMAIL}`);
    expect(loggingIn.output + alreadyIn.output).not.toContain(TOKEN);
  });

  it("a login names npx sherlo init as the next step", async () => {
    serviceStartsLogin();
    serviceAnswersPoll({ status: "approved", email: EMAIL, token: TOKEN });

    const { output } = await world.run(login);

    expect(output.indexOf("Next: run `npx sherlo init`")).toBeGreaterThan(
      output.indexOf(`Logged in as ${EMAIL}`),
    );
  });

  it("already logged in starts no second login", async () => {
    world.savedLogins({ [world.service.url]: { token: TOKEN, email: EMAIL } });
    world.service.answer("listTeams", []);

    const { exitCode, output } = await world.run(login);

    expect(exitCode).toBe(0);
    expect(output).toContain(`Already logged in as ${EMAIL}`);
    expect(world.service.requests("startCliLogin")).toEqual([]);
  });

  it("a disabled account keeps the saved login", async () => {
    world.savedLogins({ [world.service.url]: { token: OLD_TOKEN, email: EMAIL } });
    world.service.refuse("listTeams", { errorType: "AccountDisabled", message: "disabled" });

    const { exitCode, error } = await world.run(login);

    expect(exitCode).toBe(1);
    expect(error?.message).toContain(
      "ERROR: Your Sherlo account is disabled. Contact us at contact@sherlo.io.",
    );
    expect(saved()).toEqual({ token: OLD_TOKEN, email: EMAIL });
    expect(world.service.requests("startCliLogin")).toEqual([]);
  });

  it("a refused saved login starts a new one", async () => {
    world.savedLogins({ [world.service.url]: { token: OLD_TOKEN, email: EMAIL } });
    world.service.refuse("listTeams", { errorType: "UnauthorizedException", message: "no" });
    serviceStartsLogin();
    serviceAnswersPoll({ status: "approved", email: EMAIL, token: TOKEN });

    const { exitCode, output } = await world.run(login);

    expect(exitCode).toBe(0);
    expect(output).toContain(`Logged in as ${EMAIL}`);
    expect(output).not.toContain("Already logged in");
    expect(saved()).toEqual({ token: TOKEN, email: EMAIL });
  });

  it("an expired or unreadable expiry ends the wait", async () => {
    serviceAnswersPoll({ status: "pending" });

    for (const expiresAt of ["2000-01-01T00:00:00.000Z", "not a time"]) {
      serviceStartsLogin(expiresAt);

      const { exitCode, error } = await world.run(login);

      expect(exitCode).toBe(1);
      expect(error?.message).toContain("The login link expired before anyone clicked Authorize.");
      expect(error?.message).toContain("Run `npx sherlo login` to start a new one.");
      expect(error?.message).not.toMatch(/\d{1,2}:\d{2}|UTC|minutes/);
    }
  });

  it("the wait lasts until the service's own expiry", async () => {
    world.clock.freeze(NOW);
    serviceStartsLogin(LATER);
    world.service.answer("pollCliLogin", () => {
      if (world.service.requests("pollCliLogin").length > 1) {
        return { status: "approved", email: EMAIL, token: TOKEN };
      }
      vi.setSystemTime(new Date("2026-10-01T12:45:00.000Z"));
      return { status: "pending" };
    });

    const { output } = await world.clock.passUntil(world.run(login));

    expect(output).toContain(`Logged in as ${EMAIL}`);
  });

  it("the wait spins on a terminal and is a plain line elsewhere", async () => {
    serviceStartsLogin();
    serviceAnswersPoll({ status: "approved", email: EMAIL, token: TOKEN });
    const spinnerFrame = /[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏] Waiting for you to click Authorize\.\.\./;

    const piped = await world.run(login);
    world.savedLogins({});
    world.terminal({ isTTY: true, columns: 100 });
    const onTerminal = await world.run(login);

    expect(piped.output).toContain("Waiting for you to click Authorize...");
    expect(piped.output).not.toMatch(spinnerFrame);
    expect(onTerminal.output).toMatch(spinnerFrame);
  });
});

function serviceStartsLogin(expiresAt = "2099-01-01T00:00:00.000Z"): void {
  world.service.answer("startCliLogin", {
    loginId: "lg7Qm2Xa",
    pollSecret: "poll-secret",
    authorizeUrl: "https://app.sherlo.io/cli-login/lg7Qm2Xa",
    expiresAt,
  });
}

function serviceAnswersPoll(answer: { status: string; email?: string; token?: string }): void {
  world.service.answer("pollCliLogin", answer);
}

function saved() {
  return savedLogins().read(world.service.url);
}
