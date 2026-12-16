import { describe, expect, it } from "vitest";
import { maskScreen } from "../maskScreen";

const ESC = String.fromCharCode(27);

describe("maskScreen folds what a real run prints as the signed pictures draw it", () => {
  it("a locally built Sherlo version reads as the Sherlo version", () => {
    const line = (version: string) => `✔ Installed Sherlo ${version}`;

    expect(
      maskScreen(line("3.0.0-alpha.0-local.1472cf5"), { sherloVersion: "3.0.0-alpha.0" }),
    ).toBe(line("<SHERLO_VERSION>"));
    expect(maskScreen(line("3.0.0-alpha.0-local.1472cf"), { sherloVersion: "3.0.0-alpha.0" })).toBe(
      line("3.0.0-alpha.0-local.1472cf"),
    );
    expect(
      maskScreen(line("3x0.0-alpha.0-local.1472cf5"), { sherloVersion: "3.0.0-alpha.0" }),
    ).toBe(line("3x0.0-alpha.0-local.1472cf5"));
    expect(maskScreen(line("2.9.0-local.1472cf5"), { sherloVersion: "3.0.0-alpha.0" })).toBe(
      line("2.9.0-local.1472cf5"),
    );
  });

  it("a screen that starts with column-one moves reads as the captured screen does", () => {
    const waiting = "⠋ Waiting for you to click Authorize...";

    expect(maskScreen(`${ESC}[1G${ESC}[1G${waiting}`, {})).toBe(waiting);
    expect(maskScreen(`ok\n${ESC}[1G${ESC}[1G${waiting}\n${ESC}[1Gnext`, {})).toBe(
      `ok\n${waiting}\nnext`,
    );
  });
});
