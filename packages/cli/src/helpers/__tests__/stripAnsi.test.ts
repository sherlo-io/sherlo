import { describe, expect, it } from "vitest";
import stripAnsi from "../stripAnsi";

describe("stripping escape codes from a string", () => {
  it("colours go and the words stay", () => {
    expect(stripAnsi("\u001b[31mred\u001b[0m text")).toBe("red text");
  });

  it("a cursor mode with a question mark goes", () => {
    expect(stripAnsi("a\u001b[?25lb")).toBe("ab");
  });

  it("a terminal link goes and its text stays, whichever way it ends", () => {
    expect(stripAnsi("\u001b]8;;https://x.dev\u0007link\u001b]8;;\u0007")).toBe("link");
    expect(stripAnsi("\u001b]8;;https://x.dev\u001b\\link\u001b]8;;\u001b\\")).toBe("link");
  });
});
