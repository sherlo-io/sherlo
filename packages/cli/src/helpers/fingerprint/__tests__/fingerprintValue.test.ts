/**
 * The fingerprint of an app: the value that says whether an app build can be used again. Every case
 * runs the real `@expo/fingerprint` over real files; only the programs it starts are faked.
 */
import fs from "fs";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { OutsideWorld } from "../../../__tests__/outsideWorld";
import { writeFiles } from "../../../__tests__/outsideWorld/project";
import { makeLiveAppBuilder } from "../../../seams";
import { computeBaseFingerprint } from "../index";
import {
  appJson,
  BARE,
  CONFIG_LOAD,
  EXPO,
  FINGERPRINT_CONFIG,
  HASH,
  hashes,
  install,
  openFingerprintWorld,
} from "./fingerprintProjects";

let world: OutsideWorld;
let listeners: (() => void)[];

beforeEach(async () => {
  world = await openFingerprintWorld();
  listeners = [];
});

afterEach(async () => {
  for (const listener of listeners) (process as NodeJS.EventEmitter).off(CONFIG_LOAD, listener);
  await world.close();
});

function onConfigLoad(listener: () => void): void {
  listeners.push(listener);
  (process as NodeJS.EventEmitter).on(CONFIG_LOAD, listener);
}

describe("the fingerprint of an app", () => {
  it("the fingerprint of a known project is a pinned value", async () => {
    const project = world.project({
      "package.json": '{"name":"pinned","version":"1.0.0"}\n',
      "Gemfile.lock": "# pinned gemfile lockfile\n",
    });

    const { android, ios } = await computeBaseFingerprint(project);

    expect({ android: android.hash, ios: ios.hash, native: ios.nativeFingerprint }).toEqual({
      android: "a067c443815d678ab7dbd35a9e4e3b62ff6ec2b7eb803af2e09255c94198cc5d",
      ios: "40c4b98aac9a3a96004cd5dca17c42e0b293ba4cf45713063a0c967f596c438f",
      native: "b72ed2741e4603db7dd4465f87c1604bd395d0a1029efc5f52e2941a1ccf63e8",
    });
    expect(android.nativeFingerprint).toBe(ios.nativeFingerprint);
    expect(ios.preimage?.workflow).toBe("managed");
    expect(ios.preimage?.lockfiles).toEqual([
      { file: "Gemfile.lock", digest: expect.stringMatching(HASH) },
    ]);
    expect(android.preimage?.lockfiles).toEqual([]);
  });

  it("the same project gives the same fingerprint wherever it is run", async () => {
    const files = { ...EXPO, "app.json": appJson() };
    const project = world.project(files);
    // Two names of one folder in one environment, so both at once.
    const [first, dotted] = await Promise.all([hashes(project), hashes(".")]);

    expect(dotted, 'the root written as "."').toEqual(first);
    expect(await hashes(world.project(files)), "a clean reinstall").toEqual(first);

    Object.assign(process.env, {
      NODE_ENV: "development",
      npm_lifecycle_event: "start",
      SHERLO_BUILD: "off",
    });
    process.chdir(project);
    expect(await hashes("."), "another command's environment").toEqual(first);
    const autolinking = world.programs.calls("npx").pop()!.env;
    expect(autolinking.NODE_ENV).toBe("production");
    expect(autolinking.SHERLO_BUILD).toBe("storybook");
    expect(autolinking.npm_lifecycle_event).toBeUndefined();

    const language = process.env.LANG;
    onConfigLoad(() => {
      process.env.LANG = "set-by-a-config-load";
    });
    expect(await hashes(project), "a config load that changes the environment").toEqual(first);
    expect(process.env.LANG).toBe(language);

    const enclosing = world.project({ ".gitignore": "apps/\n" }, { git: true });
    const nested = path.join(enclosing, "apps", "bare");
    writeFiles(nested, { "package.json": { name: "bare" }, ...BARE });
    const untracked = await computeBaseFingerprint(nested);
    expect(untracked.ios.preimage?.workflow).toBe("bare");
  });

  it("generated native folders move nothing", async () => {
    const project = world.project(
      { "app.json": appJson(), "fingerprint.config.js": FINGERPRINT_CONFIG },
      { git: true },
    );
    const beforePrebuild = await hashes(project);
    writeFiles(project, {
      "android/app/build.gradle": "android {}",
      "ios/Generated/Info.plist": "<dict/>",
    });
    const generated = await computeBaseFingerprint(project);
    expect(generated.android.preimage?.workflow, "folders git does not track").toBe("managed");
    fs.rmSync(path.join(project, "android"), { recursive: true });
    fs.rmSync(path.join(project, "ios"), { recursive: true });
    expect(await hashes(project), "a prebuild then undone").toEqual(beforePrebuild);
  });

  it("the caller's environment is left as it was", async () => {
    const project = world.project(BARE);
    const machine = makeLiveAppBuilder(async () => {
      throw new Error("nothing should run");
    });
    process.env.NODE_ENV = "development";
    process.env.SHERLO_BUILD = "off";
    const before = { ...process.env };
    let hasAndroidSdk: Promise<boolean> | undefined;
    onConfigLoad(() => {
      hasAndroidSdk ??= machine.hasTool("android-sdk", project);
    });

    await Promise.all([hashes(project), hashes(project)]);

    expect(process.env).toEqual(before);
    expect(await hasAndroidSdk).toBe(true);

    onConfigLoad(() => {
      throw new Error("the config is broken");
    });
    const failed = await computeBaseFingerprint(project);
    expect(failed.ios.hash).toBeNull();
    expect(process.env).toEqual(before);
  });

  it("a project that cannot be fingerprinted says why", async () => {
    const project = world.project({
      ...EXPO,
      "package.json": { name: "my-app", dependencies: { "expo-crypto": "~1.0.0" } },
      "app.json": appJson({ extra: { apiKey: "sk-live-customer-secret" } }),
    });
    const missing = await computeBaseFingerprint(project);
    for (const platform of ["android", "ios"] as const) {
      expect(missing[platform]).toEqual({
        hash: null,
        debugMessage:
          'package.json declares "expo-crypto", which is not installed in node_modules; the native identity cannot be honestly computed until dependencies are installed.',
      });
    }

    // Installed one folder up, as a monorepo hoists it.
    install(world.root, "expo-crypto", "1.0.0");
    world.programs.on("npx", { argsInclude: "resolve", code: 1 });
    const computed = await computeBaseFingerprint(project);
    expect(computed.android.hash, "autolinking that fails").toMatch(HASH);
    expect(computed.android.preimage?.autolinkedModules).toEqual([]);
    expect(computed.android.preimage?.nativeSources).toContainEqual({
      type: "contents",
      id: "expoConfig",
      hash: expect.any(String),
    });
    expect(JSON.stringify(computed)).not.toContain("sk-live-customer-secret");

    onConfigLoad(() => {
      throw new Error("the config is broken");
    });
    const failed = await computeBaseFingerprint(project);
    expect(failed.android).toEqual({
      hash: null,
      debugMessage: "the fingerprint failed: the config is broken",
    });
  });
});
