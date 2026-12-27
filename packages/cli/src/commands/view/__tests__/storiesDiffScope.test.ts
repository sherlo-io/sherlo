/**
 * THE LIST OF EVERY STORY that `sherlo view <n> --json` prints for each platform: read page by
 * page, and marked when it is not whole.
 *
 * The command runs for real against the faked outside world.
 */
import { PROJECT_API_TOKEN_LENGTH } from "@sherlo/shared";
import { afterEach, beforeEach, expect, it } from "vitest";
import { openOutsideWorld, type OutsideWorld } from "../../../__tests__/outsideWorld";
import {
  CAPTURED_STORY,
  REUSED_STORY,
} from "../../../helpers/__tests__/support/storiesDiffScopeFixture";
import view from "..";

let world: OutsideWorld;

beforeEach(async () => {
  world = await openOutsideWorld();
  world.project({ "sherlo.config.json": { devices: [{ id: "pixel.7", osVersion: "14" }] } });
  process.env.SHERLO_TOKEN = `${"s".repeat(PROJECT_API_TOKEN_LENGTH)}tm0000017`;
  world.service.answer("getBuildStatus", {
    runStatus: "finished",
    platforms: { ios: { arrived: true } },
  });
});
afterEach(() => world.close());

async function viewJson() {
  const run = await world.run(() => view("7", { json: true } as never));
  expect(run.error).toBeUndefined();
  return { exitCode: run.exitCode, platforms: JSON.parse(run.output).platforms };
}

const ids = (stories: { storyId: string }[]) => stories.map(({ storyId }) => storyId);

it("every page of the story list is read", async () => {
  const last = { ...CAPTURED_STORY, storyId: "on-the-last-page" };
  world.service.answer("getStoriesDiffScope", ({ after }) => {
    if (!after) return { isCut: true, nextAfter: "ios#2", stories: [CAPTURED_STORY] };
    if (after === "ios#2") return { isCut: true, nextAfter: "ios#3", stories: [REUSED_STORY] };
    return { isCut: false, stories: [last] };
  });

  const { platforms, exitCode } = await viewJson();

  expect(ids(platforms.ios.diffScopeStories)).toEqual(ids([CAPTURED_STORY, REUSED_STORY, last]));
  expect(platforms.ios.diffScopeStoriesIncomplete).toBeUndefined();
  expect(exitCode).toBe(0);
  expect(
    world.service.requests("getStoriesDiffScope").map(({ variables }) => variables),
  ).toMatchObject([
    { platform: "ios" },
    { platform: "ios", after: "ios#2" },
    { platform: "ios", after: "ios#3" },
  ]);
});

it("a cut off list is marked incomplete", async () => {
  world.service.answer("getStoriesDiffScope", { isCut: true, stories: [CAPTURED_STORY] });
  const cut = await viewJson();
  expect(cut.platforms.ios.diffScopeStoriesIncomplete).toBe("noNextPage");
  expect(cut.exitCode).toBe(2);

  let pages = 0;
  world.service.route("POST", "/graphql", ({ body }) => {
    if (!String(body).includes("getStoriesDiffScope")) {
      const platforms = { ios: { arrived: true } };
      return { body: { data: { getBuildStatus: { runStatus: "finished", platforms } } } };
    }
    return pages++ === 0
      ? {
          body: {
            data: {
              getStoriesDiffScope: { isCut: true, nextAfter: "ios#2", stories: [CAPTURED_STORY] },
            },
          },
        }
      : { status: 500 };
  });
  const failed = await viewJson();
  expect(failed.platforms.ios.diffScopeStoriesIncomplete).toBe("http500");
  expect(ids(failed.platforms.ios.diffScopeStories)).toEqual(ids([CAPTURED_STORY]));
  expect(failed.exitCode).toBe(2);
});

it("a refused login is told apart from a failed request", async () => {
  const rows: [string, string][] = [
    ["Unauthorized", "authRefused"],
    ["ResolverFailed", "ResolverFailed"],
  ];

  for (const [errorType, code] of rows) {
    world.service.refuse("getStoriesDiffScope", { errorType, message: "no" });
    const { platforms, exitCode } = await viewJson();
    expect.soft(platforms.ios.diffScopeStoriesIncomplete, errorType).toBe(code);
    expect.soft(exitCode, errorType).toBe(2);
  }

  // The connection of every story request drops before an answer.
  world.service.server.on("request", (request) =>
    request.on("data", (chunk) => {
      if (String(chunk).includes("getStoriesDiffScope")) request.socket.destroy();
    }),
  );
  expect((await viewJson()).platforms.ios.diffScopeStoriesIncomplete).toBe("requestFailed");
});
