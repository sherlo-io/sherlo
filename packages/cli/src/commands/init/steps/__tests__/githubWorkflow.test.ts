/**
 * THE GITHUB WORKFLOW SETUP WRITES: when it is written, which Node it runs and which pnpm.
 *
 * The code runs for real against the faked outside world (`src/__tests__/outsideWorld`), in a real
 * git repository. Only the question to SSH is faked, as SSH reads this machine's own config.
 */
import { execFileSync } from "child_process";
import fs from "fs";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openOutsideWorld, type OutsideWorld } from "../../../../__tests__/outsideWorld";
import type { ProjectFiles } from "../../../../__tests__/outsideWorld/project";
import { installWorkstation, liveWorkstation } from "../../../../seams";
import { findGithubWorkflowPlace, githubWorkflow } from "..";

const WORKFLOW = ".github/workflows/sherlo.yml";

let world: OutsideWorld;
let sshHostNames: Record<string, string>;
let uninstall: () => void;

beforeEach(async () => {
  world = await openOutsideWorld();
  sshHostNames = {};
  uninstall = installWorkstation({
    ...liveWorkstation,
    readSshHostName: async (host) => sshHostNames[host] ?? null,
  });
});

afterEach(async () => {
  uninstall();
  await world.close();
});

/**
 * A project with these remotes, in a git repository when it has any; `package-lock.json` unless the
 * files differ.
 */
function project(
  files: ProjectFiles = { "package-lock.json": "{}" },
  remotes: string[] = [],
): string {
  const root = world.project(files, { git: remotes.length > 0 });
  remotes.forEach((address, at) =>
    execFileSync("git", ["remote", "add", `remote${at}`, address], { cwd: root }),
  );
  return root;
}

/** The step as setup runs it, and what the workflow file of the repository then holds. */
async function setUpTheWorkflow(repositoryRoot = process.cwd()) {
  const run = await world.run(async () => githubWorkflow(await findGithubWorkflowPlace()));
  const file = path.join(repositoryRoot, WORKFLOW);
  return {
    printed: run.output,
    hasWorkflow: run.value?.hasWorkflow,
    workflow: fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null,
  };
}

describe("where the code lives", () => {
  it.each<[string, string[], Record<string, string>]>([
    ["there is no remote yet", [], {}],
    ["the remote is on github.com", ["https://github.com/acme/app.git"], {}],
    [
      "one of the remotes is on GitHub",
      ["https://gitlab.com/acme/app.git", "git@github.com:acme/app.git"],
      {},
    ],
    ["an SSH nickname stands for GitHub", ["git@work:acme/app.git"], { work: "github.com" }],
    ["SSH does not know the nickname", ["git@work:acme/app.git"], {}],
  ])("writes the workflow when %s", async (_, remotes, hosts) => {
    sshHostNames = hosts;
    project(undefined, remotes);

    const run = await setUpTheWorkflow();

    expect(run.hasWorkflow).toBe(true);
    expect(run.workflow).toContain("sherlo-io/sherlo@");
    expect(run.printed).toContain(WORKFLOW);
  });

  it.each<[string, string, Record<string, string>]>([
    ["another host", "https://bitbucket.org/acme/app.git", {}],
    ["an SSH nickname of another host", "git@work:acme/app.git", { work: "gitlab.com" }],
  ])("writes none and says why when the remote is on %s", async (_, remote, hosts) => {
    sshHostNames = hosts;
    project(undefined, [remote]);

    const run = await setUpTheWorkflow();

    expect(run.hasWorkflow).toBe(false);
    expect(run.workflow).toBeNull();
    expect(run.printed).toContain("the code is not on GitHub");
  });
});

describe("a workflow already in place", () => {
  it("is never overwritten", async () => {
    const own = "name: Mine\njobs:\n  sherlo:\n    steps:\n      - uses: sherlo-io/sherlo@v3\n";
    project({ "package-lock.json": "{}", [WORKFLOW]: own });

    const run = await setUpTheWorkflow();

    expect(run.workflow).toBe(own);
    expect(run.hasWorkflow).toBe(true);
    expect(run.printed).toContain("Added GitHub workflow");
  });
});

