/** `sherlo logout`, run against the fake service. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { savedLogins } from "../../seams";
import { openOutsideWorld, type OutsideWorld } from "../../__tests__/outsideWorld";
import logout from "../logout";

const OTHER_ADDRESS = "https://api.other.sherlo.io/graphql";
const ANNA = { token: "sht_annalogintoken00000000000000000", email: "anna@example.com" };
const BOB = { token: "sht_boblogintoken000000000000000000", email: "bob@example.com" };

let world: OutsideWorld;

beforeEach(async () => {
  world = await openOutsideWorld();
});

afterEach(() => world.close());

describe("sherlo logout", () => {
  it("logout ends the login on the service before deleting it", async () => {
    world.savedLogins({ [world.service.url]: ANNA, [OTHER_ADDRESS]: BOB });
    let savedWhenTheServiceWasAsked: unknown;
    world.service.answer("logOutCli", () => {
      savedWhenTheServiceWasAsked = saved();
      return true;
    });

    const { exitCode, output } = await world.run(logout);

    expect(exitCode).toBe(0);
    expect(savedWhenTheServiceWasAsked).toEqual(ANNA);
    expect(world.service.requests("logOutCli")[0].headers.authorization).toBe(ANNA.token);
    expect(saved()).toBeUndefined();
    expect(saved(OTHER_ADDRESS)).toEqual(BOB);
    expect(output).toContain(`Logged out ${ANNA.email}`);
  });

  it("an already ended login is a normal logout", async () => {
    world.savedLogins({ [world.service.url]: ANNA });
    world.service.refuse("logOutCli", { errorType: "UnauthorizedException", message: "no" });

    const { exitCode, output } = await world.run(logout);

    expect(exitCode).toBe(0);
    expect(output).toContain(`Logged out ${ANNA.email}`);
    expect(output).not.toContain("could not be reached");
    expect(saved()).toBeUndefined();
  });

  it("a disabled account keeps the saved login", async () => {
    world.savedLogins({ [world.service.url]: ANNA });
    world.service.refuse("logOutCli", { errorType: "AccountDisabled", message: "disabled" });

    const { exitCode, error } = await world.run(logout);

    expect(exitCode).toBe(1);
    expect(error?.message).toContain(
      "Your Sherlo account is disabled. Contact us at contact@sherlo.io.",
    );
    expect(error?.message).not.toContain("could not be reached");
    expect(saved()).toEqual(ANNA);
  });

  it("nothing saved exits 0", async () => {
    const { exitCode, output } = await world.run(logout);

    expect(exitCode).toBe(0);
    expect(output).toContain("Not logged in");
    expect(output).toContain("Run `npx sherlo login` to log in.");
    expect(world.service.requests()).toEqual([]);
  });
});

function saved(address = world.service.url) {
  return savedLogins().read(address);
}
