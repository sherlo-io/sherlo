/**
 * What a scene sets besides its fakes: the moment its clock reads, and the fields its objects start
 * with.
 */
import { __resetPhone, __setPhone } from "../../__tests__/__mocks__/react-native";

const MOMENT = "2020-01-02T03:04:05.000Z";

afterEach(() => __resetPhone());

async function appStarting(mode: "testing" | "default") {
  __setPhone({ constants: { mode } });
  vi.resetModules();
  return { ...(await import("..")), ...(await import("../../storyMocks")) };
}

it("a fixed clock answers now, leaves a given date alone and is restored", async () => {
  const app = await appStarting("testing");

  app.activateSceneMocks(
    "scene",
    [{ mocks: [app.mockClock(MOMENT)], origin: "scene file" }],
    __filename,
  );

  expect(new Date().toISOString()).toBe(MOMENT);
  expect(Date.now()).toBe(Date.parse(MOMENT));
  expect(new Date("2021-06-07T08:09:10.000Z").toISOString()).toBe("2021-06-07T08:09:10.000Z");
  expect(new Date(2021, 5, 7).getFullYear()).toBe(2021);

  app.activateSceneMocks("next", [], __filename);

  expect(new Date().toISOString()).not.toBe(MOMENT);
  expect(Date.now()).toBeGreaterThan(Date.parse(MOMENT));
});

it("an ordinary app keeps the real clock", async () => {
  const app = await appStarting("default");
  const realDate = Date;

  app.activateSceneMocks(
    "scene",
    [{ mocks: [app.mockClock(MOMENT)], origin: "scene file" }],
    __filename,
  );

  expect(Date).toBe(realDate);
  expect(Date.now()).toBeGreaterThan(Date.parse(MOMENT));
});

it("a start state writes its fields, keeps the other nested ones and is undone after the scene", async () => {
  const app = await appStarting("testing");
  const fresh = () => ({ token: null as string | null, user: { id: "nobody", name: "Nobody" } });
  const client = fresh();

  app.activateSceneMocks(
    "scene",
    [
      {
        startStates: [app.startState(client, { token: "abc", user: { id: "ada" } })],
        origin: "scene file",
      },
    ],
    __filename,
  );

  expect(client).toEqual({ token: "abc", user: { id: "ada", name: "Nobody" } });

  app.activateSceneMocks("next", [], __filename);

  expect(client).toEqual(fresh());
});
