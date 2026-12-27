/**
 * Sending an app's bundles to the service: what goes up, what the test is told about it, and what
 * a failed or impossible upload does.
 */
import { execFileSync } from "child_process";
import fs from "fs";
import path from "path";
import zlib from "zlib";
import type { Platform } from "@sherlo/api-types";
import { afterEach, beforeEach, expect, it } from "vitest";
import { openOutsideWorld, type OutsideWorld } from "../../../__tests__/outsideWorld";
import {
  applyBundleToPlatformConfig,
  realBundleUploadEffects,
  stageTheModuleMap,
  uploadBundles,
} from "..";

type Bundles = Parameters<typeof uploadBundles>[0]["bundles"];
type Bundle = NonNullable<Bundles["ios"]>;
type PhoneSide = NonNullable<Parameters<typeof uploadBundles>[0]["phoneSides"]>["ios"];

let world: OutsideWorld;
let projectRoot: string;

beforeEach(async () => {
  world = await openOutsideWorld();
  projectRoot = world.project({
    "ios/main.jsbundle": "// the iOS bundle\n",
    "ios/assets/logo.png": "the iOS picture",
    "android/index.android.bundle": "// the Android bundle\n",
    "android/assets/logo.png": "the Android picture",
  });
  offerSlots({ ios: slots("ios"), android: slots("android") });
});
afterEach(() => world.close());

const slot = (name: string) => ({ s3Key: name, url: world.service.uploadUrl(name) });

const slots = (platform: Platform) => ({
  jsBundle: slot(`${platform}/bundle`),
  assets: slot(`${platform}/assets`),
  manifest: slot(`${platform}/module-map`),
  phoneSide: slot(`${platform}/phone-side`),
});

const offerSlots = (stagedPresignedUploadUrls: object) =>
  world.service.answer("getStagedUploadUrls", { stagedPresignedUploadUrls });

const moduleMap = (platform: Platform) =>
  ({ raw: Buffer.from(`{"platform":"${platform}"}`) }) as Bundle["moduleManifest"];

const bundleOf = (platform: Platform, extra: Partial<Bundle> = {}) =>
  ({
    bundlePath: path.join(
      projectRoot,
      platform === "ios" ? "ios/main.jsbundle" : "android/index.android.bundle",
    ),
    bundleSizeMb: 1,
    ...extra,
  }) as Bundle;

const wholeBundleOf = (platform: Platform) =>
  bundleOf(platform, {
    assetsDest: path.join(projectRoot, platform, "assets"),
    moduleManifest: moduleMap(platform),
  });

const send = (
  platforms: Platform[],
  bundles: Bundles,
  phoneSides?: Parameters<typeof uploadBundles>[0]["phoneSides"],
) =>
  uploadBundles({
    platformsToTest: platforms,
    bundles,
    projectIndex: 1,
    teamId: "team",
    effects: realBundleUploadEffects("token"),
    phoneSides,
  });

const uploadedNames = () => world.service.uploads.map(({ name }) => name).sort();

const arrived = (name: string) =>
  world.service.uploads.find((upload) => upload.name === name)!.body;

it("a missing upload slot stops before anything is sent", async () => {
  offerSlots({ android: slots("android") });

  const run = await world.run(() =>
    send(["ios", "android"], { ios: wholeBundleOf("ios"), android: wholeBundleOf("android") }),
  );

  expect(run.error!.message).toBe("Staged upload slot missing for ios.");
  expect(world.service.uploads).toEqual([]);
});

it("only what was uploaded is named", async () => {
  const run = await world.run(async () => {
    const keys = await send(["ios", "android"], {
      ios: bundleOf("ios"),
      android: wholeBundleOf("android"),
    });
    return (["ios", "android"] as const).map((platform) => {
      const platformConfig = {};
      applyBundleToPlatformConfig({ platformConfig, keys: keys[platform]!, bundleSizeMb: 3 });
      return platformConfig;
    });
  });

  expect(run.value).toEqual([
    { jsBundleS3Key: "ios/bundle", bundleSizeMb: 3 },
    {
      jsBundleS3Key: "android/bundle",
      bundleSizeMb: 3,
      assetsS3Key: "android/assets",
      manifestS3Key: "android/module-map",
    },
  ]);
  expect(uploadedNames()).toEqual([
    "android/assets",
    "android/bundle",
    "android/module-map",
    "ios/bundle",
  ]);
  // The module map beside a bundle arrives gzipped, which is how the service reads it.
  expect(zlib.gunzipSync(arrived("android/module-map")).toString()).toBe('{"platform":"android"}');
});

