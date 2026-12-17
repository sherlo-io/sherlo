import { describe, expect, it } from "vitest";
import parseBabelProgram from "../parseBabelProgram";
import walkNodes from "../walkNodes";

function typesIn(code: string, stopAt?: string): string[] {
  const seen: string[] = [];
  walkNodes<{ type: string }>(parseBabelProgram(code), (node) => {
    seen.push(node.type);
    if (node.type === stopAt) return false;
  });
  return seen;
}

describe("walking a Babel tree", () => {
  it("visits a node before the nodes under it", () => {
    expect(typesIn("a + 1;")).toEqual([
      "Program",
      "ExpressionStatement",
      "BinaryExpression",
      "Identifier",
      "NumericLiteral",
    ]);
  });

  it("stays out of a node whose visit returns false", () => {
    expect(typesIn("a + 1;", "BinaryExpression")).toEqual([
      "Program",
      "ExpressionStatement",
      "BinaryExpression",
    ]);
  });

  it("never visits a comment", () => {
    expect(typesIn("// note\na;")).not.toContain("CommentLine");
  });
});
