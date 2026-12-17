import { describe, expect, it } from "vitest";
import parseBabelProgram from "../parseBabelProgram";

describe("parsing a source file into a Babel program", () => {
  it("reads TypeScript and JSX", () => {
    const program = parseBabelProgram("const a: number = 1; const b = <View />;");
    expect(program?.body).toHaveLength(2);
  });

  it("gives null for code that does not parse", () => {
    expect(parseBabelProgram("const = ;")).toBeNull();
  });
});
