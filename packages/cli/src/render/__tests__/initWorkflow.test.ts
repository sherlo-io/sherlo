/**
 * THE GITHUB WORKFLOW `sherlo init` WRITES runs the action this repository publishes the way the
 * action and the docs say it runs: one job per platform, the token in the job's env, and only the
 * inputs `action.yml` declares - an undeclared one makes GitHub warn "Unexpected input".
 */
import fs from "fs";
import path from "path";
import { LOCKS, resolveCommand } from "package-manager-detector";
import { describe, expect, it } from "vitest";
import { renderSherloWorkflow } from "../initWorkflow";

const ACTION_FILE = path.resolve(__dirname, "..", "..", "..", "..", "..", "action.yml");

/** The keys one YAML block holds, read from the lines indented one level under its key line. */
function keysUnder(lines: string[], keyLineIndex: number): string[] {
  const keyIndent = lines[keyLineIndex].search(/\S/);
  const blockEnd = lines.findIndex(
    (line, index) => index > keyLineIndex && line.trim() !== "" && line.search(/\S/) <= keyIndent,
  );
  const block = lines.slice(keyLineIndex + 1, blockEnd === -1 ? undefined : blockEnd);
  const childIndent = Math.min(
    ...block.filter((line) => line.trim() !== "").map((line) => line.search(/\S/)),
  );

  return block.flatMap((line) => {
    const key = /^\s*([\w-]+):/.exec(line);
    return key && line.search(/\S/) === childIndent ? [key[1]] : [];
  });
}

/** The inputs `action.yml` declares. */
function declaredInputs(): string[] {
  const lines = fs.readFileSync(ACTION_FILE, "utf8").split("\n");
  return keysUnder(lines, lines.indexOf("inputs:"));
}

/** The inputs the workflow's step passes to the Sherlo action, under its `with:`. */
function inputsPassedToTheAction(workflow: string): string[] {
  const lines = workflow.split("\n");
  const actionLine = lines.findIndex((line) => /uses: sherlo-io\/sherlo@/.test(line));
  const withLine = lines.findIndex((line, index) => index > actionLine && /^\s+with:$/.test(line));
  return keysUnder(lines, withLine);
}

