import type * as babel from "@babel/types";

/**
 * Calls `visit` on every node of a Babel tree (or list of nodes), the node itself before what is
 * under it, skipping `loc`, `extra` and the comments. A `visit` that returns `false` keeps the walk
 * out of that node.
 */
function walkNodes<Node = babel.Node>(node: unknown, visit: (node: Node) => void | false): void {
  if (Array.isArray(node)) {
    node.forEach((child) => walkNodes(child, visit));
    return;
  }
  if (typeof node !== "object" || node === null) return;
  if (typeof (node as { type?: unknown }).type === "string" && visit(node as Node) === false) {
    return;
  }
  for (const [property, child] of Object.entries(node)) {
    if (property === "loc" || property === "extra" || property.endsWith("Comments")) continue;
    walkNodes(child, visit);
  }
}

export default walkNodes;
