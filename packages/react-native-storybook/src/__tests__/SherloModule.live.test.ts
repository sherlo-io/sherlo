/**
 * Tests for the live SherloModule wrapper (createSherloModule).
 * Mocks the underlying TurboModule (NativeSherloModule spec) and asserts:
 *  - the module has no file calls
 *  - getMode/getConfig/getLastState delegate to getConstants()
 *  - constants merge correctly across new-arch (getSherloConstants) and old-arch (getConstants)
 */

// vi.hoisted() runs before mock factories, making these safe to use in factory closures.
const {
  mockGetSherloConstants,
  mockGetConstants,
  mockSendNativeError,
  mockGetInspectorData,
  mockStabilize,
  mockIsScrollable,
  mockScrollToCheckpoint,
  mockOpenTesting,
} = vi.hoisted(() => ({
  mockGetSherloConstants: vi.fn(),
  mockGetConstants: vi.fn(),
  mockSendNativeError: vi.fn(),
  mockGetInspectorData: vi.fn(),
  mockStabilize: vi.fn(),
  mockIsScrollable: vi.fn(),
  mockScrollToCheckpoint: vi.fn(),
  mockOpenTesting: vi.fn(),
}));

vi.mock("../specs/NativeSherloModule", () => ({
  default: {
    getSherloConstants: mockGetSherloConstants,
    getConstants: mockGetConstants,
    sendNativeError: mockSendNativeError,
    getInspectorData: mockGetInspectorData,
    stabilize: mockStabilize,
    isScrollable: mockIsScrollable,
    scrollToCheckpoint: mockScrollToCheckpoint,
    openStorybook: vi.fn(),
    toggleStorybook: vi.fn(),
    notifyGetStorybookCalled: vi.fn(),
    openTesting: mockOpenTesting,
  },
}));

const platform = vi.hoisted(() => ({ OS: "ios" }));
vi.mock("react-native", () => ({
  NativeModules: {},
  Platform: platform,
}));

vi.mock("../helpers/isExpoGo", () => ({ default: false }));

import SherloModule from "../SherloModule";
import NativeSherloModuleMock from "../specs/NativeSherloModule";

const NEW_ARCH_CONSTANTS = {
  mode: "testing",
  config: JSON.stringify({
    stabilization: {
      requiredMatches: 3,
      minScreenshotsCount: 3,
      intervalMs: 500,
      timeoutMs: 5000,
      threshold: 0,
      includeAA: true,
    },
  }),
  lastState: JSON.stringify({ nextSnapshot: { storyId: "comp--story" }, requestId: "req-1" }),
  nativeVersion: "2.0.0",
};

