import type { AstNode } from "./spec-syntax.mts";

import { execFile } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { devNull, tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, posix, relative, resolve, sep } from "node:path";

import { runVariables } from "./browser-secrets.mts";
import {
  findProjectDir,
  NODE_MODULES,
  PLAYWRIGHT_CLI,
  playwrightConfigArgs,
  ROOT_SUITE_DIR,
  readProjectFactsIn,
  suitePackageDir,
} from "./project-facts.mts";
import {
  argumentsOf,
  CALLS,
  collect,
  isExpectCall,
  isMember,
  isNode,
  isRecord,
  lineOf,
  MEMBERS,
  nameOf,
  parseProgram,
  unwrapped,
} from "./spec-syntax.mts";
import { standMode } from "./stand.mts";

export type ProveFailsResult = { failed: boolean; output: string; mutated: string; file: string };

type TestRef = { project: string; title: string; line: number; expectedStatus: string };

type Outcome = { status: string; expectedStatus: string; messages: string[]; failedSteps: string[] };

type Edit = { start: number; end: number; text: string };

const CLI_FILE_NAME = "prove-fails.mts";
const TEMP_PREFIX = "prove-fails-";
const RUN_TIMEOUT_MS = 300_000;
const MAX_BUFFER = 64 * 1024 * 1024;
const SAFE_GIT_ARGS = ["-c", "core.fsmonitor=false", "-c", `core.hooksPath=${devNull}`];
const SAFE_GIT_ENV = { GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0", GIT_NO_LAZY_FETCH: "1" };
const MAX_OUTPUT = 3000;
const MAX_PROBLEM = 300;
const PROJECT_FLAG = /^--project=([\w.-]+)$/;
const IN_FLAG = /^--in=(.+)$/;
const TEST_LINE_FLAG = /^--test-line=(\d+)$/;
const ARRANGE_STEP = "arrange:";
const ASSERT_STEPS = ["assert:", "act and assert:"];
const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, "g");
const REGEX_SPECIALS = /[.*+?^${}()|[\]\\]/g;
const ENV_FILE = /^\.env(\..+)?$/;
const ENV_EXAMPLE = ".env.example";
const MUTATION_SUFFIX = "__mutated__";
const MATCHERS = [
  "toBe",
  "toEqual",
  "toStrictEqual",
  "toMatch",
  "toContain",
  "toHaveLength",
  "toHaveCount",
  "toHaveText",
  "toContainText",
  "toHaveValue",
  "toHaveURL",
  "toHaveTitle",
];
const NUMERIC_MATCHERS = ["toHaveLength", "toHaveCount"];
const TEXT_MATCHERS = [
  "toMatch",
  "toContain",
  "toHaveText",
  "toContainText",
  "toHaveValue",
  "toHaveURL",
  "toHaveTitle",
];
const CONTAINER_MATCHERS = ["toEqual", "toStrictEqual", "toMatchObject"];
/** Text matchers of a locator that also take an array, one expected text per element. */
const ARRAY_TEXT_MATCHERS = ["toHaveText", "toContainText"];
const APPENDED_ELEMENT = jsonString(MUTATION_SUFFIX);
const TEXT_TYPES = ["StringLiteral", "TemplateLiteral"];
const UNORDERED = "arrayContaining";
const CONTAINING = [UNORDERED, "objectContaining"];
const OPPOSITES: Readonly<Record<string, string>> = {
  toBeTruthy: "toBeFalsy",
  toBeFalsy: "toBeTruthy",
  toBeNull: "toBeUndefined",
  toBeUndefined: "toBeDefined",
  toBeDefined: "toBeUndefined",
  toBeDisabled: "toBeEnabled",
  toBeEnabled: "toBeDisabled",
  toBeVisible: "toBeHidden",
  toBeHidden: "toBeVisible",
};
/** Locator state matchers with no opposite of their own: the mutation negates them with `.not`. */
const NEGATABLE = ["toBeChecked", "toBeEditable", "toBeEmpty", "toBeAttached", "toBeFocused", "toBeInViewport"];
/** Locator state matchers, whose one argument, if any, is an options object (`{ timeout }`, `{ checked: false }`). */
const STATE_MATCHERS = ["toBeDisabled", "toBeEnabled", "toBeVisible", "toBeHidden", ...NEGATABLE];
/**
 * The state matchers that only say an element is there: the text or name of their locator is what the case expects, so
 * the proof breaks that first ({@link locatorEdit}) and flips the state only for a locator with no literal. The other
 * states (`toBeDisabled`, `toBeChecked`, ...) are flipped: a broken name would prove the element exists, not its state.
 */
const PRESENCE_MATCHERS = ["toBeVisible", "toBeAttached"];
const MATCHER_CHAIN = ["resolves", "rejects"];
/**
 * The matchers of a locator that fail when no element matches it: with no argument, or with one the proof cannot
 * change (a regular expression), the locator's own text or name is the expected value. `toBeHidden`, `toHaveCount` and
 * `toBeEmpty` are not among them: no element passes or may pass them.
 */
const LOCATOR_MATCHERS = [
  "toBeVisible",
  "toBeAttached",
  "toBeEnabled",
  "toBeDisabled",
  "toBeEditable",
  "toBeChecked",
  "toBeFocused",
  "toBeInViewport",
  "toHaveText",
  "toContainText",
  "toHaveValue",
  "toHaveValues",
  "toHaveAttribute",
  "toHaveClass",
  "toHaveId",
  "toHaveRole",
  "toHaveAccessibleName",
  "toHaveAccessibleDescription",
];
/** The locator methods whose first argument is the text or name of the element: `page.getByText("Saved")`. */
const TEXT_LOCATORS = ["getByText", "getByLabel", "getByPlaceholder", "getByAltText", "getByTitle"];
/** The locator methods with an options object whose `name` or `hasText` is the element's text: `getByRole(r, { name })`. */
const OPTION_LOCATORS: Readonly<Record<string, string[]>> = {
  getByRole: ["name"],
  locator: ["hasText"],
  filter: ["hasText"],
};
const NEGATION = "not";
const LINE_BREAK = new RegExp(`\\r\\n|[\\n\\r${String.fromCharCode(0x2028)}${String.fromCharCode(0x2029)}]`);
const QA_DIR = ".qa";
const TEST_FUNCTIONS = ["ArrowFunctionExpression", "FunctionExpression"];
const INHERITED_PLAYWRIGHT = /^(PW_|TEST_WORKER_INDEX$|TEST_PARALLEL_INDEX$|FORCE_COLOR$)/;

function problem(text: string): Error {
  return new Error(`prove-fails: ${text}`);
}

function firstLine(text: string): string {
  return (text.trim().split("\n")[0] ?? "").trim().slice(0, MAX_PROBLEM);
}

function normalize(path: string): string {
  return path.replaceAll("\\", "/");
}

function isInside(parent: string, candidate: string): boolean {
  const path = relative(parent, candidate);
  return path !== "" && path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}

function quietly(action: () => void): void {
  try {
    action();
  } catch {
    return;
  }
}

