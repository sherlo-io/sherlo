import { describe, expect, it } from "vitest";
import validateBinariesInfo from "../getValidatedBinariesInfoAndNextBuildIndex/validateBinariesInfo";
import { BinariesInfo, BinaryInfo } from "../../types";
import { TEST_COMMAND } from "../../constants";

/**
 * Minimal valid android BinaryInfo that passes all non-ABI validations
 * (hasSherlo, buildType = preview for standard test). Tests overlay only the
 * ABI-related fields they care about.
 */
const validAndroidBinary: BinaryInfo = {
  hash: "abc123",
  buildType: "preview",
  fileName: "app-release.apk",
  s3Key: "builds/abc123/app-release.apk",
  sdkVersion: "2.0.0",
};

const command = TEST_COMMAND;

// ---------------------------------------------------------------------------
// ABI preflight – rejection
// ---------------------------------------------------------------------------

describe("ABI preflight – rejection", () => {
  it("rejects an APK missing arm64-v8a with the Expo fix hint (expo-build-properties)", () => {
    const binaries: BinariesInfo = {
      android: {
        ...validAndroidBinary,
        androidAbis: ["x86_64"],
        expoSdkVersion: "52.0.0",
      },
    };

    expect(() => validateBinariesInfo({ binariesInfo: binaries, command })).toThrow();

    try {
      validateBinariesInfo({ binariesInfo: binaries, command });
    } catch (error: any) {
      const message = error.message;
      expect(message).toContain("missing arm64-v8a native libraries");
      expect(message).toContain("Sherlo's Android simulators require arm64-v8a and x86_64");
      expect(message).toContain("expo-build-properties");
      expect(message).not.toContain("reactNativeArchitectures");
    }
  });

  it("rejects an APK missing x86_64 with the Expo fix hint (expo-build-properties)", () => {
    const binaries: BinariesInfo = {
      android: {
        ...validAndroidBinary,
        androidAbis: ["arm64-v8a"],
        expoSdkVersion: "52.0.0",
      },
    };

    expect(() => validateBinariesInfo({ binariesInfo: binaries, command })).toThrow(
      /missing x86_64 native libraries/,
    );
    expect(() => validateBinariesInfo({ binariesInfo: binaries, command })).toThrow(
      /expo-build-properties/,
    );
    expect(() => validateBinariesInfo({ binariesInfo: binaries, command })).not.toThrow(
      /reactNativeArchitectures/,
    );
  });

  it("rejects an APK missing x86_64 with the bare-RN fix hint (reactNativeArchitectures)", () => {
    const binaries: BinariesInfo = {
      android: { ...validAndroidBinary, androidAbis: ["arm64-v8a"] },
    };

    expect(() => validateBinariesInfo({ binariesInfo: binaries, command })).toThrow(
      /missing x86_64 native libraries/,
    );
    expect(() => validateBinariesInfo({ binariesInfo: binaries, command })).toThrow(
      /-PreactNativeArchitectures=arm64-v8a,x86_64/,
    );
    expect(() => validateBinariesInfo({ binariesInfo: binaries, command })).not.toThrow(
      /expo-build-properties/,
    );
  });

  it("names every missing processor kind when an APK holds neither", () => {
    const binaries: BinariesInfo = {
      android: { ...validAndroidBinary, androidAbis: ["armeabi-v7a"] },
    };

    expect(() => validateBinariesInfo({ binariesInfo: binaries, command })).toThrow(
      /missing arm64-v8a and x86_64 native libraries/,
    );
  });

  it("rejects an APK missing arm64-v8a with the bare-RN fix hint (reactNativeArchitectures)", () => {
    const binaries: BinariesInfo = {
      android: {
        ...validAndroidBinary,
        androidAbis: ["x86_64"],
        // No expoSdkVersion → bare RN path
      },
    };

    expect(() => validateBinariesInfo({ binariesInfo: binaries, command })).toThrow();

    try {
      validateBinariesInfo({ binariesInfo: binaries, command });
    } catch (error: any) {
      const message = error.message;
      expect(message).toContain("missing arm64-v8a native libraries");
      expect(message).toContain("Sherlo's Android simulators require arm64-v8a and x86_64");
      expect(message).toContain("reactNativeArchitectures");
      expect(message).not.toContain("expo-build-properties");
    }
  });

  it("includes the detected ABI list and file name in the error message", () => {
    const binaries: BinariesInfo = {
      android: {
        ...validAndroidBinary,
        androidAbis: ["x86_64", "armeabi-v7a"],
        fileName: "my-custom-build.apk",
        expoSdkVersion: "52.0.0",
      },
    };

    try {
      validateBinariesInfo({ binariesInfo: binaries, command });
      expect.unreachable("Expected validateBinariesInfo to throw");
    } catch (error: any) {
      expect(error.message).toContain("x86_64, armeabi-v7a");
      expect(error.message).toContain("my-custom-build.apk");
    }
  });
});

// ---------------------------------------------------------------------------
// ABI preflight – accept
// ---------------------------------------------------------------------------

describe("ABI preflight – accept", () => {
  it("accepts an APK holding arm64-v8a and x86_64", () => {
    const binaries: BinariesInfo = {
      android: {
        ...validAndroidBinary,
        androidAbis: ["arm64-v8a", "x86_64"],
      },
    };

    // Must not throw for ABI reasons. Other validations (hasSherlo, buildType)
    // are satisfied by validAndroidBinary, so the call should succeed.
    expect(() => validateBinariesInfo({ binariesInfo: binaries, command })).not.toThrow();
  });

  it("skips ABI validation when androidAbis is undefined (non-APK or no android binary)", () => {
    const binaries: BinariesInfo = {
      android: {
        ...validAndroidBinary,
        androidAbis: undefined,
      },
    };

    expect(() => validateBinariesInfo({ binariesInfo: binaries, command })).not.toThrow();
  });

  it("accepts an APK with an empty ABI list (no native libraries – installs on any ABI)", () => {
    const binaries: BinariesInfo = {
      android: {
        ...validAndroidBinary,
        androidAbis: [],
      },
    };

    expect(() => validateBinariesInfo({ binariesInfo: binaries, command })).not.toThrow();
  });

  it("skips ABI validation when there is no android binary at all", () => {
    const binaries: BinariesInfo = {
      ios: {
        hash: "def456",
        buildType: "preview",
        fileName: "app.ipa",
        s3Key: "builds/def456/app.ipa",
        sdkVersion: "2.0.0",
      },
    };

    expect(() => validateBinariesInfo({ binariesInfo: binaries, command })).not.toThrow();
  });
});

describe("native module preflight", () => {
  it("a build without the native module names the configuration and the pod install command that links it", () => {
    const binaries: BinariesInfo = {
      ios: {
        hash: "def456",
        buildType: "preview",
        fileName: "app.ipa",
        s3Key: "builds/def456/app.ipa",
      },
    };

    let message = "";
    try {
      validateBinariesInfo({ binariesInfo: binaries, command, iosConfiguration: "UAT.RELEASE" });
    } catch (error: any) {
      message = error.message;
    }

    expect(message).toContain("Sherlo Native Module is missing");
    expect(message).toContain('The iOS app was built with the "UAT.RELEASE" configuration.');
    expect(message).toContain("SHERLO_BUILD=storybook pod install");
  });
});
