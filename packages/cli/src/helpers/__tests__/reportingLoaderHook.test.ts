/**
 * Starting error reporting must not register a module loader hook: Node 26 deprecates
 * module.register() and prints DEP0205 after every command, which breaks JSON answers.
 */
import { describe, expect, it } from "vitest";
import reporting from "../reporting";

describe("starting error reporting", () => {
  it("prints no Node deprecation warning", async () => {
    const warnings: string[] = [];
    const listen = (warning: Error) => warnings.push(`${warning.name} ${warning.message}`);
    process.on("warning", listen);

    reporting.init();
    // Node raises a warning on the next tick, so wait one turn of the loop.
    await new Promise((resolve) => setTimeout(resolve, 50));
    process.off("warning", listen);

    expect(warnings.filter((warning) => warning.startsWith("DeprecationWarning"))).toEqual([]);
  });
});
