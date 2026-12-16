import { describe, expect, it } from "vitest";
import { STORYBOOK_INSTALLER, STORYBOOK_VERSIONS } from "../../../../constants";

/**
 * HOW SETUP RUNS STORYBOOK'S INSTALLER. The versions and flags are pinned here: a change to either
 * is made after reading `npx create-storybook@<version> --help`, and this test is changed with it.
 */
describe("how setup runs Storybook's installer", () => {
  it("setup installs Storybook 11.0.1 through create-storybook 11.0.1", () => {
    expect(STORYBOOK_INSTALLER.spec).toBe("create-storybook@11.0.1");
    expect(STORYBOOK_VERSIONS).toEqual({
      "@storybook/react-native": "11.0.1",
      "@storybook/react-native-ui-lite": "11.0.1",
      storybook: "11.0.1",
    });
  });

  // The options create-storybook 11.0.1 lists in its `--help`, the ones setup passes: the project
  // type, no install of its own, no questions, no telemetry.
  it("every installer flag is one create-storybook 11.0.1 accepts", () => {
    const accepted = ["--type", "--skip-install", "--yes", "--disable-telemetry"];
    const flags = STORYBOOK_INSTALLER.flags.filter((word) => word.startsWith("--"));

    expect(flags).toEqual(accepted);
    expect(STORYBOOK_INSTALLER.flags[STORYBOOK_INSTALLER.flags.indexOf("--type") + 1]).toBe(
      "react_native",
    );
  });
});