const engines = (node: string) => ({ "package.json": { engines: { node } } });

describe("the Node the workflow runs", () => {
  it.each<[string, ProjectFiles, string]>([
    ["the pin file of the app", { ".nvmrc": "20\n" }, "node-version-file: apps/mobile/.nvmrc"],
    [
      "the major Volta pins",
      { "package.json": { volta: { node: "20.11.0" } } },
      "node-version: 20",
    ],
    [
      "the major devEngines asks for",
      {
        "package.json": {
          devEngines: {
            runtime: [
              { name: "bun", version: "1" },
              { name: "node", version: "^24.1" },
            ],
          },
        },
      },
      "node-version: 24",
    ],
    ["the newest LTS of an open range", engines(">=18"), "node-version: 24"],
    ["the newest LTS under a bound", engines(">=18 <23"), "node-version: 22"],
    ["a range with spaces after its signs", engines(">= 18 < 23"), "node-version: 22"],
    ["a caret range", engines("^20.19.0"), "node-version: 20"],
    ["a tilde range", engines("~18.12"), "node-version: 18"],
    ["a hyphen range", engines("18 - 21"), "node-version: 20"],
    ["either of two ranges", engines("<20 || 22.x"), "node-version: 22"],
    ["a range above a minor version", engines(">20.1"), "node-version: 24"],
    ["a range up to a major", engines("<= 20"), "node-version: 20"],
    ["the default when no version is long-term support", engines(">=99"), "node-version: 22"],
    ["the default when the app names none", {}, "node-version: 22"],
  ])("is %s", async (_, appFiles, line) => {
    const root = project({
      "package.json": { workspaces: ["apps/*"] },
      "package-lock.json": "{}",
      "apps/mobile/package.json": appFiles["package.json"] ?? { name: "mobile" },
      ...(appFiles[".nvmrc"] ? { "apps/mobile/.nvmrc": appFiles[".nvmrc"] as string } : {}),
    });
    process.chdir(path.join(root, "apps", "mobile"));

    const run = await setUpTheWorkflow(root);

    expect(run.workflow).toContain(line);
  });

  it("is the workspace's pin file when the app has none", async () => {
    const root = project({
      "package.json": { workspaces: ["apps/*"] },
      "package-lock.json": "{}",
      ".node-version": "22\n",
      "apps/mobile/package.json": { name: "mobile" },
    });
    process.chdir(path.join(root, "apps", "mobile"));

    const run = await setUpTheWorkflow(root);

    expect(run.workflow).toContain("node-version-file: .node-version");
  });
});

describe("the pnpm version", () => {
  const pnpmApp = (packageJson: object) => {
    project({ "package.json": packageJson, "pnpm-lock.yaml": "lockfileVersion: '9.0'\n" });
    world.programs.on("pnpm", { stdout: "10.4.1\n" });
  };

  it.each<[string, object]>([
    ["there is no packageManager field", { name: "app" }],
    ["the packageManager field is no text", { name: "app", packageManager: 5 }],
  ])("is the developer's own, written when %s", async (_, packageJson) => {
    pnpmApp(packageJson);

    const run = await setUpTheWorkflow();

    expect(run.workflow).toMatch(/pnpm\/action-setup@v6\n\s+with:\n\s+version: 10\.4\.1/);
  });

  it.each(["pnpm@9.15.0", ""])(
    'is left to the packageManager field when there is one: "%s"',
    async (packageManager) => {
      pnpmApp({ name: "app", packageManager });

      const run = await setUpTheWorkflow();

      expect(run.workflow).toContain("pnpm/action-setup@v6");
      expect(run.workflow).not.toContain("10.4.1");
    },
  );
});