function exitCodeOf(error: { code?: number | string | null | undefined } | null): number {
  if (error === null) {
    return 0;
  }
  return typeof error.code === "number" ? error.code : -1;
}

function run(
  file: string,
  args: readonly string[],
  cwd: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<{ stdout: string; stderr: string; failed: boolean; code: number }> {
  return new Promise((done) => {
    const child = execFile(
      file,
      [...args],
      { cwd, env, timeout: RUN_TIMEOUT_MS, maxBuffer: MAX_BUFFER, encoding: "utf8", windowsHide: true },
      (error, stdout, stderr) => {
        done({ stdout, stderr, failed: error !== null, code: exitCodeOf(error) });
      },
    );
    child.stdin?.end();
  });
}

function runGit(args: readonly string[], cwd: string): ReturnType<typeof run> {
  return run("git", [...SAFE_GIT_ARGS, ...args], cwd, { ...process.env, ...SAFE_GIT_ENV });
}

async function git(args: readonly string[], cwd: string): Promise<string> {
  const result = await runGit(args, cwd);
  if (result.failed) {
    throw problem(`git ${args[0] ?? ""} failed: ${firstLine(result.stderr)}`);
  }
  return result.stdout;
}

function isAssertionCall(node: AstNode): boolean {
  const callee = unwrapped(node["callee"]);
  if (!CALLS.includes(node.type) || !isNode(callee) || !MEMBERS.includes(callee.type)) {
    return false;
  }
  let current = unwrapped(callee["object"]);
  while (isNode(current) && MEMBERS.includes(current.type)) {
    current = unwrapped(current["object"]);
  }
  return isExpectCall(current);
}

type MatcherCall = { name: string; property: AstNode; not: AstNode | undefined; subject: unknown };

/**
 * The matcher of an `expect(...)` chain: its name, its property node, the member `expect(...).not` when negated and
 * the value under test, the first argument of `expect(...)`.
 */
function matcherOf(node: AstNode): MatcherCall | undefined {
  if (node.type !== "CallExpression") {
    return undefined;
  }
  const callee = node["callee"];
  const property = isMember(callee) ? callee["property"] : undefined;
  const name = nameOf(property);
  if (!isMember(callee) || !isNode(property) || name === undefined) {
    return undefined;
  }
  let not: AstNode | undefined;
  let current: unknown = callee["object"];
  while (isMember(current) && [NEGATION, ...MATCHER_CHAIN].includes(nameOf(current["property"]) ?? "")) {
    not = nameOf(current["property"]) === NEGATION && not === undefined ? current : not;
    current = current["object"];
  }
  return isExpectCall(current) && isNode(current)
    ? { name, property, not, subject: argumentsOf(current)[0] }
    : undefined;
}

function jsonString(text: string): string {
  return JSON.stringify(text).replaceAll("\u2028", "\\u2028").replaceAll("\u2029", "\\u2029");
}

function plainTemplateText(argument: AstNode): string | undefined {
  const quasis = argument["quasis"];
  const first = Array.isArray(quasis) ? quasis[0] : undefined;
  const cooked = isRecord(first) && isRecord(first["value"]) ? first["value"]["cooked"] : undefined;
  const expressions = argument["expressions"];
  return Array.isArray(expressions) && expressions.length === 0 && typeof cooked === "string" ? cooked : undefined;
}

function mutationOf(argument: AstNode): string | undefined {
  const value = argument["value"];
  if (argument.type === "BooleanLiteral" && typeof value === "boolean") {
    return value ? "false" : "true";
  }
  if (argument.type === "NumericLiteral" && typeof value === "number") {
    return Number.isFinite(value) && value + 1 !== value ? String(value + 1) : undefined;
  }
  if (argument.type === "StringLiteral" && typeof value === "string") {
    return jsonString(`${value}${MUTATION_SUFFIX}`);
  }
  const text = argument.type === "TemplateLiteral" ? plainTemplateText(argument) : undefined;
  return text === undefined ? undefined : jsonString(`${text}${MUTATION_SUFFIX}`);
}

function parseSource(source: string): AstNode {
  try {
    return parseProgram(source);
  } catch (error) {
    throw problem(`the spec cannot be parsed: ${firstLine(error instanceof Error ? error.message : String(error))}`);
  }
}

function isTestCall(callee: unknown): boolean {
  return (
    nameOf(callee) === "test" ||
    (isMember(callee) && nameOf(callee["object"]) === "test" && nameOf(callee["property"]) === "only")
  );
}

function stepTitle(call: AstNode): string {
  const [title] = argumentsOf(call);
  if (isNode(title) && title.type === "StringLiteral" && typeof title["value"] === "string") {
    return title["value"];
  }
  return isNode(title) && title.type === "TemplateLiteral" ? (plainTemplateText(title) ?? "") : "";
}

/** Whether the edit lies inside a `test.step("arrange: …")`, the innermost `test.step` around it. */
function insideArrangeStep(program: AstNode, edit: Edit): boolean {
  const steps = collect(
    program,
    (node) =>
      node.type === "CallExpression" &&
      isMember(node["callee"]) &&
      nameOf(node["callee"]["object"]) === "test" &&
      nameOf(node["callee"]["property"]) === "step" &&
      node.start <= edit.start &&
      edit.end <= node.end,
  );
  const innermost = steps.sort((left, right) => left.end - left.start - (right.end - right.start))[0];
  return innermost !== undefined && stepTitle(innermost).trim().startsWith("arrange:");
}

function checkInsideTest(program: AstNode, testLine: number, line: number, edit: Edit): void {
  const calls = collect(
    program,
    (node) =>
      node.type === "CallExpression" &&
      isTestCall(node["callee"]) &&
      lineOf(node["callee"]) <= testLine &&
      testLine <= lineOf(node["callee"], "end"),
  );
  if (calls.length > 1) {
    throw problem(`more than one test starts on line ${testLine}; put each test on its own line`);
  }
  const inside = calls.some((call) =>
    argumentsOf(call).some(
      (argument) =>
        isNode(argument) &&
        TEST_FUNCTIONS.includes(argument.type) &&
        argument.start <= edit.start &&
        edit.end <= argument.end,
    ),
  );
  if (!inside) {
    throw problem(`line ${line} is not inside the test that starts on line ${testLine}`);
  }
}

/**
 * The lines on which the tests that enclose `line` of a spec start (the line of `test`, as Playwright lists it): one
 * for a plain test, none when the line is in no test, more when tests share lines.
 */
export function testLinesAround(source: string, line: number): number[] {
  const calls = collect(
    parseSource(source),
    (node) =>
      node.type === "CallExpression" &&
      isTestCall(node["callee"]) &&
      lineOf(node) <= line &&
      line <= lineOf(node, "end"),
  );
  return [...new Set(calls.map((call) => lineOf(call["callee"])))];
}

function assertionOn(program: AstNode, line: number): AstNode | undefined {
  const onLine = collect(program, isAssertionCall).filter(
    (call) => lineOf(call) === line || argumentsOf(call).some((argument) => lineOf(argument) === line),
  );
  if (onLine.length > 1) {
    throw problem(`line ${line}: more than one assertion on the line; put each assertion on its own line`);
  }
  return onLine[0];
}

function isLiteral(node: unknown): boolean {
  return isNode(node) && mutationOf(node) !== undefined;
}

/** A name or a chain of members (`a.b.c`, `a["k"]`), with no call: reading it has no side effect. */
function isReference(node: unknown): boolean {
  const inner = unwrapped(node);
  if (nameOf(inner) !== undefined) {
    return true;
  }
  if (!isNode(inner) || !MEMBERS.includes(inner.type) || !isReference(inner["object"])) {
    return false;
  }
  const key = inner["property"];
  return inner["computed"] !== true || isLiteral(key) || isReference(key);
}

function isContaining(node: unknown): node is AstNode {
  const callee = isNode(node) && CALLS.includes(node.type) ? node["callee"] : undefined;
  return (
    isMember(callee) && nameOf(callee["object"]) === "expect" && CONTAINING.includes(nameOf(callee["property"]) ?? "")
  );
}

/**
 * The first literal (depth first) of an object, array or `expect.arrayContaining`/`objectContaining` expected value,
 * and whether it lies inside an `arrayContaining`, whose elements match in any order. A type cast (`as const`) around
 * any part is looked through.
 */
function firstLiteral(value: unknown, unordered = false): { literal: AstNode; unordered: boolean } | undefined {
  const node = unwrapped(value);
  if (!isNode(node)) {
    return undefined;
  }
  if (mutationOf(node) !== undefined) {
    return { literal: node, unordered };
  }
  let inner: unknown[] = [];
  let innerUnordered = unordered;
  if (node.type === "ObjectExpression" && Array.isArray(node["properties"])) {
    inner = node["properties"].map((property) => (isNode(property) ? property["value"] : undefined));
  } else if (node.type === "ArrayExpression" && Array.isArray(node["elements"])) {
    inner = node["elements"];
  } else if (isContaining(node)) {
    inner = argumentsOf(node);
    innerUnordered = unordered || nameOf(isNode(node["callee"]) ? node["callee"]["property"] : undefined) === UNORDERED;
  }
  return inner.map((child) => firstLiteral(child, innerUnordered)).find((found) => found !== undefined);
}

/**
 * The mutation of a literal inside an `arrayContaining`: a text no element of the actual array can equal. A number or
 * boolean changed as usual could equal another element (`[1, 2]` to `[2, 2]`), and the assertion would still pass.
 */
function unorderedMutation(literal: AstNode): string | undefined {
  const value = literal["value"];
  return (literal.type === "NumericLiteral" || literal.type === "BooleanLiteral") && value !== undefined
    ? jsonString(`${String(value)}${MUTATION_SUFFIX}`)
    : mutationOf(literal);
}

function replacement(node: AstNode, text: string): Edit {
  return { start: node.start, end: node.end, text };
}

/**
 * The text a reference argument is replaced by: a value of another type than it, chosen by what the matcher takes. A
 * reference may hold an array (`toHaveText(LABELS)`, `toEqual(list)`), which the source alone does not show, so for
 * text and container matchers the replacement looks at the value when the test runs: an array gets one more element,
 * `__mutated__`, and stays an array, so the matcher still compares the lists and fails on the difference.
 */
function referenceMutation(name: string, source: string): string {
  if (NUMERIC_MATCHERS.includes(name)) {
    return `(${source}) + 1`;
  }
  if (!TEXT_MATCHERS.includes(name) && !CONTAINER_MATCHERS.includes(name)) {
    return `[${source}]`;
  }
  const other = TEXT_MATCHERS.includes(name) ? ["`${", "expected}", MUTATION_SUFFIX, "`"].join("") : "[expected]";
  return `((expected) => (Array.isArray(expected) ? [...expected, ${APPENDED_ELEMENT}] : ${other}))(${source})`;
}

/** An element of an array literal whose value is read without a side effect: a literal, a reference or `...reference`. */
function isPlainElement(element: unknown): boolean {
  const inner = unwrapped(element);
  if (isNode(inner) && inner.type === "SpreadElement") {
    return isReference(inner["argument"]);
  }
  return isLiteral(inner) || isReference(inner);
}

/**
 * The array literal an element can be appended to: the expected value itself (`[...LABELS]`, `[first, second]`) or the
 * array of an `expect.arrayContaining`, when every element is plain ({@link isPlainElement}).
 */
function appendableArray(node: unknown): AstNode | undefined {
  const inner = unwrapped(node);
  if (isContaining(inner) && nameOf(isNode(inner["callee"]) ? inner["callee"]["property"] : undefined) === UNORDERED) {
    const args = argumentsOf(inner);
    return args.length === 1 ? appendableArray(args[0]) : undefined;
  }
  if (!isNode(inner) || inner.type !== "ArrayExpression" || !Array.isArray(inner["elements"])) {
    return undefined;
  }
  return inner["elements"].every(isPlainElement) ? inner : undefined;
}

/** The edit that appends the element `"__mutated__"` to an array literal: the expected list gets one entry no actual has. */
function appendedElement(array: AstNode): Edit {
  const elements = Array.isArray(array["elements"]) ? array["elements"] : [];
  const last = elements.at(-1);
  if (isNode(last)) {
    return { start: last.end, end: last.end, text: `, ${APPENDED_ELEMENT}` };
  }
  return { start: array.end - 1, end: array.end - 1, text: APPENDED_ELEMENT };
}

/**
 * The edit of an object, array or `arrayContaining`/`objectContaining` expected value: its first literal changed, or,
 * when it holds none, an element appended to an array of plain elements.
 */
function containerEdit(argument: AstNode): Edit | undefined {
  const found = firstLiteral(argument);
  if (found !== undefined) {
    const changed = found.unordered ? unorderedMutation(found.literal) : mutationOf(found.literal);
    return changed === undefined ? undefined : replacement(found.literal, changed);
  }
  const array = appendableArray(argument);
  return array === undefined ? undefined : appendedElement(array);
}

function argumentEdit(matcher: MatcherCall, argument: AstNode, source: string): Edit | undefined {
  const text = mutationOf(argument);
  if (MATCHERS.includes(matcher.name) && text !== undefined) {
    return replacement(argument, text);
  }
  if (MATCHERS.includes(matcher.name) && isReference(argument)) {
    return replacement(argument, referenceMutation(matcher.name, source.slice(argument.start, argument.end)));
  }
  if (CONTAINER_MATCHERS.includes(matcher.name) && !isReference(argument)) {
    return containerEdit(argument);
  }
  const inner = unwrapped(argument);
  if (ARRAY_TEXT_MATCHERS.includes(matcher.name) && isNode(inner) && inner.type === "ArrayExpression") {
    return containerEdit(inner);
  }
  return undefined;
}

/** The text or name literal of one locator call: the first argument, or the `name` or `hasText` of its options. */
function locatorLiteral(call: AstNode): AstNode | undefined {
  const method = nameOf(isMember(call["callee"]) ? call["callee"]["property"] : undefined) ?? "";
  const args = argumentsOf(call);
  if (TEXT_LOCATORS.includes(method)) {
    const [text] = args;
    return isNode(text) && mutationOf(text) !== undefined && TEXT_TYPES.includes(text.type) ? text : undefined;
  }
  const keys = OPTION_LOCATORS[method];
  const options = args.find((argument) => isNode(argument) && argument.type === "ObjectExpression");
  const properties =
    keys !== undefined && isNode(options) && Array.isArray(options["properties"]) ? options["properties"] : [];
  const value = properties
    .filter((property) => isNode(property) && keys?.includes(nameOf(property["key"]) ?? ""))
    .map((property) => (isNode(property) ? property["value"] : undefined))
    .find((found) => isNode(found) && TEXT_TYPES.includes(found.type) && mutationOf(found) !== undefined);
  return isNode(value) ? value : undefined;
}

/**
 * The edit that breaks the locator a matcher checks: the text or name literal of its last locator call that has one
 * (`page.getByRole("alert").getByText("Saved")` changes `"Saved"`), so no element matches it. Undefined for a locator
 * from a variable or a page object, or one whose text is a regular expression.
 */
function locatorEdit(matcher: MatcherCall): Edit | undefined {
  if (!LOCATOR_MATCHERS.includes(matcher.name) || !isNode(matcher.subject)) {
    return undefined;
  }
  const literals = collect(matcher.subject, (node) => node.type === "CallExpression")
    .map((call) => ({ call, literal: locatorLiteral(call) }))
    .filter((found): found is { call: AstNode; literal: AstNode } => found.literal !== undefined)
    .sort((left, right) => propertyStart(right.call) - propertyStart(left.call));
  const [last] = literals;
  const text = last === undefined ? undefined : mutationOf(last.literal);
  return last === undefined || text === undefined ? undefined : replacement(last.literal, text);
}

function propertyStart(call: AstNode): number {
  const callee = call["callee"];
  const property = isMember(callee) ? callee["property"] : undefined;
  return isNode(property) ? property.start : call.start;
}

/**
 * The one edit that makes an assertion fail: removes the `.not` of a negated one; breaks the text or name of the
 * locator of a presence matcher (`toBeVisible`) that has one; renames a matcher without an argument to its opposite
 * (`toBeTruthy` to `toBeFalsy`, `toBeDisabled` to `toBeEnabled`); negates a locator state matcher with no opposite
 * (`toBeChecked`) or with an options argument (`toBeChecked({ checked: false })`); changes the literal, the reference
 * or the first literal of an object, array or `arrayContaining`/`objectContaining` that is the one expected value of a
 * matcher (also an array under `toHaveText` or `toContainText`), or appends an element to an array that holds no
 * literal but only names, member chains and their spreads.
 */
function editOf(call: AstNode, line: number, source: string): Edit | undefined {
  const matcher = matcherOf(call);
  if (matcher === undefined) {
    return undefined;
  }
  if (matcher.not !== undefined) {
    const object = matcher.not["object"];
    const property = matcher.not["property"];
    return isNode(object) && isNode(property) ? { start: object.end, end: property.end, text: "" } : undefined;
  }
  const args = argumentsOf(call);
  const located = PRESENCE_MATCHERS.includes(matcher.name) ? locatorEdit(matcher) : undefined;
  if (located !== undefined) {
    return located;
  }
  const opposite = OPPOSITES[matcher.name];
  if (args.length === 0 && opposite !== undefined) {
    return { start: matcher.property.start, end: matcher.property.end, text: opposite };
  }
  if (
    (args.length === 0 && NEGATABLE.includes(matcher.name)) ||
    (args.length === 1 && STATE_MATCHERS.includes(matcher.name))
  ) {
    return { start: matcher.property.start, end: matcher.property.start, text: `${NEGATION}.` };
  }
  if (args.length === 0) {
    return locatorEdit(matcher);
  }
  const [argument] = args;
  const edit =
    args.length === 1 && isNode(argument) && lineOf(argument) === line
      ? argumentEdit(matcher, argument, source)
      : undefined;
  return edit ?? (isNode(argument) && argument.type === "RegExpLiteral" ? locatorEdit(matcher) : undefined);
}

/**
 * Why an assertion on a locator could not be broken, or undefined when its locator was not the one candidate: a matcher
 * of {@link LOCATOR_MATCHERS} with no argument or one regular expression. Any other shape, such as
 * `toHaveAttribute("href", "/x")`, gets the general refusal.
 */
function locatorProblem(call: AstNode | undefined, line: number): string | undefined {
  const matcher = call === undefined ? undefined : matcherOf(call);
  if (call === undefined || matcher === undefined || !LOCATOR_MATCHERS.includes(matcher.name)) {
    return undefined;
  }
  const args = argumentsOf(call);
  const [argument] = args;
  const onLocator = args.length === 0 || (args.length === 1 && isNode(argument) && argument.type === "RegExpLiteral");
  if (!onLocator) {
    return undefined;
  }
  return `line ${line}: ${matcher.name} has no expected value it can change, and the locator in expect(...) holds no text or name literal to break (getByText, getByLabel, getByPlaceholder, getByAltText, getByTitle, getByRole's name, hasText): it comes from a variable or a page object, or its text is a regular expression. Nothing on the line can be broken: count the case as reasoned, or prove an assertion whose expected value is written on its line`;
}

/**
 * The line where the one expected value of the assertion on `line` starts, when it starts on a later line and could be
 * changed there (`expect(body).toEqual(` with its object on the next line); undefined otherwise.
 */
function laterArgumentLine(call: AstNode, line: number, source: string): number | undefined {
  const matcher = matcherOf(call);
  const args = argumentsOf(call);
  const [argument] = args;
  if (matcher === undefined || matcher.not !== undefined || args.length !== 1 || !isNode(argument)) {
    return undefined;
  }
  const start = lineOf(argument);
  return start > line && argumentEdit(matcher, argument, source) !== undefined ? start : undefined;
}

/**
 * Makes the mutation `proveFails` runs, and nothing else: it changes exactly one thing in the one assertion on `line`,
 * so the test must fail if the assertion works:
 *
 * - `expect(...).not.<matcher>(...)`: the `.not` is removed (this proves the line is evaluated, not that the value it
 *   excludes is the broken behaviour);
 * - a matcher that only says an element is there (`toBeVisible`, `toBeAttached`), and a matcher of a locator that fails
 *   when no element matches with no expected value to change (`toHaveText` with a regular expression, ...): the text
 *   or name literal of the locator in `expect(...)` gets `__mutated__` appended (`getByText("Saved")`,
 *   `getByRole("button", { name: "Save" })`, the last such call of a chain), so no element matches;
 * - a matcher without an argument (`toBeTruthy`, `toBeFalsy`, `toBeNull`, `toBeUndefined`, `toBeDefined`, and the
 *   locator states `toBeDisabled`, `toBeEnabled`, `toBeHidden`, and `toBeVisible` on a locator with no literal) becomes
 *   its opposite: the state is what the case expects, and a broken name would only prove the element exists;
 * - a locator state with no opposite (`toBeChecked`, `toBeEditable`, `toBeEmpty`, `toBeFocused`, `toBeInViewport`,
 *   and `toBeAttached` on a locator with no literal), or any locator state with its options argument
 *   (`toBeChecked({ checked: false })`), gets `.not`;
 * - a matcher with one expected value (`toBe`, `toEqual`, `toHaveText`, ...): a number becomes its value plus one, a
 *   string or plain template itself with `__mutated__` appended, a boolean its opposite, a name or member chain
 *   (`expected`, `data.cart.id`) a value of another type (plus one, the text with `__mutated__`, or in an array), except
 *   that under a text matcher, `toEqual` or `toStrictEqual` a reference that holds an array when the test runs
 *   (`toHaveText(LABELS)`, `toEqual(list)`) stays an array with the element `"__mutated__"` appended;
 * - `toEqual`, `toStrictEqual` and `toMatchObject` with an object, an array, or `expect.arrayContaining` or
 *   `objectContaining`, and `toHaveText` and `toContainText` with an array: the first literal inside it is changed as
 *   above, except inside an `arrayContaining`, where it becomes the text of its value with `__mutated__` appended, so it
 *   cannot equal another element; an array (or the array of an `arrayContaining`) that holds no literal but only names,
 *   member chains and their spreads (`[...LABELS]`, `[first, second]`) gets the element `"__mutated__"` appended.
 *
 * The line must hold that assertion and no other: every `expect` chain that starts on the line or has an argument there
 * counts, whatever its matcher, so an assertion that cannot be proved is never credited by its neighbour. A bound
 * (`toBeGreaterThan`, `toBeLessThan`, ...) is not changed unless negated, because one more rarely breaks it. An
 * assertion inside a `test.step("arrange: …")` is refused: it guards the test's data, not the behaviour. The source is
 * parsed, so a literal in a comment, a regular expression or a template with substitutions is never a candidate, and no
 * text of the caller enters the result. A name, a key, a file name or a second argument (`toHaveAttribute("href", ...)`,
 * `toHaveScreenshot("a.png")`, `toBeCloseTo(1, 2)`) is never changed. An expected value is changed only on the line
 * where it starts: given the `expect` line of an assertion whose value starts on a later line, the refusal names that
 * line. With `testLine` the change must also lie, by
 * position, inside the function of the one `test(...)` or `test.only(...)` that starts there.
 *
 * @returns the mutated source and the line that was changed, as mutated.
 * @throws Error when the source cannot be parsed, the line holds no assertion it can change, more than one assertion,
 * the assertion is in an `arrange:` step or outside the test, or more than one test starts on `testLine`.
 */
export function mutateAssertion(source: string, line: number, testLine?: number): { source: string; mutated: string } {
  const program = parseSource(source);
  const call = assertionOn(program, line);
  const edit = call === undefined ? undefined : editOf(call, line, source);
  const later = call === undefined || edit !== undefined ? undefined : laterArgumentLine(call, line, source);
  if (later !== undefined) {
    throw problem(
      `line ${line} starts an assertion whose expected value starts on line ${later}: give line ${later}, the line of the value the proof changes`,
    );
  }
  if (edit === undefined) {
    const locator = locatorProblem(call, line);
    if (locator !== undefined) {
      throw problem(locator);
    }
    throw problem(
      `line ${line} has no assertion it can change: it needs one expect(...) chain with .not, with a matcher of ${[...Object.keys(OPPOSITES), ...NEGATABLE].join(", ")} and no argument or only its options, or with one argument: a literal, a name or member chain under ${MATCHERS.join(", ")}; an object, array, arrayContaining or objectContaining that holds a literal, or an array or arrayContaining of only names, member chains and their spreads, under ${CONTAINER_MATCHERS.join(", ")}; an array that holds a literal or only names, member chains and their spreads under ${ARRAY_TEXT_MATCHERS.join(", ")}`,
    );
  }
  if (testLine !== undefined) {
    checkInsideTest(program, testLine, line, edit);
  }
  if (insideArrangeStep(program, edit)) {
    throw problem(
      `line ${line} is an assertion inside an "arrange:" step: it guards the test's data, not the behaviour the case checks, so a proof on it proves nothing; prove the assertion of an "assert:" or "act and assert:" step`,
    );
  }
  const mutated = `${source.slice(0, edit.start)}${edit.text}${source.slice(edit.end)}`;
  const editLine = source.slice(0, edit.start).split(LINE_BREAK).length;
  return { source: mutated, mutated: mutated.split(LINE_BREAK)[editLine - 1] ?? "" };
}

async function checkedSpec(spec: string, root: string): Promise<string> {
  const path = resolve(root, spec);
  if (isAbsolute(spec) || !isInside(root, path)) {
    throw problem(`${spec} is not a path inside the repository`);
  }
  const specPath = normalize(relative(root, path));
  if (specPath.split("/")[0]?.toLowerCase() === QA_DIR) {
    throw problem(`${spec} is under .qa/ and cannot be proved`);
  }
  if (ENV_FILE.test(basename(specPath).toLowerCase())) {
    throw problem(`${spec} is a .env file and cannot be proved`);
  }
  if (!existsSync(path) || !statSync(path).isFile()) {
    throw problem(`${spec} is not a file`);
  }
  const ignored = await runGit(["check-ignore", "-q", "--", specPath], root);
  if (ignored.code !== 0 && ignored.code !== 1) {
    throw problem(`git check-ignore failed: ${firstLine(ignored.stderr)}`);
  }
  if (ignored.code === 0) {
    throw problem(`${spec} is ignored by git and cannot be proved`);
  }
  return specPath;
}

/** The spec's path as Playwright reports it: relative to the suite directory, the directory of its config. */
function suitePathOf(specPath: string, suiteDir: string): string {
  if (suiteDir === ROOT_SUITE_DIR) {
    return specPath;
  }
  const path = posix.relative(suiteDir, specPath);
  if (path === "" || path.startsWith("..") || posix.isAbsolute(path)) {
    throw problem(`${specPath} is not inside the suite directory ${suiteDir}`);
  }
  return path;
}

function checkedLine(line: number): void {
  if (!Number.isInteger(line) || line < 1) {
    throw problem("the line must be a positive whole number");
  }
}

function copyInto(root: string, worktree: string, path: string): void {
  const source = join(root, path);
  const target = join(worktree, path);
  if (existsSync(source) && statSync(source).isFile()) {
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(source, target);
  } else {
    rmSync(target, { force: true });
  }
}

async function overlayWorkingTree(root: string, worktree: string, spec: string): Promise<void> {
  const changed = (await git(["diff", "--name-only", "--no-renames", "-z", "HEAD"], root)).split("\0");
  const untracked = (await git(["ls-files", "-z", "--others", "--exclude-standard"], root)).split("\0");
  for (const path of [...changed, ...untracked].filter((entry) => entry !== "")) {
    copyInto(root, worktree, path);
  }
  copyInto(root, worktree, spec);
}

function copyEnvFiles(root: string, worktree: string, suiteDir: string): void {
  const from = join(root, suiteDir);
  const to = join(worktree, suiteDir);
  for (const name of readdirSync(from)) {
    if (ENV_FILE.test(name) && name !== ENV_EXAMPLE && statSync(join(from, name)).isFile()) {
      copyFileSync(join(from, name), join(to, name));
    }
  }
}

/** The directories whose `node_modules` a worktree links: the root, and the suite's own npm project when it is one. */
function dependencyDirs(packageDir: string): string[] {
  return packageDir === ROOT_SUITE_DIR ? [ROOT_SUITE_DIR] : [ROOT_SUITE_DIR, packageDir];
}

function linkDependencies(root: string, worktree: string, packageDir: string): void {
  for (const dir of dependencyDirs(packageDir)) {
    const modules = join(root, dir, NODE_MODULES);
    if (existsSync(modules)) {
      symlinkSync(modules, join(worktree, dir, NODE_MODULES), "junction");
    }
  }
}

function isLinkAt(path: string): boolean {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
}

function unlinkDependencies(worktree: string, packageDir: string): boolean {
  const links = dependencyDirs(packageDir).map((dir) => join(worktree, dir, NODE_MODULES));
  for (const link of links.filter(isLinkAt)) {
    quietly(() => {
      unlinkSync(link);
    });
  }
  return !links.some(isLinkAt);
}

/**
 * Removes a throw-away worktree: the links to `node_modules` first (the targets stay), then the worktree itself.
 * Every step is separate and none throws, so a cleanup problem never hides the result or error of the run. When a
 * link cannot be removed nothing else is deleted.
 *
 * @param packageDir the suite's npm project directory (`suitePackageDir`), whose `node_modules` is linked too.
 * @param prefix the project directory inside the repository (`projectPrefix`), where the links are.
 */
export async function removeWorktree(
  root: string,
  worktree: string,
  packageDir = ROOT_SUITE_DIR,
  prefix = "",
): Promise<void> {
  if (!unlinkDependencies(join(worktree, prefix), packageDir)) {
    return;
  }
  const removed = await runGit(["worktree", "remove", "--force", worktree], root);
  if (removed.failed) {
    quietly(() => {
      rmSync(worktree, { recursive: true, force: true });
    });
  }
  await runGit(["worktree", "prune"], root);
}

function escapeRegExp(text: string): string {
  return text.replace(REGEX_SPECIALS, "\\$&");
}

function stripAnsi(text: string): string {
  return text.replace(ANSI, "");
}

function textOf(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function walkSpecs(suite: unknown, visit: (spec: Record<string, unknown>) => void): void {
  if (!isRecord(suite)) {
    return;
  }
  for (const spec of Array.isArray(suite["specs"]) ? suite["specs"] : []) {
    if (isRecord(spec)) {
      visit(spec);
    }
  }
  for (const child of Array.isArray(suite["suites"]) ? suite["suites"] : []) {
    walkSpecs(child, visit);
  }
}

function entriesOf(
  report: unknown,
  visit: (spec: Record<string, unknown>, entry: Record<string, unknown>) => void,
): void {
  if (!isRecord(report)) {
    return;
  }
  for (const suite of Array.isArray(report["suites"]) ? report["suites"] : []) {
    walkSpecs(suite, (spec) => {
      for (const entry of Array.isArray(spec["tests"]) ? spec["tests"] : []) {
        if (isRecord(entry)) {
          visit(spec, entry);
        }
      }
    });
  }
}

function errorMessages(report: unknown): string[] {
  const messages: string[] = [];
  if (isRecord(report) && Array.isArray(report["errors"])) {
    for (const error of report["errors"]) {
      messages.push(stripAnsi(isRecord(error) ? textOf(error["message"]) : ""));
    }
  }
  return messages.filter((message) => message.trim() !== "");
}

/**
 * The environment of a nested Playwright run: the caller's, without what a Playwright worker sets for its own
 * children (`PW_*`, worker indexes, a `NODE_OPTIONS` that names Playwright), plus the report file.
 */
export function childEnv(base: NodeJS.ProcessEnv, reportFile: string): NodeJS.ProcessEnv {
  const kept = Object.fromEntries(
    Object.entries(base).filter(
      ([key, value]) => !INHERITED_PLAYWRIGHT.test(key) && !(key === "NODE_OPTIONS" && /playwright/i.test(value ?? "")),
    ),
  );
  return { ...kept, PLAYWRIGHT_JSON_OUTPUT_FILE: reportFile };
}

/**
 * Runs Playwright Test in the worktree with `command`, the CLI and its first arguments (`<cli.js> test --config=…`).
 */
async function playwright(
  worktree: string,
  command: readonly string[],
  args: readonly string[],
  reportFile: string,
): Promise<{ report: unknown; stderr: string }> {
  rmSync(reportFile, { force: true });
  const result = await run(
    process.execPath,
    [...command, ...args, "--reporter=json"],
    worktree,
    childEnv(process.env, reportFile),
  );
  if (!existsSync(reportFile)) {
    throw problem(`Playwright wrote no report: ${firstLine(stripAnsi(result.stderr))}`);
  }
  try {
    return { report: JSON.parse(readFileSync(reportFile, "utf8")), stderr: result.stderr };
  } catch {
    throw problem("Playwright's report is not valid JSON");
  }
}

function listedTests(report: unknown, spec: string): TestRef[] {
  const refs: TestRef[] = [];
  entriesOf(report, (specEntry, entry) => {
    if (normalize(textOf(specEntry["file"])) === spec && typeof specEntry["line"] === "number") {
      refs.push({
        project: textOf(entry["projectName"]),
        title: textOf(specEntry["title"]),
        line: specEntry["line"],
        expectedStatus: textOf(entry["expectedStatus"]),
      });
    }
  });
  return refs;
}

function describeNone(
  spec: string,
  title: string | undefined,
  project: string | undefined,
  around: readonly TestRef[] | undefined,
): Error {
  const where = project === undefined ? "" : ` in project ${project}`;
  if (around === undefined) {
    return problem(`no test titled "${title}" in ${spec}${where}`);
  }
  if (around.length === 0) {
    return problem(`the line is in no test that Playwright lists in ${spec}${where}`);
  }
  const titles = [...new Set(around.map((ref) => `"${ref.title}"`))].join(", ");
  return problem(`"${title}" is not the title of the test around the line, ${titles}: leave the title words out`);
}

/**
 * The one test to prove, from the tests Playwright lists for the spec: those that start on `testLines` (the tests
 * around the assertion's line, when it is known), narrowed by `title` (the whole title, else a part of it) when given.
 *
 * @throws Error when no test or more than one test remains, or the test is in more than one project.
 */
export function resolveTest(
  report: unknown,
  spec: string,
  suiteSpec: string,
  title: string | undefined,
  project: string | undefined,
  testLines?: readonly number[],
): TestRef {
  const listed = listedTests(report, suiteSpec).filter((ref) => project === undefined || ref.project === project);
  const refs = testLines === undefined ? listed : listed.filter((ref) => testLines.includes(ref.line));
  const exact = title === undefined ? refs : refs.filter((ref) => ref.title === title);
  const matches = title === undefined || exact.length > 0 ? exact : refs.filter((ref) => ref.title.includes(title));
  const [first] = matches;
  if (first === undefined) {
    throw describeNone(spec, title, project, testLines === undefined ? undefined : refs);
  }
  const titles = [...new Set(matches.map((ref) => ref.title))];
  if (titles.length > 1) {
    const what =
      title === undefined ? "the line is inside more than one test" : `"${title}" matches more than one test`;
    const pick = title === undefined ? "; add title words that pick one" : "";
    throw problem(`${what}: ${titles.map((found) => `"${found}"`).join(", ")}${pick}`);
  }
  const projects = [...new Set(matches.map((ref) => ref.project))];
  if (projects.length > 1) {
    throw problem(`"${first.title}" is in projects ${projects.join(", ")}; pass the project`);
  }
  if (new Set(matches.map((ref) => ref.line)).size > 1) {
    throw problem(`"${first.title}" appears more than once in ${spec}`);
  }
  return first;
}

function refuseExpectedFailure(title: string, expectedStatus: string): void {
  if (expectedStatus !== "" && expectedStatus !== "passed") {
    const expected = expectedStatus === "failed" ? "fail" : expectedStatus;
    throw problem(`the test "${title}" is expected to ${expected}, so a failure after the change proves nothing`);
  }
}

/**
 * The titles of the `test.step`s a result failed in, outermost first: the first step with an error, then the first of
 * its own steps with one, down to where the error was thrown. Empty when the test failed outside every step.
 */
export function failedStepsOf(steps: unknown): string[] {
  const failed = (Array.isArray(steps) ? steps : []).find(
    (step) => isRecord(step) && step["error"] !== undefined && step["error"] !== null,
  );
  return isRecord(failed) ? [textOf(failed["title"]), ...failedStepsOf(failed["steps"])] : [];
}

function outcomeOf(report: unknown, target: TestRef): Outcome {
  const found: Outcome[] = [];
  entriesOf(report, (specEntry, entry) => {
    if (specEntry["title"] !== target.title || entry["projectName"] !== target.project) {
      return;
    }
    const messages: string[] = [];
    const failedSteps: string[] = [];
    for (const result of Array.isArray(entry["results"]) ? entry["results"] : []) {
      for (const error of isRecord(result) && Array.isArray(result["errors"]) ? result["errors"] : []) {
        messages.push(stripAnsi(isRecord(error) ? textOf(error["message"]) : ""));
      }
      failedSteps.push(...failedStepsOf(isRecord(result) ? result["steps"] : undefined));
    }
    found.push({
      status: textOf(entry["status"]),
      expectedStatus: textOf(entry["expectedStatus"]),
      messages: messages.filter((message) => message.trim() !== ""),
      failedSteps,
    });
  });
  const [only] = found;
  if (only === undefined || found.length > 1) {
    const why = found.length > 1 ? "ran more than once" : "did not run";
    throw problem(`the test "${target.title}" ${why}: ${firstLine(errorMessages(report).join(" "))}`);
  }
  return only;
}

async function runOnce(
  worktree: string,
  command: readonly string[],
  spec: string,
  target: TestRef,
  reportFile: string,
): Promise<{ failed: boolean; output: string; failedSteps: string[] }> {
  const args = [
    "--no-deps",
    "--retries=0",
    `--project=${target.project}`,
    `--grep=${escapeRegExp(target.title)}$`,
    `${spec}:${target.line}`,
  ];
  const { report } = await playwright(worktree, command, args, reportFile);
  const outcome = outcomeOf(report, target);
  refuseExpectedFailure(target.title, outcome.expectedStatus);
  if (outcome.status === "expected") {
    return { failed: false, output: "the test passed", failedSteps: [] };
  }
  if (outcome.status === "unexpected") {
    const output = outcome.messages.join("\n---\n").slice(0, MAX_OUTPUT);
    return { failed: true, output, failedSteps: outcome.failedSteps };
  }
  const detail = firstLine(errorMessages(report).join(" "));
  throw problem(`the test "${target.title}" is ${outcome.status}, not a clean pass or failure: ${detail}`);
}

/**
 * Proves that one test fails when a value it checks is changed. The script makes the change itself
 * ({@link mutateAssertion}): nothing the caller writes reaches the copy. It works on a throw-away git worktree in the
 * system temporary directory, outside the repository (the working tree is never touched): the worktree gets the
 * repository's `HEAD`, the working tree's uncommitted changes and the spec as it is on disk, links to `node_modules`
 * (the root's, and the suite's own when it is its own npm project) and the `.env*` files of the suite directory
 * (`suiteDir` of the project facts). Playwright, from the suite's own `node_modules` when it has one, runs with the
 * suite's config (`playwrightConfigArgs`). The project directory is the nearest directory at or above the current one
 * that holds `.qa/project.json` (`findProjectDir`), which may be a subdirectory of the git repository; the spec path,
 * the facts and the links are relative to it, in the repository and in the worktree alike. The test is run once as it
 * is, with no retries, and must pass; then the literal on `line` is changed and the same test run again.
 *
 * `failed` is true only when the test passed before the change and failed after it. A flaky or skipped result, and a
 * test that is expected to fail, are errors, not proofs. The worktree is removed on every path, and the removal never
 * hides the result or the error.
 *
 * With `file`, the assertion is in that file of the suite, a helper the test calls (a service class, a page object):
 * the script changes it there and runs the same test. A test that never reaches it still passes (`failed: false`), so
 * the proof shows that this test depends on that assertion. Whether in the spec or a helper, a change that fails the
 * test inside a `test.step("arrange: …")` is refused: it failed a guard on the data, not the behaviour. A helper's
 * change must fail the test inside an `assert:` or `act and assert:` step; one that fails it in a hook, a fixture or
 * outside every such step is refused too. A function of the spec itself that a test calls is such a helper as well: an
 * assertion of the spec on a line outside every test is proved like one in another file, with `file` naming the spec
 * or left out, and the test named by `testLine` or `title`.
 *
 * @param spec repository-relative path of the spec file, inside the suite directory.
 * The test is the one around the assertion's line in the spec (around `testLine` for a helper's assertion), so no
 * title is needed and no shell quoting can cut one short; `title` only picks among tests that share those lines, and
 * names the test of a helper's assertion when `testLine` is not given.
 *
 * @param spec repository-relative path of the spec file, inside the suite directory.
 * @param title the test's own title, or a part of it that matches exactly one test; optional, see above.
 * @param line the line of the assertion (`expect(...).toXxx(...)`) whose literal is changed: inside that test, or in
 * `file` when given.
 * @param project the Playwright project to run; resolved from the spec when omitted and the test is in one project.
 * @param file repository-relative path of the file that holds the assertion, inside the suite directory; the spec when
 * omitted.
 * @param testLine with `file`, any line of the test in the spec, which then needs no title; for an assertion of the
 * spec that is in no test (a helper of the spec), `file` names the spec itself.
 * @returns `file` is the repository-relative path that was changed.
 * @throws Error when an input is wrong, the line holds no changeable literal, the test fails before the change, is
 * flaky, expected to fail, does not run, or fails after the change in an `arrange:` step or, for a helper, outside an
 * `assert:` or `act and assert:` step.
 */
export async function proveFails(
  spec: string,
  title: string | undefined,
  line: number,
  project?: string,
  file?: string,
  testLine?: number,
): Promise<ProveFailsResult> {
  checkedLine(line);
  const top = resolve((await git(["rev-parse", "--show-toplevel"], process.cwd())).trim());
  const root = findProjectDir();
  if (standMode(runVariables(root)) === "shared") {
    throw problem("the stand is shared (STAND_MODE=shared): prove-fails runs the test; prove it on a throwaway stack");
  }
  const prefix = projectPrefix(top, root);
  const { suiteDir } = readProjectFactsIn(root);
  const packageDir = suitePackageDir(root, suiteDir);
  const specPath = await checkedSpec(spec, root);
  const suiteSpec = suitePathOf(specPath, suiteDir);
  const assertionPath = file === undefined ? specPath : await checkedSpec(file, root);
  suitePathOf(assertionPath, suiteDir);
  const inSpec = assertionPath === specPath;
  const source = readFileSync(join(root, assertionPath), "utf8");
  mutateAssertion(source, line);
  const inTest = inSpec && testLinesAround(source, line).length > 0;
  const lineInTest = inTest ? line : testLine;
  if (lineInTest === undefined && title === undefined) {
    throw problem(
      inSpec
        ? `line ${line} is in no test of ${specPath}: for a helper of the spec, name the test that calls it with its title words or --in=${specPath} --test-line=<a line of the test>`
        : `the assertion is in ${assertionPath}, not in the spec: name the test with its title words or --test-line=<a line of the test in ${specPath}>`,
    );
  }
  if (testLine !== undefined) {
    checkedLine(testLine);
  }
  const specSource = inSpec ? source : readFileSync(join(root, specPath), "utf8");
  const testLines = lineInTest === undefined ? undefined : testLinesAround(specSource, lineInTest);
  const worktree = mkdtempSync(join(tmpdir(), TEMP_PREFIX));
  const work = join(worktree, prefix);
  const command = [join(work, packageDir, ...PLAYWRIGHT_CLI), "test", ...playwrightConfigArgs(suiteDir)];
  try {
    await git(["worktree", "add", "--detach", worktree, "HEAD"], top);
    await overlayWorkingTree(top, worktree, posix.join(prefix, specPath));
    copyEnvFiles(root, work, suiteDir);
    linkDependencies(root, work, packageDir);
    const reportFile = join(worktree, ".prove-fails-report.json");
    const listed = await playwright(
      work,
      command,
      ["--list", "--no-deps", ...(project === undefined ? [] : [`--project=${project}`]), specPath],
      reportFile,
    );
    const target = resolveTest(listed.report, specPath, suiteSpec, title, project, testLines);
    refuseExpectedFailure(target.title, target.expectedStatus);
    const change = inTest ? mutateAssertion(source, line, target.line) : mutateAssertion(source, line);
    const before = await runOnce(work, command, specPath, target, reportFile);
    if (before.failed) {
      throw problem(`the test "${target.title}" fails before the change: ${firstLine(before.output)}`);
    }
    writeFileSync(join(work, assertionPath), change.source);
    const { failedSteps, ...after } = await runOnce(work, command, specPath, target, reportFile);
    const arrange = failedSteps.find((step) => step.trim().startsWith(ARRANGE_STEP));
    if (after.failed && arrange !== undefined) {
      throw problem(
        `the change failed the test in the step "${arrange}": a guard on the test's data, not the behaviour the case checks, so it proves nothing; prove an assertion that an "assert:" or "act and assert:" step reaches`,
      );
    }
    const asserted = failedSteps.some((step) => ASSERT_STEPS.some((prefix) => step.trim().startsWith(prefix)));
    if (after.failed && !inTest && !asserted) {
      throw problem(
        `the change in ${inSpec ? `a helper of ${assertionPath}` : assertionPath} failed the test outside every "assert:" or "act and assert:" step (in a hook, a fixture or no step), so it proves nothing about the case; prove an assertion that such a step reaches`,
      );
    }
    return { ...after, mutated: change.mutated, file: assertionPath };
  } finally {
    await removeWorktree(top, worktree, packageDir, prefix);
  }
}

/**
 * The project directory's path inside the git repository, in `/` form: empty when the agents work at the repository's
 * top level, else the subdirectory that holds `.qa/project.json`.
 *
 * @throws Error when the project directory is not inside the repository.
 */
function projectPrefix(top: string, projectDir: string): string {
  const prefix = normalize(relative(top, projectDir));
  if (prefix.startsWith("..") || isAbsolute(prefix)) {
    throw problem(`the project directory ${projectDir} is not inside the git repository ${top}`);
  }
  return prefix;
}

function isFlag(arg: string): boolean {
  return PROJECT_FLAG.test(arg) || IN_FLAG.test(arg) || TEST_LINE_FLAG.test(arg);
}

function usage(): Error {
  return problem(
    "usage is node .claude/checks/prove-fails.mts <spec> <line> [<title words>] [--project=<name>] [--in=<file with the assertion> [--test-line=<a line of the test in the spec>]]",
  );
}

/**
 * The command line: `<spec> <line> [<title words>] [--project=<name>] [--in=<file>] [--test-line=<line>]`. The title
 * words are optional, and `--test-line` comes only with `--in`.
 */
export function parseArguments(args: readonly string[]): {
  spec: string;
  line: number;
  title?: string;
  project?: string;
  file?: string;
  testLine?: number;
} {
  const project = args.map((arg) => PROJECT_FLAG.exec(arg)?.[1]).find((name) => name !== undefined);
  const files = args.flatMap((arg) => IN_FLAG.exec(arg)?.[1] ?? []);
  const testLines = args.flatMap((arg) => TEST_LINE_FLAG.exec(arg)?.[1] ?? []);
  const [spec, lineText, ...words] = args.filter((arg) => !isFlag(arg));
  const [file] = files;
  const [testLine] = testLines;
  if (spec === undefined || lineText === undefined || !/^\d+$/.test(lineText)) {
    throw usage();
  }
  if (files.length > 1 || testLines.length > 1 || (testLine !== undefined && file === undefined)) {
    throw usage();
  }
  return {
    spec,
    line: Number(lineText),
    ...(words.length === 0 ? {} : { title: words.join(" ") }),
    ...(project === undefined ? {} : { project }),
    ...(file === undefined ? {} : { file }),
    ...(testLine === undefined ? {} : { testLine: Number(testLine) }),
  };
}

async function main(args: readonly string[]): Promise<void> {
  const { spec, line, title, project, file, testLine } = parseArguments(args);
  const result = await proveFails(spec, title, line, project, file, testLine);
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}

function reportFailure(error: unknown): void {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}

if (basename(process.argv[1] ?? "") === CLI_FILE_NAME) {
  main(process.argv.slice(2)).catch(reportFailure);
}
