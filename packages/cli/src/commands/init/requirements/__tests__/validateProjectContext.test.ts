import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../../helpers/getCwd", () => ({ default: vi.fn() }));
vi.mock("../../../../helpers/throwError", () => ({
  default: vi.fn((options: { message?: string; error?: Error }) => {
    throw options.error ?? new Error(options.message);
  }),
}));

let tmpDir: string;

beforeEach(async () => {
  tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "sherlo-req-test-"));
  const { default: getCwd } = await import("../../../../helpers/getCwd");
  vi.mocked(getCwd).mockReturnValue(tmpDir);
});

afterEach(async () => {
  await fs.promises.rm(tmpDir, { recursive: true, force: true });
});

function writePackageJson(content: object) {
  fs.writeFileSync(path.join(tmpDir, "package.json"), JSON.stringify(content));
}

describe("setup checks the project it runs in", () => {
  it("an app that is its own workspace root and depends on React Native is accepted", async () => {
    writePackageJson({ workspaces: ["packages/*"], dependencies: { "react-native": "0.76.0" } });
    const { default: validateProjectContext } = await import("../validateProjectContext");

    await expect(validateProjectContext()).resolves.toBeUndefined();
  });

  it("a monorepo root with no React Native of its own is still refused", async () => {
    writePackageJson({ workspaces: ["packages/*"] });
    const { default: validateProjectContext } = await import("../validateProjectContext");

    await expect(validateProjectContext()).rejects.toThrow("This folder is a monorepo root");
  });

  it("a refused monorepo root names the workspace folder that depends on React Native", async () => {
    writePackageJson({ workspaces: ["apps/*"] });
    for (const [folder, dependencies] of [
      ["mobile", { "react-native": "0.76.0" }],
      ["web", { react: "19.0.0" }],
    ] as const) {
      fs.mkdirSync(path.join(tmpDir, "apps", folder), { recursive: true });
      fs.writeFileSync(
        path.join(tmpDir, "apps", folder, "package.json"),
        JSON.stringify({ dependencies }),
      );
    }
    const { default: validateProjectContext } = await import("../validateProjectContext");

    await expect(validateProjectContext()).rejects.toThrow("This folder is a monorepo root");
    const { default: throwError } = await import("../../../../helpers/throwError");
    const refusal = JSON.stringify(vi.mocked(throwError).mock.calls.at(-1));
    expect(refusal).toContain("apps/mobile");
    expect(refusal).not.toContain("apps/web");
  });

  it("a pnpm workspace file lists the workspace folders a refused monorepo root names", async () => {
    writePackageJson({});
    fs.writeFileSync(path.join(tmpDir, "pnpm-workspace.yaml"), "packages:\n  - 'apps/*'\n");
    fs.mkdirSync(path.join(tmpDir, "apps", "mobile"), { recursive: true });
    fs.writeFileSync(
      path.join(tmpDir, "apps", "mobile", "package.json"),
      JSON.stringify({ dependencies: { "react-native": "0.76.0" } }),
    );
    const { default: validateProjectContext } = await import("../validateProjectContext");

    await expect(validateProjectContext()).rejects.toThrow("This folder is a monorepo root");
    const { default: throwError } = await import("../../../../helpers/throwError");
    expect(JSON.stringify(vi.mocked(throwError).mock.calls.at(-1))).toContain("apps/mobile");
  });

  it("a pnpm workspace file that is a folder is refused as a file setup cannot read", async () => {
    writePackageJson({});
    fs.mkdirSync(path.join(tmpDir, "pnpm-workspace.yaml"));
    const { default: validateProjectContext } = await import("../validateProjectContext");

    await expect(validateProjectContext()).rejects.toThrow();
    const { default: throwError } = await import("../../../../helpers/throwError");
    expect(JSON.stringify(vi.mocked(throwError).mock.calls.at(-1))).toContain(
      "pnpm-workspace.yaml is a folder: remove it",
    );
  });
});