describe("the workflow sherlo init writes", () => {
  const workflow = renderSherloWorkflow({ packageManager: "yarn" });

  it("passes the Sherlo action only inputs action.yml declares", () => {
    const declared = declaredInputs();
    expect(declared).toContain("platform");

    const passed = inputsPassedToTheAction(workflow);
    expect(passed).not.toEqual([]);
    expect(passed.filter((input) => !declared.includes(input))).toEqual([]);
  });

  it("runs one job per platform, Android on ubuntu-latest and iOS on macos-latest, each naming its platform", () => {
    expect(workflow).toMatch(/- platform: android\n\s+runs-on: ubuntu-latest/);
    expect(workflow).toMatch(/- platform: ios\n\s+runs-on: macos-latest/);
    expect(workflow).toContain("runs-on: ${{ matrix.runs-on }}");
    expect(workflow).toMatch(/with:\n\s+platform: \$\{\{ matrix\.platform \}\}/);
  });

  it("signs in through GitHub with no secret, and asks for a notice rather than a failure until GitHub is connected", () => {
    expect(workflow).toMatch(/permissions:\n\s+contents: read\n\s+id-token: write\n/);
    expect(workflow).toMatch(/env:\n(\s+#.*\n)?\s+SHERLO_UNTIL_CONNECTED: notice\n/);
    expect(workflow).not.toContain("SHERLO_TOKEN");
    expect(workflow).not.toContain("secrets.");
    expect(workflow).toContain("Connect GitHub");
  });

  it("sets up Node 22 with the package manager cache setup-node knows, and none for bun or Yarn 2+", () => {
    expect(workflow).toMatch(/node-version: 22\n\s+cache: yarn\n/);
    expect(renderSherloWorkflow({ packageManager: "bun" })).toMatch(/node-version: 22\n\n/);
    expect(renderSherloWorkflow({ packageManager: "yarn@berry" })).not.toContain("cache:");
  });

  it("installs exactly the lock file's versions, in each package manager's own words", () => {
    const installLine = (
      packageManager: Parameters<typeof renderSherloWorkflow>[0]["packageManager"],
    ) => /run: (.+)\n\n\s+- name: Run Sherlo/.exec(renderSherloWorkflow({ packageManager }))?.[1];

    expect(installLine("npm")).toBe("npm ci");
    expect(installLine("yarn")).toBe("yarn install --frozen-lockfile");
    expect(installLine("yarn@berry")).toBe("yarn install --immutable");
    expect(installLine("pnpm")).toBe("pnpm install --frozen-lockfile");
    expect(installLine("bun")).toBe("bun install --frozen-lockfile");
  });

  it("takes each install command and lock file from the package manager's own table", () => {
    for (const packageManager of ["npm", "yarn", "yarn@berry", "pnpm", "bun"] as const) {
      const { command, args } = resolveCommand(packageManager, "frozen", [])!;
      const ownLine = `${command} ${args.join(" ")}`.replace(/^pnpm i /, "pnpm install ");
      expect(renderSherloWorkflow({ packageManager })).toContain(`run: ${ownLine}\n`);
    }

    // npm has two lock files in the table: the workflow names the first.
    for (const agent of ["npm", "yarn", "pnpm"] as const) {
      const firstLockFile = Object.keys(LOCKS).find((file) => LOCKS[file] === agent);
      expect(renderSherloWorkflow({ packageManager: agent, installFolder: "mobile" })).toContain(
        `cache-dependency-path: mobile/${firstLockFile}\n`,
      );
    }
  });

  it("imports nothing, because the tester copies it as a contract", () => {
    const source = fs.readFileSync(path.resolve(__dirname, "..", "initWorkflow.ts"), "utf8");
    expect(source.split("\n").filter((line) => line.startsWith("import"))).toEqual([]);
  });

  it("puts the package managers GitHub lacks on the machine: pnpm and Bun before Node, Yarn 2+ through corepack after it", () => {
    const pnpm = renderSherloWorkflow({ packageManager: "pnpm" });
    expect(pnpm.indexOf("pnpm/action-setup@")).toBeGreaterThan(-1);
    expect(pnpm.indexOf("pnpm/action-setup@")).toBeLessThan(pnpm.indexOf("actions/setup-node@"));

    const bun = renderSherloWorkflow({ packageManager: "bun" });
    expect(bun.indexOf("oven-sh/setup-bun@")).toBeGreaterThan(-1);

    const berry = renderSherloWorkflow({ packageManager: "yarn@berry" });
    expect(berry.indexOf("npm install --global corepack@latest")).toBeGreaterThan(
      berry.indexOf("actions/setup-node@"),
    );
    expect(berry).toContain("corepack enable");

    expect(renderSherloWorkflow({ packageManager: "npm" })).not.toMatch(
      /action-setup|setup-bun|corepack/,
    );
  });

  it("pins the developer's version only when package.json names no package manager", () => {
    expect(renderSherloWorkflow({ packageManager: "pnpm" })).toMatch(
      /pnpm\/action-setup@v6\n\n\s+- uses: actions\/setup-node@/,
    );
    expect(renderSherloWorkflow({ packageManager: "pnpm", pinnedVersion: "9.15.0" })).toMatch(
      /pnpm\/action-setup@v6\n\s+with:\n\s+version: 9\.15\.0\n/,
    );
    expect(renderSherloWorkflow({ packageManager: "bun", pinnedVersion: "1.3.9" })).toMatch(
      /oven-sh\/setup-bun@v2\n\s+with:\n\s+bun-version: 1\.3\.9\n/,
    );
  });

  it("the workflow runs the Node the app names: its pin file, else volta or devEngines in package.json, else the newest LTS inside engines.node, else 22", () => {
    expect(renderSherloWorkflow({ packageManager: "npm", node: { file: ".nvmrc" } })).toMatch(
      /node-version-file: \.nvmrc\n\s+cache: npm\n/,
    );
    expect(
      renderSherloWorkflow({ packageManager: "npm", node: { file: "apps/mobile/.node-version" } }),
    ).toContain("node-version-file: apps/mobile/.node-version");
    expect(renderSherloWorkflow({ packageManager: "npm", node: { version: 20 } })).toMatch(
      /node-version: 20\n\s+cache: npm\n/,
    );
    expect(renderSherloWorkflow({ packageManager: "npm", node: { version: 24 } })).not.toContain(
      "node-version-file",
    );
    expect(renderSherloWorkflow({ packageManager: "npm" })).toMatch(/node-version: 22\n/);
  });

  // No committed pose walks a Yarn 1 or Bun monorepo end to end, so this holds the words each manager writes.
  it("installs a monorepo app from the workspace's root and runs Sherlo in the app's folder, on Yarn 1 and on Bun", () => {
    const yarnOne = renderSherloWorkflow({
      packageManager: "yarn",
      installFolder: "mobile",
      appFolder: "mobile/apps/app",
    });
    expect(yarnOne).toMatch(/cache: yarn\n\s+cache-dependency-path: mobile\/yarn\.lock\n/);
    expect(yarnOne).toMatch(/run: yarn install --frozen-lockfile\n\s+working-directory: mobile\n/);
    expect(yarnOne).toMatch(
      /platform: \$\{\{ matrix\.platform \}\}\n\s+# The app's folder inside the repository\.\n\s+working-directory: mobile\/apps\/app\n/,
    );

    const bun = renderSherloWorkflow({
      packageManager: "bun",
      installFolder: "mobile",
      appFolder: "mobile/apps/app",
    });
    expect(bun).not.toContain("cache");
    expect(bun).toMatch(/run: bun install --frozen-lockfile\n\s+working-directory: mobile\n/);
    expect(bun).toContain("working-directory: mobile/apps/app");
  });
});
