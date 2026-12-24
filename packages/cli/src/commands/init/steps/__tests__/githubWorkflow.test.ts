import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderNoGithubWorkflowLine } from "../../../../render/initSteps";
import { GITHUB_WORKFLOW_PATH } from "../../../../render/initWorkflow";
import { hasPackageManagerField } from "../../helpers/detectPackageManager";
import githubWorkflow, { findGithubWorkflowPlace } from "../githubWorkflow";

let root: string;
let remotes: string[];
let sshHostNames: Record<string, string>;
let pnpmVersion: string | null;
let pnpmVersionReads: number;

vi.mock("../../../../helpers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../../helpers")>()),
  getCwd: () => root,
}));

vi.mock("../../requirements/findPackageJsonPaths", () => ({
  default: async () => ({ current: path.join(root, "package.json"), monorepoRoot: null }),
}));

vi.mock("../../../../seams/surroundings", () => ({
  surroundings: () => ({ readGitRemotes: async () => remotes }),
}));

// ssh that does not answer, or knows no such host, gives null.
vi.mock("../../../../seams/workstation", () => ({
  workstation: () => ({
    readSshHostName: async (host: string) => sshHostNames[host] ?? null,
    readPnpmVersion: async () => {
      pnpmVersionReads += 1;
      return pnpmVersion;
    },
  }),
}));

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "sherlo-github-workflow-"));
  fs.mkdirSync(path.join(root, ".git"));
  fs.writeFileSync(path.join(root, "package.json"), "{}");
  fs.writeFileSync(path.join(root, "package-lock.json"), "{}");
  remotes = [];
  sshHostNames = {};
  pnpmVersion = null;
  pnpmVersionReads = 0;
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(root, { recursive: true, force: true });
});

/** The workflow setup writes from the place it decided, and the lines it prints. */
async function runTheStep(): Promise<{ written: boolean; printed: string; workflow: string }> {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  await githubWorkflow(await findGithubWorkflowPlace());
  const workflowFile = path.join(root, GITHUB_WORKFLOW_PATH);
  return {
    written: fs.existsSync(workflowFile),
    printed: log.mock.calls.map((call) => String(call[0])).join("\n"),
    workflow: fs.existsSync(workflowFile) ? fs.readFileSync(workflowFile, "utf8") : "",
  };
}

/** THE GITHUB WORKFLOW SETUP WRITES, wherever the code lives and whatever else runs it. */
describe("the GitHub workflow setup writes", () => {
  it("writes the workflow when the remote is on github.com or there is none", async () => {
    remotes = ["https://github.com/acme/app.git"];
    expect((await runTheStep()).written).toBe(true);

    fs.rmSync(path.join(root, ".github"), { recursive: true });
    remotes = [];
    expect((await runTheStep()).written).toBe(true);
  });

  it("writes the workflow on GitHub even when the project runs another CI", async () => {
    fs.writeFileSync(path.join(root, ".gitlab-ci.yml"), "stages: [test]\n");
    fs.mkdirSync(path.join(root, ".circleci"));
    fs.writeFileSync(path.join(root, ".circleci", "config.yml"), "version: 2.1\n");
    remotes = ["git@github.com:acme/app.git"];

    expect((await runTheStep()).written).toBe(true);
  });

  it("leaves an existing workflow file as it is", async () => {
    const own = "name: Mine\njobs:\n  sherlo:\n    steps:\n      - uses: sherlo-io/sherlo@v3\n";
    fs.mkdirSync(path.join(root, ".github", "workflows"), { recursive: true });
    fs.writeFileSync(path.join(root, GITHUB_WORKFLOW_PATH), own);

    const { workflow, printed } = await runTheStep();

    expect(workflow).toBe(own);
    expect(printed).toContain("Added GitHub workflow");
  });

  it("an app in a monorepo whose existing workflow tests another app folder gets the line naming that folder", async () => {
    const repository = root;
    const own = [
      "jobs:",
      "  sherlo:",
      "    steps:",
      "      - uses: sherlo-io/sherlo@v3",
      "        working-directory: apps/web",
      "",
    ].join("\n");
    fs.mkdirSync(path.join(repository, ".github", "workflows"), { recursive: true });
    fs.writeFileSync(path.join(repository, GITHUB_WORKFLOW_PATH), own);
    root = path.join(repository, "apps", "mobile");
    fs.mkdirSync(root, { recursive: true });
    const log = vi.spyOn(console, "log").mockImplementation(() => {});

    try {
      await githubWorkflow(await findGithubWorkflowPlace());
    } finally {
      root = repository;
    }

    expect(log.mock.calls.map((call) => String(call[0])).join("\n")).toContain(
      "apps/web, not this app",
    );
    expect(fs.readFileSync(path.join(repository, GITHUB_WORKFLOW_PATH), "utf8")).toBe(own);
  });

  it("adds no workflow when the code lives on another host", async () => {
    remotes = ["https://gitlab.com/acme/app.git"];
    expect(await findGithubWorkflowPlace()).toBeNull();
    expect((await runTheStep()).written).toBe(false);

    remotes = ["https://gitlab.com/acme/app.git", "git@github.com:acme/app.git"];
    expect((await runTheStep()).written).toBe(true);
  });

  it("a skipped workflow prints one line saying the code is not on GitHub", async () => {
    remotes = ["https://bitbucket.org/acme/app.git"];

    const { printed } = await runTheStep();

    expect(printed).toBe(renderNoGithubWorkflowLine());
    expect(printed).toContain("the code is not on GitHub");
  });

  it("until GitHub is connected, the workflow ends green with one notice saying where to connect it", async () => {
    const { workflow } = await runTheStep();

    expect(workflow.match(/SHERLO_UNTIL_CONNECTED: notice/g)).toHaveLength(1);
    expect(workflow).toContain("click Connect GitHub in your Sherlo project");
  });
});

