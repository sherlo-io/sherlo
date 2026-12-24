import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readNodeSetup } from "../workflowNode";

let repository: string;
let app: string;

/** Writes a file under the repository's root, making its folders. */
function write(fromRoot: string, content: string): void {
  fs.mkdirSync(path.dirname(path.join(repository, fromRoot)), { recursive: true });
  fs.writeFileSync(path.join(repository, fromRoot), content);
}

function setup() {
  return readNodeSetup({ appRoot: app, workspaceRoot: repository, repositoryRoot: repository });
}

/** The Node setup names for an app whose engines.node is the range. */
function forEnginesNode(range: string) {
  write("package.json", JSON.stringify({ engines: { node: range } }));
  return setup();
}

beforeEach(() => {
  repository = fs.mkdtempSync(path.join(os.tmpdir(), "sherlo-workflow-node-"));
  app = path.join(repository, "apps", "mobile");
  fs.mkdirSync(app, { recursive: true });
});

afterEach(() => {
  fs.rmSync(repository, { recursive: true, force: true });
});

describe("the Node the app names", () => {
  it("is the pin file of the app's folder first, named from the repository's root", () => {
    write(".nvmrc", "18");
    write("apps/mobile/.node-version", "22");

    expect(setup()).toEqual({ file: "apps/mobile/.node-version" });
  });

  it("is the pin file of the workspace's root when the app's folder has none", () => {
    write(".nvmrc", "18");

    expect(setup()).toEqual({ file: ".nvmrc" });
  });

  it("is the major Volta pins, or devEngines asks for, when there is no pin file", () => {
    write("package.json", JSON.stringify({ volta: { node: "20.11.0" } }));
    expect(setup()).toEqual({ version: 20 });

    write(
      "package.json",
      JSON.stringify({ devEngines: { runtime: { name: "node", version: "^24.1" } } }),
    );
    expect(setup()).toEqual({ version: 24 });

    write(
      "package.json",
      JSON.stringify({
        devEngines: {
          runtime: [
            { name: "bun", version: "1" },
            { name: "node", version: "22" },
          ],
        },
      }),
    );
    expect(setup()).toEqual({ version: 22 });
  });

  it("is the newest long-term-support major inside engines.node otherwise", () => {
    const forEngines = forEnginesNode;

    expect(forEngines(">=18")).toEqual({ version: 24 });
    expect(forEngines(">=18 <23")).toEqual({ version: 22 });
    expect(forEngines("^20.19.0")).toEqual({ version: 20 });
    expect(forEngines("~18.12")).toEqual({ version: 18 });
    expect(forEngines("18 - 21")).toEqual({ version: 20 });
    expect(forEngines("<20 || 22.x")).toEqual({ version: 22 });
    expect(forEngines(">20.1")).toEqual({ version: 24 });
    expect(forEngines("<=20")).toEqual({ version: 20 });
    expect(forEngines("*")).toEqual({ version: 24 });
  });

  it("a range with a space after its sign names the newest LTS inside it", () => {
    const forEngines = forEnginesNode;

    expect(forEngines(">= 22.11.0")).toEqual({ version: 24 });
    expect(forEngines("> 18")).toEqual({ version: 24 });
    expect(forEngines("< 23")).toEqual({ version: 22 });
    expect(forEngines(">= 18 < 23")).toEqual({ version: 22 });
    expect(forEngines("^ 20")).toEqual({ version: 20 });
    expect(forEngines("<= 20")).toEqual({ version: 20 });
    expect(forEngines("= 18")).toEqual({ version: 18 });
  });

  it("is nothing when the app names no Node, so the workflow keeps its own", () => {
    expect(setup()).toBeUndefined();

    write("package.json", JSON.stringify({ engines: { node: ">=99" } }));
    expect(setup()).toBeUndefined();
  });
});
