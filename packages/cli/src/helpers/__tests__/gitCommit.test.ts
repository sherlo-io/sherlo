/**
 * WHICH COMMIT A PUSH NAMES, AND THE HISTORY IT SENDS WITH IT: a CI job of a pull request or a
 * merge queue names the pull request's own commit, and a shallow checkout is deepened before it is
 * read. Every case reads real repositories on disk and nothing reaches the network.
 */
import fs from "fs";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  vi,
} from "vitest";
import { deepenShallowClone } from "..";
import { getGitInfo } from "../../seams";
import runShellCommand from "../runShellCommand";
import fakeGit from "./support/fakeGit";
import GitFixture, { mergeStep } from "./support/gitFixture";
import { isolateEachCase, ownRepository, writeGitHubEvent } from "./support/gitInfoRepositories";

isolateEachCase();

/** How many commits of history a push sends. */
const SENT_COMMITS = 200;

/**
 * A pull request merged into a main that moved on after the branch forked: `merge` joins `baseTip`
 * and `prHead`, which both grew from `forkPoint`. `shallow` is a depth 1 clone of it.
 */
let merged: {
  repository: GitFixture;
  shallow: GitFixture;
  forkPoint: string;
  baseTip: string;
  prHead: string;
  merge: string;
};
/** More commits than a push sends, and the bare origin a shallow checkout clones them from. */
let long: { repository: GitFixture; origin: GitFixture; head: string };

const removals: Array<() => void> = [];
let warned: MockInstance<typeof console.warn>;

beforeAll(() => {
  const repository = GitFixture.create();
  const marks = repository.buildHistory([
    { mark: "forkPoint", branch: "main", message: "fork point", parents: [] },
    {
      mark: "prHead",
      branch: "feature",
      message: "pr head",
      file: "feature.txt",
      parents: ["forkPoint"],
    },
    { mark: "baseTip", branch: "main", message: "main moves on", parents: ["forkPoint"] },
    mergeStep("merge", ["baseTip", "prHead"]),
  ]);
  merged = {
    repository,
    shallow: repository.shallowClone(1, "main"),
    ...(marks as { forkPoint: string; baseTip: string; prHead: string; merge: string }),
  };

  const longRepository = GitFixture.create();
  const head = longRepository.commitMany(
    Array.from({ length: SENT_COMMITS + 6 }, (_, index) => `commit ${index}`),
  );
  long = { repository: longRepository, origin: longRepository.bareClone(), head };
});

afterAll(() => {
  for (const shared of [merged?.repository, merged?.shallow, long?.repository, long?.origin]) {
    shared?.cleanup();
  }
});

beforeEach(() => {
  warned = vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  while (removals.length) removals.pop()!();
});

function shallowCheckoutOfLongHistory(): GitFixture {
  const clone = long.origin.shallowClone(1, "main");
  removals.push(() => clone.cleanup());
  return clone;
}

