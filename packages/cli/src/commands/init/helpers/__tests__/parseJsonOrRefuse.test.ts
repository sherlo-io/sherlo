import { describe, expect, it } from "vitest";
import parseJsonOrRefuse, { refuseInvalidJson } from "../parseJsonOrRefuse";

describe("a file of the person that holds JSON", () => {
  it("is parsed when it is valid JSON", () => {
    expect(parseJsonOrRefuse<{ name: string }>('{"name":"app"}', "package.json")).toEqual({
      name: "app",
    });
  });

  it("is refused naming the file when it is not valid JSON", () => {
    expect(() => parseJsonOrRefuse('{"name":', "mobile/package.json")).toThrow(
      /mobile\/package\.json isn't valid JSON/,
    );
  });

  it("is refused with the words of the error it is given", () => {
    expect(() => refuseInvalidJson("package.json", new Error("EACCES: no way in"))).toThrow(
      /package\.json isn't valid JSON/,
    );
  });
});