it("a broken module map does not stop a push", async () => {
  const stage = () =>
    stageTheModuleMap({
      platform: "ios",
      ticket: "token",
      teamId: "team",
      projectIndex: 1,
      moduleMap: moduleMap("ios"),
    });

  // The project's build left no usable module map: nothing is even asked for.
  const noMap = await world.run(() =>
    stageTheModuleMap({
      platform: "ios",
      ticket: "token",
      teamId: "team",
      projectIndex: 1,
      moduleMap: null,
    }),
  );
  expect(noMap.value).toBeUndefined();
  expect(world.service.requests("getStagedUploadUrls")).toEqual([]);

  offerSlots({ ios: { jsBundle: slot("ios/bundle") } });
  const noSlot = await world.run(stage);
  expect(noSlot.error).toBeUndefined();
  expect(noSlot.value).toBeUndefined();
  expect(world.service.uploads).toEqual([]);

  offerSlots({ ios: slots("ios") });
  const stored = await world.run(stage);
  expect(stored.value).toBe("ios/module-map");
  expect(zlib.gunzipSync(arrived("ios/module-map")).toString()).toBe('{"platform":"ios"}');

  world.service.failUpload("ios/module-map", 500);
  world.clock.freeze("2026-01-01T12:00:00Z");
  const failed = await world.clock.passUntil(world.run(stage));
  expect(failed.error).toBeUndefined();
  expect(failed.value).toBeUndefined();
  expect(failed.output).toContain("Failed to upload the iOS module manifest");
  expect(failed.output).toContain("continuing without it.");

  // Beside its bundle, a module map that fails to upload is left out of what the test is told.
  const push = await world.clock.passUntil(
    world.run(() => send(["ios"], { ios: wholeBundleOf("ios") })),
  );
  expect(push.value).toEqual({
    ios: { jsBundleS3Key: "ios/bundle", assetsS3Key: "ios/assets" },
  });
});

it("the upload link is never printed", async () => {
  const link = "http://127.0.0.1:1/bundle?X-Amz-Signature=the-secret";
  offerSlots({ ios: { ...slots("ios"), jsBundle: { s3Key: "ios/bundle", url: link } } });
  world.clock.freeze("2026-01-01T12:00:00Z");

  const run = await world.clock.passUntil(world.run(() => send(["ios"], { ios: bundleOf("ios") })));

  expect(run.error!.message).toContain("Failed to upload iOS JS bundle after 3 attempts");
  expect(run.error!.message).toContain("<upload link>");
  expect(run.error!.message).not.toContain("the-secret");
  expect(run.output).not.toContain("the-secret");
});

it("the phone side goes only where there is a slot", async () => {
  const { phoneSide: _leftOut, ...withoutPhoneSide } = slots("android");
  offerSlots({ ios: slots("ios"), android: withoutPhoneSide });

  const run = await world.run(() =>
    send(
      ["ios", "android"],
      { ios: bundleOf("ios"), android: bundleOf("android") },
      {
        ios: { of: "ios" } as unknown as PhoneSide,
        android: { of: "android" } as unknown as PhoneSide,
      },
    ),
  );

  expect(run.value).toEqual({
    ios: { jsBundleS3Key: "ios/bundle", phoneSideS3Key: "ios/phone-side" },
    android: { jsBundleS3Key: "android/bundle" },
  });
  expect(uploadedNames()).toEqual(["android/bundle", "ios/bundle", "ios/phone-side"]);
  expect(JSON.parse(arrived("ios/phone-side").toString())).toEqual({ of: "ios" });
});

it("two pushes at once keep their own assets", async () => {
  const run = await world.run(() =>
    Promise.all([
      send(["ios"], { ios: wholeBundleOf("ios") }),
      send(["android"], { android: wholeBundleOf("android") }),
    ]),
  );

  expect(run.error).toBeUndefined();
  for (const [platform, picture] of [
    ["ios", "the iOS picture"],
    ["android", "the Android picture"],
  ]) {
    const archive = path.join(world.root, `${platform}.tar.gz`);
    const unpacked = path.join(world.root, `unpacked-${platform}`);
    fs.writeFileSync(archive, arrived(`${platform}/assets`));
    fs.mkdirSync(unpacked);
    execFileSync("tar", ["-xzf", archive, "-C", unpacked]);
    expect(fs.readFileSync(path.join(unpacked, "logo.png"), "utf8")).toBe(picture);
  }
});