describe("the commit a push names and its history", () => {
  it("a pull request merge reports the pull request head", async () => {
    const { repository, shallow, forkPoint, prHead, merge } = merged;

    // A merge in an ordinary run stays itself.
    const ordinary = await getGitInfo(repository.dir);
    expect(ordinary.commitHash).toBe(merge);
    expect(ordinary).not.toHaveProperty("prHeadCommitHash");
    expect(ordinary).not.toHaveProperty("mergeBaseSha");

    process.env.GITHUB_REF_NAME = "123/merge";
    // A full checkout reads the head from the merge itself, whatever the event payload says.
    process.env.GITHUB_EVENT_PATH = writeGitHubEvent({
      pull_request: { head: { sha: "deadbeefdeadbeefdeadbeefdeadbeefdeadbeef" } },
    });
    const full = await getGitInfo(repository.dir);
    expect(full).toMatchObject({
      commitHash: prHead,
      prHeadCommitHash: prHead,
      parentCommitHashes: [forkPoint],
      ancestorCommitHashes: [forkPoint],
      // The fork point, not the tip main has moved to.
      mergeBaseSha: forkPoint,
    });

    // A shallow checkout has no parents to read: the event names the head, so both jobs of one
    // run name the same commit.
    process.env.GITHUB_EVENT_PATH = writeGitHubEvent({ pull_request: { head: { sha: prHead } } });
    expect(await getGitInfo(shallow.dir)).toMatchObject({
      commitHash: prHead,
      prHeadCommitHash: prHead,
      isShallow: true,
    });

    // With no event either, no head is claimed: never the merge commit.
    delete process.env.GITHUB_EVENT_PATH;
    const blind = await getGitInfo(shallow.dir);
    expect(blind).not.toHaveProperty("prHeadCommitHash");
    expect(blind).toMatchObject({ commitHash: merge, isShallow: true });
  });

  it("a merge queue run reports the head and its base branch", async () => {
    const { repository, shallow, forkPoint, prHead } = merged;
    process.env.GITHUB_REF_NAME = "gh-readonly-queue/main/pr-7-abc123";

    // Two repositories read in one environment, so both at once.
    const [whole, truncated] = await Promise.all([
      getGitInfo(repository.dir),
      getGitInfo(shallow.dir),
    ]);

    expect(whole).toMatchObject({
      commitHash: prHead,
      prHeadCommitHash: prHead,
      branchName: "main",
      parentCommitHashes: [forkPoint],
    });
    expect(truncated).toMatchObject({ branchName: "main", isShallow: true });
    expect(truncated).not.toHaveProperty("ancestorCommitHashes");
  });

  it("deepens a shallow clone by the number of commits the CLI actually transmits", async () => {
    const checkout = shallowCheckoutOfLongHistory();
    // This git host hands history out.
    process.env.GIT_CONFIG_GLOBAL = "/dev/null";

    const [info, fullCheckout] = await Promise.all([
      getGitInfo(checkout.dir),
      // A full checkout is left as it is.
      deepenShallowClone(runShellCommand, long.repository.dir, SENT_COMMITS),
    ]);

    expect(info.ancestorCommitHashes).toHaveLength(SENT_COMMITS);
    expect(checkout.git(["rev-list", "--count", "HEAD"])).toBe(String(SENT_COMMITS + 1));
    expect(warned).not.toHaveBeenCalled();
    expect(fullCheckout).toEqual({ kind: "untouched" });
  });

  it("fetches with terminal prompts off", async () => {
    const checkout = shallowCheckoutOfLongHistory();
    const { envLog, remove } = fakeGit("fetch");
    removals.push(remove);

    await deepenShallowClone(runShellCommand, checkout.dir, SENT_COMMITS);

    expect(fs.readFileSync(envLog, "utf8").trim()).toBe("0|false");
  });

  it("returns git's reason when the fetch is refused, and the push goes on", async () => {
    const checkout = shallowCheckoutOfLongHistory();

    const info = await getGitInfo(checkout.dir);

    const printed = warned.mock.calls.map((call) => call.join(" ")).join("\n");
    // One warning, with git's own reason folded onto its line. The two git processes of a fetch
    // write at the same time, so which of their lines comes first differs from run to run.
    const headlines = printed.split("\n").filter((line) => line.includes("Couldn't fetch"));
    expect(headlines).toHaveLength(1);
    expect(headlines[0]).toMatch(
      /Couldn't fetch the git history: .*(upload-pack|fetch-pack|protocol error)/,
    );
    expect(info).toMatchObject({ commitHash: long.head, isShallow: true });
  });

  it("ancestors are capped and merge parents are named", async () => {
    const repository = ownRepository();
    const { c1, f1, f2, merge1, g1, merge2 } = repository.buildHistory([
      { mark: "c1", branch: "main", message: "c1", parents: [] },
      { mark: "f1", branch: "feature", message: "f1", file: "f.txt", parents: ["c1"] },
      { mark: "f2", branch: "feature", message: "f2", file: "f.txt", parents: ["f1"] },
      mergeStep("merge1", ["c1", "f2"]),
      { mark: "g1", branch: "other", message: "g1", file: "g.txt", parents: ["c1"] },
      mergeStep("merge2", ["merge1", "g1"]),
    ]);

    const [full, info] = await Promise.all([
      getGitInfo(long.repository.dir),
      getGitInfo(repository.dir),
    ]);

    expect(full.ancestorCommitHashes).toHaveLength(SENT_COMMITS);
    expect(full).not.toHaveProperty("perParentAncestorCommitHashes");
    expect(full).not.toHaveProperty("mergedParentCommitHashes");
    expect(info.parentCommitHashes).toEqual([merge1, g1]);
    // The window behind each parent after the first.
    expect(info.perParentAncestorCommitHashes).toEqual([[c1]]);
    // The other parents of every merge in the history sent.
    expect(info.mergedParentCommitHashes).toEqual([
      [merge2, g1],
      [merge1, f2],
    ]);
    expect(f1).not.toBe(f2);
  });
});
