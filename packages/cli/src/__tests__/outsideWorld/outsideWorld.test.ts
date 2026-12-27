/** The faked outside world itself: what the tests that stand on it may rely on. */
import { spawnSync } from "child_process";
import fs from "fs";
import * as nodeFetchModule from "node-fetch";
import path from "path";
import { afterEach, expect, it } from "vitest";
import { openOutsideWorld, type OutsideWorld } from ".";
import { redirected } from "./registry";

let world: OutsideWorld;
afterEach(() => world.close());

const start = (program: string, args: string[]) =>
  spawnSync(program, args, { encoding: "utf8", env: process.env });

const ask = (query: string) =>
  fetch(world.service.url, { method: "POST", body: JSON.stringify({ query, variables: {} }) }).then(
    (response) => response.json(),
  );

it("a faked program answers as told and records its arguments", async () => {
  world = await openOutsideWorld();
  const projectRoot = world.project();
  world.programs.on("npx", { stdout: "any call" });
  world.programs.on("npx", {
    argsInclude: ["bundle", "--platform ios"],
    stdout: "bundled",
    stderr: "one warning",
    code: 3,
    writes: [
      { afterFlag: "--bundle-output", content: "the bundle" },
      { path: "cache/map.bin", content: Buffer.from([0, 255]).toString("base64"), base64: true },
    ],
  });

  const args = ["react-native", "bundle", "--platform", "ios", "--bundle-output=out/main.js"];
  expect(start("npx", args)).toMatchObject({
    status: 3,
    stdout: "bundled",
    stderr: "one warning",
  });
  expect(start("npx", ["--version"])).toMatchObject({ status: 0, stdout: "any call" });

  expect(fs.readFileSync(path.join(projectRoot, "out/main.js"), "utf8")).toBe("the bundle");
  expect([...fs.readFileSync(path.join(projectRoot, "cache/map.bin"))]).toEqual([0, 255]);
  expect(world.programs.calls("npx")).toEqual([
    expect.objectContaining({ program: "npx", args, cwd: projectRoot }),
    expect.objectContaining({ args: ["--version"] }),
  ]);
});

it("an unanswered program or request fails by name", async () => {
  world = await openOutsideWorld();

  expect(start("adb", ["devices", "-l"])).toMatchObject({
    status: 127,
    stderr: "outside world: no answer for adb devices -l\n",
  });
  expect(await ask("query whoAmI { whoAmI { email } }")).toMatchObject({
    data: null,
    errors: [{ message: "outside world: no answer for whoAmI" }],
  });
  const elsewhere = await fetch(new URL("/elsewhere", world.service.url));
  expect(elsewhere.ok).toBe(false);
  expect(await elsewhere.text()).toBe("outside world: no answer for GET /elsewhere");

  // The registry's fixed address leads here too; any other one is refused, never reached.
  const { default: fetchRedirected } = redirected(nodeFetchModule);
  world.service.route("GET", "/some-package", () => ({ body: { latest: "1.2.3" } }));
  const release = await fetchRedirected("https://registry.npmjs.org/some-package");
  expect(await release.json()).toEqual({ latest: "1.2.3" });
  await expect(fetchRedirected("https://sherlo.example/")).rejects.toThrow(
    "outside world: https://sherlo.example/ is not on this machine",
  );

  // An answered request holds only what it selects, with null for what the test left out.
  world.service.answer("whoAmI", { email: "anna@example.com", name: "Anna" });
  expect(await ask("query whoAmI { whoAmI { email plan } }")).toEqual({
    data: { whoAmI: { email: "anna@example.com", plan: null } },
  });
});

it("closing gives back the folder, the environment and the clock", async () => {
  const folder = process.cwd();
  const environment = { ...process.env };
  const { stdin } = process;

  world = await openOutsideWorld();
  world.project();
  world.terminal({ isTTY: true, columns: 80 });
  world.clock.freeze("2020-01-01T00:00:00Z");
  process.env.SHERLO_TOKEN = "left by a test";
  expect(new Date().getFullYear()).toBe(2020);
  const run = await world.run(() => {
    console.log("\u001b[31mred\u001b[0m");
    process.exit(4);
  });
  expect(run).toEqual({ exitCode: 4, output: "red\n" });
  await world.close();

  expect(process.cwd()).toBe(folder);
  expect({ ...process.env }).toEqual(environment);
  expect(process.stdin).toBe(stdin);
  expect(new Date().getFullYear()).toBeGreaterThan(2020);
  expect(fs.existsSync(world.root)).toBe(false);
});
