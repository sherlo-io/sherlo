/**
 * WHAT EVERY STEP OF `sherlo init` LEANS ON: the progress report it sends, the refusal of a file it
 * cannot use, and the app's own package manager.
 *
 * The code runs for real against the faked outside world (`src/__tests__/outsideWorld`): only what
 * lies at the top of the disk, where no test may write, is made up.
 */
import fs from "fs";
import path from "path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { openOutsideWorld, type OutsideWorld } from "../../../../__tests__/outsideWorld";
import type { ProjectFiles } from "../../../../__tests__/outsideWorld/project";
import {
  detectPackageManager,
  folderHoldingYarnLock,
  packageManagerCommand,
  parseJsonOrRefuse,
  refuseBlockedPath,
  trackProgress,
} from "..";

let world: OutsideWorld;

beforeEach(async () => {
  world = await openOutsideWorld();
});
afterEach(() => world.close());

it("an error report never carries the project key", async () => {
  const projectKey = `${"a".repeat(32)}k3j9x2ab4`;
  world.service.answer("trackCliInit", { sessionId: "session-1" });

  await trackProgress({
    event: "init",
    sessionId: null,
    params: {
      step: "requirements",
      version: "1.2.3",
      error: new Error(`Request failed for token ${projectKey}: 401`),
    },
  });

  const sent = JSON.stringify(world.service.requests("trackCliInit")[0].variables);
  expect(sent).not.toContain(projectKey);
  expect(sent).toContain("Request failed for token [blanked]: 401");
  expect(sent).toContain("requirements");
  expect(sent).toContain("1.2.3");
});

it.each([
  {
    case: "a folder stands where the file goes",
    files: { "metro.config.js/index.js": "" },
    file: "metro.config.js",
    refusal: ["Setup can't write metro.config.js", "metro.config.js is a folder: remove it"],
  },
  {
    case: "a parent is a file",
    files: { ".github": "" },
    file: ".github/workflows/sherlo.yml",
    refusal: [
      "Setup can't write .github/workflows/sherlo.yml",
      ".github is a file, not a folder: rename or remove it",
    ],
  },
  {
    case: "a file sits above folders that do not exist yet",
    files: { docs: "" },
    file: "docs/a/b/file.txt",
    refusal: ["docs is a file, not a folder: rename or remove it"],
  },
  { case: "nothing is in the way", files: {}, file: "metro.config.js", refusal: [] },
  { case: "only missing folders lie above", files: {}, file: "missing/deeper/x", refusal: [] },
])("a file that cannot be read or written is named: $case", async ({ files, file, refusal }) => {
  const projectRoot = world.project(files as ProjectFiles);

  const run = await world.run(() => refuseBlockedPath(path.join(projectRoot, file)));

  if (refusal.length === 0) expect(run.error).toBeUndefined();
  for (const words of refusal) expect(run.error!.message).toContain(words);
});

const YARN_1_LOCK = "# yarn lockfile v1\n";
const BERRY_LOCK = "__metadata:\n  version: 8\n  cacheKey: 10c0\n";

it.each([
  { case: "npm", files: { "package-lock.json": "{}" }, tool: "npm", add: "npm i x" },
  { case: "Yarn 1", files: { "yarn.lock": YARN_1_LOCK }, tool: "yarn", add: "yarn add x" },
  {
    case: "Berry, told by __metadata",
    files: { "yarn.lock": BERRY_LOCK },
    tool: "yarn@berry",
    add: "yarn add x",
  },
  {
    case: "Berry, told by yarnPath",
    files: { "yarn.lock": "", ".yarnrc.yml": "yarnPath: .yarn/releases/yarn-4.3.1.cjs\n" },
    tool: "yarn@berry",
    add: "yarn add x",
  },
  {
    case: "the workspace root's lockfile",
    files: { "yarn.lock": BERRY_LOCK, "apps/mobile/package.json": { name: "app" } },
    app: "apps/mobile",
    tool: "yarn@berry",
    add: "yarn add x",
  },
  {
    case: "two lockfiles, settled by the packageManager field",
    files: {
      "package.json": { packageManager: "npm@10.0.0" },
      "yarn.lock": YARN_1_LOCK,
      "package-lock.json": "{}",
    },
    tool: "npm",
    add: "npm i x",
  },
])("the package manager and its command: $case", async ({ files, app, tool, add }) => {
  const projectRoot = world.project(files as unknown as ProjectFiles);
  process.chdir(path.join(projectRoot, app ?? ""));
  const install = tool === "npm" ? "i" : "install";

  expect(await detectPackageManager(process.cwd())).toBe(tool);
  expect(await packageManagerCommand("add", ["x"])).toBe(add);
  expect(await packageManagerCommand("install")).toBe(`${add.split(" ")[0]} ${install}`);
});

it.each([
  {
    case: "no lockfile and no packageManager field",
    files: {},
    refusal: "Can't tell which package manager this app uses",
  },
  {
    case: "a package.json that is not JSON names none",
    files: { "package.json": '{ "packageManager": "pnpm@9.0.0"' },
    refusal: "Can't tell which package manager this app uses",
  },
  {
    case: "two lockfiles",
    files: { "yarn.lock": YARN_1_LOCK, "package-lock.json": "{}" },
    refusal: "Lockfiles of more than one package manager",
  },
  {
    case: "two lockfiles in the workspace root above an app with none",
    files: {
      "yarn.lock": YARN_1_LOCK,
      "package-lock.json": "{}",
      "apps/mobile/package.json": { name: "app" },
    },
    app: "apps/mobile",
    refusal: "../../package-lock.json",
  },
])("the package manager and its command are refused: $case", async ({ files, app, refusal }) => {
  const projectRoot = world.project(files as ProjectFiles);
  process.chdir(path.join(projectRoot, app ?? ""));

  await expect(detectPackageManager(process.cwd())).rejects.toThrow(refusal);
});

it("a broken JSON file of the app is named", () => {
  expect(parseJsonOrRefuse('{"name":"app"}', "package.json")).toEqual({ name: "app" });
  expect(() => parseJsonOrRefuse('{"name":', "mobile/package.json")).toThrow(
    "mobile/package.json isn't valid JSON",
  );
});

it("lockfiles at the top of the disk are not the app’s, as no project lives there", async () => {
  const projectRoot = world.project();
  const rootLocks = ["yarn.lock", "package-lock.json"].map((lockfile) =>
    path.join(path.parse(projectRoot).root, lockfile),
  );
  const { statSync, existsSync } = fs;
  vi.spyOn(fs, "existsSync").mockImplementation(
    (file) => rootLocks.includes(String(file)) || existsSync(file),
  );
  vi.spyOn(fs, "statSync").mockImplementation(((file: fs.PathLike, options?: object) =>
    rootLocks.includes(String(file))
      ? { isFile: () => true }
      : statSync(file, options as never)) as typeof fs.statSync);

  await expect(detectPackageManager(projectRoot)).rejects.toThrow("Install your dependencies");
  expect(folderHoldingYarnLock(projectRoot)).toBeUndefined();
});
