import { importSuiteDependency } from "./project-facts.mts";

/** A node of the syntax tree `@babel/parser` builds. */
export type AstNode = Record<string, unknown> & { type: string; start: number; end: number };

export const CALLS = ["CallExpression", "OptionalCallExpression"];
export const MEMBERS = ["MemberExpression", "OptionalMemberExpression"];

const EXPECT_NAME = "expect";
const EXPECT_VARIANTS = ["soft", "poll"];
const TYPE_WRAPPERS = ["TSNonNullExpression", "TSAsExpression", "TSSatisfiesExpression", "TSTypeAssertion"];
const SKIPPED_KEYS = new Set([
  "loc",
  "extra",
  "leadingComments",
  "trailingComments",
  "innerComments",
  "comments",
  "tokens",
]);

const { parse } = await importSuiteDependency<typeof import("@babel/parser")>("@babel/parser");

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isNode(value: unknown): value is AstNode {
  return (
    isRecord(value) &&
    typeof value["type"] === "string" &&
    typeof value["start"] === "number" &&
    typeof value["end"] === "number"
  );
}

/**
 * The program of a TypeScript module.
 *
 * @throws Error with the first line of the parser's message when the source cannot be parsed.
 */
export function parseProgram(source: string): AstNode {
  let parsed: unknown;
  try {
    parsed = parse(source, { sourceType: "module", plugins: ["typescript"] });
  } catch (error) {
    throw new Error(error instanceof Error ? (error.message.split("\n")[0] ?? "").trim() : String(error));
  }
  if (isRecord(parsed) && isNode(parsed["program"])) {
    return parsed["program"];
  }
  throw new Error("the parser returned no program");
}

/** The node's children, without locations, comments and tokens. */
export function childrenOf(node: AstNode): AstNode[] {
  const children: AstNode[] = [];
  for (const [key, value] of Object.entries(node)) {
    if (!SKIPPED_KEYS.has(key)) {
      children.push(...(Array.isArray(value) ? value : [value]).filter(isNode));
    }
  }
  return children;
}

/** Every node of the tree under `node`, `node` included, for which `wanted` holds, in source order. */
export function collect(node: AstNode, wanted: (node: AstNode) => boolean, found: AstNode[] = []): AstNode[] {
  if (wanted(node)) {
    found.push(node);
  }
  for (const child of childrenOf(node)) {
    collect(child, wanted, found);
  }
  return found;
}

/** The line the node starts or ends on; 0 when it has no location. */
export function lineOf(node: unknown, which: "start" | "end" = "start"): number {
  const loc = isRecord(node) ? node["loc"] : undefined;
  const position = isRecord(loc) ? loc[which] : undefined;
  const line = isRecord(position) ? position["line"] : undefined;
  return typeof line === "number" ? line : 0;
}

export function nameOf(node: unknown): string | undefined {
  return isNode(node) && node.type === "Identifier" && typeof node["name"] === "string" ? node["name"] : undefined;
}

/** True for `a.b` and `a?.b`, not for `a[b]`. */
export function isMember(node: unknown): node is AstNode {
  return isNode(node) && MEMBERS.includes(node.type) && node["computed"] !== true;
}

export function argumentsOf(call: AstNode): unknown[] {
  return Array.isArray(call["arguments"]) ? call["arguments"] : [];
}

/** The node without the TypeScript wrappers around it (`x!`, `x as T`, `x satisfies T`, `<T>x`). */
export function unwrapped(node: unknown): unknown {
  let current = node;
  while (isNode(current) && TYPE_WRAPPERS.includes(current.type)) {
    current = current["expression"];
  }
  return current;
}

/** True for a call of `expect`, `expect.soft` or `expect.poll`. */
export function isExpectCall(node: unknown): boolean {
  if (!isNode(node) || !CALLS.includes(node.type)) {
    return false;
  }
  const callee = unwrapped(node["callee"]);
  return (
    nameOf(callee) === EXPECT_NAME ||
    (isMember(callee) &&
      nameOf(callee["object"]) === EXPECT_NAME &&
      EXPECT_VARIANTS.includes(nameOf(callee["property"]) ?? ""))
  );
}