const OLD_ARCH_CONSTANTS = {
  mode: "default",
  config: JSON.stringify({
    stabilization: {
      requiredMatches: 2,
      minScreenshotsCount: 2,
      intervalMs: 300,
      timeoutMs: 4000,
      threshold: 0,
      includeAA: false,
    },
  }),
  lastState: "",
  nativeVersion: "1.5.0",
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("SherloModule live - no file calls", () => {
  it("has no way to write or read a file, and no driver to ask", () => {
    expect(SherloModule).not.toHaveProperty("appendFile");
    expect(SherloModule).not.toHaveProperty("readFile");
    expect(SherloModule).not.toHaveProperty("getDriver");
  });
});

describe("SherloModule live - constants merge (new-arch vs old-arch)", () => {
  it("new-arch (getSherloConstants) supplies mode and nativeVersion", () => {
    mockGetSherloConstants.mockReturnValue(NEW_ARCH_CONSTANTS);
    mockGetConstants.mockReturnValue({});
    expect(SherloModule.getMode()).toBe("testing");
    expect(SherloModule.getNativeVersion()).toBe("2.0.0");
  });

  it("old-arch (getConstants only) supplies mode when getSherloConstants returns empty", () => {
    mockGetSherloConstants.mockReturnValue({});
    mockGetConstants.mockReturnValue(OLD_ARCH_CONSTANTS);
    expect(SherloModule.getMode()).toBe("default");
    expect(SherloModule.getNativeVersion()).toBe("1.5.0");
  });
});

describe("SherloModule live - whether a text field can take focus", () => {
  afterEach(() => {
    platform.OS = "ios";
  });

  it("a native build that locks focus in testing mode says so, and fields cannot take focus", () => {
    mockGetSherloConstants.mockReturnValue({ ...NEW_ARCH_CONSTANTS, fieldsTakeFocus: false });
    mockGetConstants.mockReturnValue({});
    expect(SherloModule.fieldsTakeFocus()).toBe(false);
  });

  it("a native build that leaves focus alone says so, and fields can take focus", () => {
    mockGetSherloConstants.mockReturnValue({ ...NEW_ARCH_CONSTANTS, fieldsTakeFocus: true });
    mockGetConstants.mockReturnValue({});
    expect(SherloModule.fieldsTakeFocus()).toBe(true);
  });

  it("an iOS native build from before the answer locks focus when the runner drives it", () => {
    mockGetSherloConstants.mockReturnValue({ ...NEW_ARCH_CONSTANTS, driver: "runner" });
    mockGetConstants.mockReturnValue({});
    expect(SherloModule.fieldsTakeFocus()).toBe(false);
  });

  it("an iOS native build from before the driver was named had only the runner, so it locks focus", () => {
    mockGetSherloConstants.mockReturnValue(NEW_ARCH_CONSTANTS);
    mockGetConstants.mockReturnValue({});
    expect(SherloModule.fieldsTakeFocus()).toBe(false);
  });

  it("an iOS native build from before the answer leaves focus alone when a capture drives it", () => {
    mockGetSherloConstants.mockReturnValue({ ...NEW_ARCH_CONSTANTS, driver: "capture" });
    mockGetConstants.mockReturnValue({});
    expect(SherloModule.fieldsTakeFocus()).toBe(true);
  });

  it("an Android native build from before the answer leaves focus alone", () => {
    platform.OS = "android";
    mockGetSherloConstants.mockReturnValue(NEW_ARCH_CONSTANTS);
    mockGetConstants.mockReturnValue({});
    expect(SherloModule.fieldsTakeFocus()).toBe(true);
  });
});

describe("SherloModule live - getConfig / getLastState", () => {
  beforeEach(() => {
    mockGetSherloConstants.mockReturnValue(NEW_ARCH_CONSTANTS);
    mockGetConstants.mockReturnValue({});
  });

  it("getConfig() parses the config JSON string", () => {
    const config = SherloModule.getConfig();
    expect(config.stabilization).toBeDefined();
    expect(config.stabilization.requiredMatches).toBe(3);
  });

  it("getConfigOrDefault() parses the config JSON string too, when there is one", () => {
    const config = SherloModule.getConfigOrDefault();
    expect(config.stabilization.requiredMatches).toBe(3);
  });

  it("getLastState() returns parsed last state when set", () => {
    const state = SherloModule.getLastState();
    expect(state).toBeDefined();
    expect(state?.nextSnapshot.storyId).toBe("comp--story");
    expect(state?.requestId).toBe("req-1");
  });

  it("getLastState() returns undefined when lastState is empty string", () => {
    mockGetSherloConstants.mockReturnValue({ ...NEW_ARCH_CONSTANTS, lastState: "" });
    expect(SherloModule.getLastState()).toBeUndefined();
  });

  it("getLastState() returns undefined when lastState is empty object", () => {
    mockGetSherloConstants.mockReturnValue({
      ...NEW_ARCH_CONSTANTS,
      lastState: JSON.stringify({}),
    });
    expect(SherloModule.getLastState()).toBeUndefined();
  });

  it("sendNativeError() JSON-stringifies data before calling native", () => {
    const data = { jsVersion: "2.0.0", nativeVersion: "1.0.0" };
    SherloModule.sendNativeError("ERROR_SDK_COMPATIBILITY", "msg", data);
    expect(mockSendNativeError).toHaveBeenCalledWith(
      "ERROR_SDK_COMPATIBILITY",
      "msg",
      JSON.stringify(data),
    );
  });

  it("sendNativeError() passes empty string when data is undefined", () => {
    SherloModule.sendNativeError("ERROR_CODE", "msg");
    expect(mockSendNativeError).toHaveBeenCalledWith("ERROR_CODE", "msg", "");
  });

  it("isTurboModule is true when TurboModule is present", () => {
    expect(SherloModule.isTurboModule).toBe(true);
  });
});

describe("SherloModule live - openTesting", () => {
  it("JSON-encodes the config and defaults a missing storyId to the empty string", () => {
    const config = { stabilization: { requiredMatches: 3 } } as any;
    SherloModule.openTesting(undefined, config);
    expect(mockOpenTesting).toHaveBeenCalledWith("", JSON.stringify(config));
  });

  it("passes the storyId through when given", () => {
    const config = { stabilization: { requiredMatches: 3 } } as any;
    SherloModule.openTesting("comp--story", config);
    expect(mockOpenTesting).toHaveBeenCalledWith("comp--story", JSON.stringify(config));
  });
});

describe("SherloModule live - getConfigOrDefault() with nothing on disk", () => {
  // A capture restarts the app into testing mode with no config.sherlo ever written to the
  // device. Native reports that absence as null (NSNull on iOS, a null JSONObject on Android),
  // which crosses the bridge as the constant `config: null` below.
  const NO_CONFIG_ON_DISK = { ...NEW_ARCH_CONSTANTS, config: null as unknown as string };

  it("getConfig() throws, because there is nothing to parse", () => {
    mockGetSherloConstants.mockReturnValue(NO_CONFIG_ON_DISK);
    mockGetConstants.mockReturnValue({});
    expect(() => SherloModule.getConfig()).toThrow("Config is undefined");
  });

  it("getConfigOrDefault() falls back to the SDK defaults instead of throwing", () => {
    mockGetSherloConstants.mockReturnValue(NO_CONFIG_ON_DISK);
    mockGetConstants.mockReturnValue({});
    const config = SherloModule.getConfigOrDefault();
    expect(config.stabilization.requiredMatches).toBe(3);
  });
});

describe("SherloModule live - the native tap", () => {
  const native = NativeSherloModuleMock as unknown as { tap?: unknown };

  afterEach(() => {
    delete native.tap;
  });

  it("tap() answers null when the native module has no such method, so the step falls back to the synthetic press", async () => {
    expect(native.tap).toBeUndefined();
    expect(await SherloModule.tap(10, 20, 150)).toBeNull();
  });

  it("tap() hands the point and the hold to the native method and returns its answer", async () => {
    const answer = { reachedReact: true, hitTag: 7, hitClass: "RCTViewComponentView", missing: [] };
    const tap = vi.fn().mockResolvedValue(answer);
    native.tap = tap;
    expect(await SherloModule.tap(10, 20, 150)).toEqual(answer);
    expect(tap).toHaveBeenCalledWith(10, 20, 150);
  });
});