/**
 * WHERE THE CODE LIVES IS TOLD FROM EACH REMOTE, and an unknown never skips the workflow.
 * The committed poses show only the printed lines, so this holds what each remote decides.
 */
describe("where the GitHub workflow goes", () => {
  it("writes the workflow in the repository root when the app has no remote yet", async () => {
    expect(await findGithubWorkflowPlace()).toEqual({
      workflowFile: path.join(root, GITHUB_WORKFLOW_PATH),
      repositoryRoot: root,
      workspaceRoot: root,
    });
    const { written, printed } = await runTheStep();
    expect(written).toBe(true);
    expect(printed).toContain(GITHUB_WORKFLOW_PATH);
  });

  it("writes the workflow when ssh does not say where an SSH host nickname points", async () => {
    remotes = ["git@github-work:acme/app.git"];
    expect(await findGithubWorkflowPlace()).not.toBeNull();
    expect((await runTheStep()).written).toBe(true);
  });

  it("writes the workflow when ssh names GitHub behind the nickname, and adds none when it names another host", async () => {
    remotes = ["git@github-work:acme/app.git"];
    sshHostNames = { "github-work": "github.com" };
    expect(await findGithubWorkflowPlace()).not.toBeNull();

    sshHostNames = { "github-work": "gitlab.com" };
    expect(await findGithubWorkflowPlace()).toBeNull();
    const { written, printed } = await runTheStep();
    expect(written).toBe(false);
    expect(printed).not.toContain(GITHUB_WORKFLOW_PATH);
  });
});

/** WHAT THE WORKFLOW TAKES FROM THE APP: its package manager, and the Node it names. */
describe("what the workflow takes from the app", () => {
  it("runs the Node of the pin file the app has", async () => {
    fs.writeFileSync(path.join(root, ".nvmrc"), "20\n");

    expect((await runTheStep()).workflow).toContain("node-version-file: .nvmrc");
  });

  it("reads the developer's pnpm version only when package.json names no package manager", async () => {
    fs.rmSync(path.join(root, "package-lock.json"));
    fs.writeFileSync(path.join(root, "pnpm-lock.yaml"), "lockfileVersion: 9\n");
    pnpmVersion = "10.4.1";
    expect((await runTheStep()).workflow).toMatch(
      /pnpm\/action-setup@v6\n\s+with:\n\s+version: 10\.4\.1/,
    );
    expect(pnpmVersionReads).toBe(1);

    fs.rmSync(path.join(root, ".github"), { recursive: true });
    fs.writeFileSync(path.join(root, "package.json"), '{"packageManager":"pnpm@9.15.0"}');
    expect((await runTheStep()).workflow).not.toContain("version: 10.4.1");
    expect(pnpmVersionReads).toBe(1);
  });

  it("reads the packageManager field with setup's one reader", async () => {
    fs.rmSync(path.join(root, "package-lock.json"));
    fs.writeFileSync(path.join(root, "pnpm-lock.yaml"), "lockfileVersion: 9\n");
    pnpmVersion = "10.4.1";
    fs.writeFileSync(path.join(root, "package.json"), '{"packageManager":"pnpm@9.15.0"}');
    expect(hasPackageManagerField(root)).toBe(true);

    // A value that is no string counts as none: the developer's own version is written.
    fs.writeFileSync(path.join(root, "package.json"), '{"packageManager":5}');
    expect(hasPackageManagerField(root)).toBe(false);
    expect((await runTheStep()).workflow).toContain("version: 10.4.1");

    // Any string counts as a field, an empty one too: nothing is written.
    fs.rmSync(path.join(root, ".github"), { recursive: true });
    fs.writeFileSync(path.join(root, "package.json"), '{"packageManager":""}');
    expect((await runTheStep()).workflow).not.toContain("version: 10.4.1");
  });

  it("gives a Deno app npm's workflow", async () => {
    fs.rmSync(path.join(root, "package-lock.json"));
    fs.writeFileSync(path.join(root, "deno.lock"), "{}");

    expect((await runTheStep()).workflow).toContain("run: npm ci");
  });
});
