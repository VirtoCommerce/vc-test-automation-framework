import type { BabelParser } from "./facts-consistency.mts";

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { parseEnv } from "node:util";

import { crossCheck, placeholderProblems, readSuiteWorld } from "./facts-consistency.mts";

export type Route = "command" | "cli" | "api" | "mcp" | "paste";

export const ROLE_PURPOSES = ["admin", "customer", "otherCustomer"] as const;

export type RolePurpose = (typeof ROLE_PURPOSES)[number];

export const TEST_OPTION_KINDS = ["identity", "requirement", "setting"] as const;

/**
 * What a `test.use` option is for: `identity` sets who acts, `requirement` declares what the stand must offer (the
 * test is skipped, with the reason, where it does not), `setting` anything else a test sets.
 */
export type TestOptionKind = (typeof TEST_OPTION_KINDS)[number];

/** A `test.use` option the suite declares: what it is for, what it requires and how a test sets it. */
export type TestOption = { kind: TestOptionKind; requires: string; set: string };

/** Where the suite's files go: spec path patterns (one spec per owning behaviour) and the layer directories. */
export type Layout = { specs: string[]; layers: Record<string, string> };

/** The options a suite has when its facts declare none: the framework's `modules`. */
export const DEFAULT_TEST_OPTIONS: Readonly<Record<string, TestOption>> = {
  modules: {
    kind: "requirement",
    requires:
      "the platform modules, and their versions, the test needs; the test is skipped, naming the module, where one is missing or outside its versions",
    set: "test.use({ modules: { <key>: <the suite's requirement of that module> } })",
  },
};

export type ProjectFacts = {
  suiteDir: string;
  layout?: Layout;
  testOptions: Record<string, TestOption>;
  tracker?: { kind: string; keyPattern: string; acceptanceCriteriaField?: string; routes: Route[] };
  /**
   * The code host of the project's pull requests and the routes to read them, in order. The kinds the kit reads over
   * `cli` are `github` (`gh`) and `azure-repos` (`az repos`); any other kind is read over its other routes.
   */
  codeHost?: { kind: string; routes: Route[] };
  docSources: { name: string; route: Route; where: string }[];
  commands: { typecheck: string; lint?: string; seed?: string; test: Record<string, string> };
  critical: string[];
  knowledgeDir: string;
  roles: Record<string, string>;
  roleFor: { admin?: string; customer?: string; otherCustomer?: string };
  rolePermissions?: Record<string, string[]>;
  passwordFor?: Record<string, string>;
  coverageWeights: { risk: number; callFrequency: number; runFrequency: number; stability: number; cost: number };
  flakyRunSeries: number;
  quality: {
    maxSteps: number;
    maxLines: number;
    maxExpects: number;
    maxNesting: number;
    maxConditionals: number;
    stableSeries: number;
    durationBudgetMs: Record<string, number>;
    slowdownRatio: number;
    slowdownMinMs: number;
  };
  autonomy: Record<string, "apply" | "propose">;
  healerPaths: string[];
  /** The project's own Node scripts that only read, which every guarded agent may run as `node <path> <arguments>`. */
  readOnlyScripts?: string[];
  /**
   * The files and directories the planner may write besides its contract, such as a ledger a project skill keeps; a
   * file may be a pattern with one `*` in its name (`docs/*-preconditions.md`).
   */
  plannerPaths?: string[];
  /** The judge roles the project adds to the kit's, each with the file that lists its criteria. */
  judgeRoles?: Record<string, string>;
};

export const DEFAULT_CLIENT_ROUTES: readonly Route[] = ["paste"];

const MIN_FLAKY_RUN_SERIES = 2;
const MIN_STABLE_SERIES = 2;
const MIN_SLOWDOWN_RATIO = 1;
export const PROJECT_FACTS_PATH = ".qa/project.json";
export const ROOT_SUITE_DIR = ".";
export const ENV_FILE = ".env";
export const PACKAGE_FILE = "package.json";
export const NODE_MODULES = "node_modules";
export const PLAYWRIGHT_CLI = [NODE_MODULES, "@playwright", "test", "cli.js"];
const DEFAULT_AUTONOMY_KEY = "*";
const CLI_FILE_NAME = "project-facts.mts";
const HEALER_PATH = /^[A-Za-z0-9_-]+(\/[A-Za-z0-9_.-]+)*\/?$/;
const TRAILING_SLASHES = /\/+$/;
const FORBIDDEN_HEALER_SEGMENTS = ["qa", "node_modules", ".claude"];
const PROJECT_KEY_WORD = /(?<!\\)[A-Z][A-Z0-9_]+/g;
const PROJECT_KEY_SUFFIXES = ["", "1", "12"];
const SAMPLE_NUMBERS = ["1", "12", "123", "1234", "12345", "123456", "1234567"];
const WORK_ITEM_PREFIXES = ["", "AB#", "#"];
const LOST_ESCAPE = /(?<![\\A-Za-z0-9])[dws][+*{]/;
const SPEC_SEGMENT = /^[A-Za-z0-9_<>.-]+$/;
const SPEC_FILE = /\.[cm]?[jt]sx?$/;
const PLACEHOLDER = /<[a-z][A-Za-z0-9-]*>/g;
const LAYER_KEY = /^[a-z][A-Za-z0-9]*$/;
const OPTION_NAME = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const TEST_USE = "test.use(";

export const SHORT_NAME_SEGMENT = /~\d/;

/** The judge roles of the kit, each with a criteria file of `vc-judge-criteria`. */
export const KIT_JUDGE_ROLES = ["planner", "expert", "explorer", "healer", "coverage"] as const;

const PROJECT_FILE = /^[A-Za-z0-9_.-]+(\/[A-Za-z0-9_.-]+)*$/;
const SCRIPT_FILE = /\.(mjs|cjs|js|mts|cts|ts)$/;
const CRITERIA_FILE = /\.md$/;
/** The name of a spec or test file, which the planner never writes. */
export const TEST_FILE = /\.(spec|test)\.[cm]?[jt]sx?$/;
const ENV_SEGMENT = /^\.env(\.|$)/;
/** The file name of a `plannerPaths` pattern: name characters with one `*` among them. */
const PLANNER_PATTERN_NAME = /^[A-Za-z0-9_.-]*\*[A-Za-z0-9_.-]*$/;
const JUDGE_ROLE = /^[a-z][a-z0-9-]*$/;
const PROJECT_SKILLS = [".claude", "skills"];

function fail(path: string, problem: string): never {
  throw new Error(`project.json: ${path} ${problem}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function present(source: Record<string, unknown>, key: string, path: string): unknown {
  const value = source[key];
  if (value === undefined) {
    fail(path, "is missing");
  }
  return value;
}

function asRecord(value: unknown, path: string): Record<string, unknown> {
  if (!isRecord(value)) {
    fail(path, "is not an object");
  }
  return value;
}

function asString(value: unknown, path: string): string {
  if (typeof value !== "string" || value === "") {
    fail(path, "is not a non-empty string");
  }
  return value;
}

function asList(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) {
    fail(path, "is not a list");
  }
  return value;
}

function asStringList(value: unknown, path: string): string[] {
  return asList(value, path).map((item, index) => asString(item, `${path}[${index}]`));
}

function asStringMap(value: unknown, path: string): Record<string, string> {
  return Object.fromEntries(
    Object.entries(asRecord(value, path)).map(([key, item]) => [key, asString(item, `${path}["${key}"]`)]),
  );
}

function asRoute(value: unknown, path: string): Route {
  switch (value) {
    case "command":
    case "cli":
    case "api":
    case "mcp":
    case "paste":
      return value;
    default:
      return fail(path, "is not a route");
  }
}

function asWeight(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    fail(path, "must be a number of at least 0");
  }
  return value;
}

/**
 * Keys of the tracker kind's shape, one of which a plausible `keyPattern` matches, and how to name them in a message.
 * jira: `<project>-<number>`, the project `PROJ` or an upper-case word of the pattern (also with `1` or `12` after
 * it), the number 1 to 7 digits. azure-boards: an id of 1 to 7 digits, bare or after `AB#` or `#`. Any other kind:
 * `undefined`, not checked.
 */
function sampleKeys(kind: string, keyPattern: string): { keys: string[]; shown: string } | undefined {
  switch (kind) {
    case "jira": {
      const projects = [...new Set(["PROJ", ...(keyPattern.match(PROJECT_KEY_WORD) ?? [])])];
      const keys = projects.flatMap((project) =>
        PROJECT_KEY_SUFFIXES.flatMap((suffix) => SAMPLE_NUMBERS.map((number) => `${project}${suffix}-${number}`)),
      );
      return { keys, shown: `${projects.join(", ")}, then -1 to -1234567` };
    }
    case "azure-boards":
      return {
        keys: WORK_ITEM_PREFIXES.flatMap((prefix) => SAMPLE_NUMBERS.map((number) => `${prefix}${number}`)),
        shown: "1 to 1234567, AB#12345, #12345",
      };
    default:
      return undefined;
  }
}

function parseTracker(value: unknown): NonNullable<ProjectFacts["tracker"]> {
  const tracker = asRecord(value, "tracker");
  const keyPattern = asString(present(tracker, "keyPattern", "tracker.keyPattern"), "tracker.keyPattern");
  let pattern: RegExp;
  try {
    pattern = new RegExp(keyPattern);
  } catch {
    return fail("tracker.keyPattern", "is not a valid regular expression");
  }
  const kind = asString(present(tracker, "kind", "tracker.kind"), "tracker.kind");
  const lostEscape = LOST_ESCAPE.exec(keyPattern)?.[0];
  if (lostEscape !== undefined) {
    fail(
      "tracker.keyPattern",
      `has "${lostEscape}" with no backslash before it: a lost escape, write "\\${lostEscape}"`,
    );
  }
  const samples = sampleKeys(kind, keyPattern);
  if (samples !== undefined && !samples.keys.some((key) => pattern.test(key))) {
    fail("tracker.keyPattern", `matches no sample ${kind} key (${samples.shown})`);
  }
  const routes =
    tracker["routes"] === undefined
      ? [...DEFAULT_CLIENT_ROUTES]
      : asList(tracker["routes"], "tracker.routes").map((item, index) => asRoute(item, `tracker.routes[${index}]`));
  if (routes.length === 0) {
    fail("tracker.routes", "is empty");
  }
  const field = tracker["acceptanceCriteriaField"];
  return field === undefined
    ? { kind, keyPattern, routes }
    : { kind, keyPattern, acceptanceCriteriaField: asString(field, "tracker.acceptanceCriteriaField"), routes };
}

function parseCodeHost(value: unknown): NonNullable<ProjectFacts["codeHost"]> {
  const host = asRecord(value, "codeHost");
  const kind = asString(present(host, "kind", "codeHost.kind"), "codeHost.kind");
  const routes =
    host["routes"] === undefined
      ? [...DEFAULT_CLIENT_ROUTES]
      : asList(host["routes"], "codeHost.routes").map((item, index) => asRoute(item, `codeHost.routes[${index}]`));
  if (routes.length === 0) {
    fail("codeHost.routes", "is empty");
  }
  return { kind, routes };
}

function parseDocSources(value: unknown): ProjectFacts["docSources"] {
  return asList(value, "docSources").map((item, index) => {
    const path = `docSources[${index}]`;
    const source = asRecord(item, path);
    return {
      name: asString(present(source, "name", `${path}.name`), `${path}.name`),
      route: asRoute(present(source, "route", `${path}.route`), `${path}.route`),
      where: asString(present(source, "where", `${path}.where`), `${path}.where`),
    };
  });
}

function parseCommands(value: unknown): ProjectFacts["commands"] {
  const commands = asRecord(value, "commands");
  const lint = commands["lint"];
  const seed = commands["seed"];
  return {
    typecheck: asString(present(commands, "typecheck", "commands.typecheck"), "commands.typecheck"),
    ...(lint === undefined ? {} : { lint: asString(lint, "commands.lint") }),
    ...(seed === undefined ? {} : { seed: asString(seed, "commands.seed") }),
    test: asStringMap(present(commands, "test", "commands.test"), "commands.test"),
  };
}

function asRoleName(value: unknown, path: string, roles: Record<string, string>): string {
  const name = asString(value, path);
  if (!Object.hasOwn(roles, name)) {
    fail(path, "is not a key of roles");
  }
  return name;
}

function isRolePurpose(key: string): key is RolePurpose {
  return ROLE_PURPOSES.some((purpose) => purpose === key);
}

/**
 * The role purposes, each a key of `roles` and each optional: a stand may have no customer. `otherCustomer`, a customer
 * of another organization than the customer, needs `customer` and must be another role and another account.
 */
function parseRoleFor(value: unknown, roles: Record<string, string>): ProjectFacts["roleFor"] {
  const roleFor = asRecord(value, "roleFor");
  const stray = Object.keys(roleFor).find((key) => !isRolePurpose(key));
  if (stray !== undefined) {
    fail(`roleFor["${stray}"]`, `is not a purpose (${ROLE_PURPOSES.join(", ")})`);
  }
  const role = (purpose: RolePurpose): string =>
    asRoleName(present(roleFor, purpose, `roleFor.${purpose}`), `roleFor.${purpose}`, roles);
  const admin = roleFor["admin"] === undefined ? {} : { admin: role("admin") };
  if (roleFor["customer"] === undefined) {
    if (roleFor["otherCustomer"] !== undefined) {
      fail("roleFor.otherCustomer", "needs roleFor.customer");
    }
    return admin;
  }
  const customer = role("customer");
  const parsed = { ...admin, customer };
  if (roleFor["otherCustomer"] === undefined) {
    return parsed;
  }
  const otherCustomer = role("otherCustomer");
  if (customer === otherCustomer) {
    fail("roleFor.otherCustomer", `is the same role as roleFor.customer ("${customer}")`);
  }
  if (sameAccount(roles[customer], roles[otherCustomer])) {
    fail("roleFor.otherCustomer", `is the same account as roleFor.customer (roles["${customer}"])`);
  }
  return { ...parsed, otherCustomer };
}

/** Accounts are compared without regard to case, as a sign-in name is. */
function sameAccount(first: string | undefined, second: string | undefined): boolean {
  return first !== undefined && second !== undefined && first.toLowerCase() === second.toLowerCase();
}

function parsePermissionList(value: unknown, path: string): string[] {
  const permissions = asStringList(value, path);
  const repeated = permissions.find((permission, index) => permissions.indexOf(permission) !== index);
  if (repeated !== undefined) {
    fail(path, `lists "${repeated}" twice`);
  }
  return permissions;
}

function sameSet(first: readonly string[], second: readonly string[]): boolean {
  return first.length === second.length && first.every((item) => second.includes(item));
}

function parseRolePermissions(value: unknown, roles: Record<string, string>): Record<string, string[]> {
  const parsed = Object.fromEntries(
    Object.entries(asRecord(value, "rolePermissions")).map(([role, permissions]) => {
      const path = `rolePermissions["${role}"]`;
      if (!Object.hasOwn(roles, role)) {
        return fail(path, "is not a key of roles");
      }
      return [role, parsePermissionList(permissions, path)];
    }),
  );
  const listed = Object.keys(parsed);
  for (const [index, role] of listed.entries()) {
    const other = listed
      .slice(index + 1)
      .find((name) => sameAccount(roles[role], roles[name]) && !sameSet(parsed[role] ?? [], parsed[name] ?? []));
    if (other !== undefined) {
      fail(`rolePermissions["${other}"]`, `differs from rolePermissions["${role}"], though both roles are one account`);
    }
  }
  return parsed;
}

const SECRET_NAME = /^[A-Z][A-Z0-9_]*$/;

function parsePasswordFor(value: unknown, roles: Record<string, string>): Record<string, string> {
  const parsed: Record<string, string> = Object.fromEntries(
    Object.entries(asRecord(value, "passwordFor")).map(([role, name]) => {
      const path = `passwordFor["${role}"]`;
      if (!Object.hasOwn(roles, role)) {
        return fail(path, "is not a key of roles");
      }
      const secret = asString(name, path);
      if (!SECRET_NAME.test(secret)) {
        fail(path, "must be a variable name in upper case letters, digits and _, such as PASSWORD_NAME");
      }
      return [role, secret];
    }),
  );
  const listed = Object.keys(parsed);
  for (const [index, role] of listed.entries()) {
    const other = listed
      .slice(index + 1)
      .find((name) => sameAccount(roles[role], roles[name]) && parsed[role] !== parsed[name]);
    if (other !== undefined) {
      fail(`passwordFor["${other}"]`, `differs from passwordFor["${role}"], though both roles are one account`);
    }
  }
  return parsed;
}

function parseCoverageWeights(value: unknown): ProjectFacts["coverageWeights"] {
  const weights = asRecord(value, "coverageWeights");
  const weight = (key: string): number =>
    asWeight(present(weights, key, `coverageWeights.${key}`), `coverageWeights.${key}`);
  return {
    risk: weight("risk"),
    callFrequency: weight("callFrequency"),
    runFrequency: weight("runFrequency"),
    stability: weight("stability"),
    cost: weight("cost"),
  };
}

function parseFlakyRunSeries(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < MIN_FLAKY_RUN_SERIES) {
    fail("flakyRunSeries", `must be an integer of at least ${MIN_FLAKY_RUN_SERIES}`);
  }
  return value;
}

function asCount(value: unknown, path: string, minimum: number): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < minimum) {
    fail(path, `must be an integer of at least ${minimum}`);
  }
  return value;
}

function parseDurationBudgets(value: unknown): Record<string, number> {
  return Object.fromEntries(
    Object.entries(asRecord(value, "quality.durationBudgetMs")).map(([project, budget]) => {
      if (typeof budget !== "number" || !Number.isFinite(budget) || budget <= 0) {
        return fail(`quality.durationBudgetMs["${project}"]`, "must be a number above 0");
      }
      return [project, budget];
    }),
  );
}

function parseQuality(value: unknown): ProjectFacts["quality"] {
  const quality = asRecord(value, "quality");
  const count = (key: string, minimum: number): number =>
    asCount(present(quality, key, `quality.${key}`), `quality.${key}`, minimum);
  const ratio = present(quality, "slowdownRatio", "quality.slowdownRatio");
  if (typeof ratio !== "number" || !Number.isFinite(ratio) || ratio < MIN_SLOWDOWN_RATIO) {
    fail("quality.slowdownRatio", `must be a number of at least ${MIN_SLOWDOWN_RATIO}`);
  }
  return {
    maxSteps: count("maxSteps", 0),
    maxLines: count("maxLines", 1),
    maxExpects: count("maxExpects", 0),
    maxNesting: count("maxNesting", 0),
    maxConditionals: count("maxConditionals", 0),
    stableSeries: count("stableSeries", MIN_STABLE_SERIES),
    durationBudgetMs: parseDurationBudgets(present(quality, "durationBudgetMs", "quality.durationBudgetMs")),
    slowdownRatio: ratio,
    slowdownMinMs: count("slowdownMinMs", 0),
  };
}

function parseAutonomy(value: unknown): ProjectFacts["autonomy"] {
  const autonomy = asRecord(value, "autonomy");
  present(autonomy, DEFAULT_AUTONOMY_KEY, `autonomy["${DEFAULT_AUTONOMY_KEY}"]`);
  return Object.fromEntries(
    Object.entries(autonomy).map(([key, mode]) => {
      if (mode !== "apply" && mode !== "propose") {
        return fail(`autonomy["${key}"]`, 'must be "apply" or "propose"');
      }
      return [key, mode];
    }),
  );
}

function isForbiddenHealerSegment(segment: string): boolean {
  const name = segment.toLowerCase();
  return (
    name === "." ||
    name === ".." ||
    name.startsWith("-") ||
    name.startsWith(".git") ||
    name.startsWith(".qa") ||
    FORBIDDEN_HEALER_SEGMENTS.includes(name) ||
    SHORT_NAME_SEGMENT.test(name)
  );
}

/**
 * A file of the project, relative to the repository root, with `extension`: plain segments, none of them `..`, git, qa,
 * `node_modules`, a `.env` file or a short name. Under `.claude/` only a project skill's own file
 * (`.claude/skills/<skill>/...`) qualifies, never the kit's checks, hooks or settings.
 */
function asProjectFile(value: unknown, path: string, extension: RegExp, what: string): string {
  const text = asString(value, path);
  const segments = text.split("/");
  const inSkill = segments.length > 3 && PROJECT_SKILLS.every((name, index) => segments[index]?.toLowerCase() === name);
  const checked = inSkill ? segments.slice(PROJECT_SKILLS.length) : segments;
  if (
    !PROJECT_FILE.test(text) ||
    !extension.test(text) ||
    checked.some((segment) => isForbiddenHealerSegment(segment) || ENV_SEGMENT.test(segment.toLowerCase()))
  ) {
    fail(
      path,
      `must be ${what}: a plain relative path inside the repository, not under git, qa, node_modules or the kit's .claude files (a project skill's file under .claude/skills/<skill>/ is fine), no .env file and no short name`,
    );
  }
  return text;
}

function parseReadOnlyScripts(value: unknown): string[] {
  return asList(value, "readOnlyScripts").map((item, index) =>
    asProjectFile(item, `readOnlyScripts[${index}]`, SCRIPT_FILE, "a Node script (.mjs, .cjs, .js, .mts, .cts or .ts)"),
  );
}

const TEST_FILE_ENDINGS = ["spec", "test"].flatMap((kind) =>
  ["", "c", "m"].flatMap((module) =>
    ["j", "t"].flatMap((language) => ["", "x"].map((jsx) => `.${kind}.${module}${language}s${jsx}`)),
  ),
);

/**
 * What the `*` of a `plannerPaths` file name is tried as: plain text, a leading dot, and the start of a spec or test
 * file's ending that the text after the `*` would complete (`.spec` for `*.ts`); none for a name without a `*`.
 */
function starStandIns(name: string): string[] {
  if (!name.includes("*")) {
    return [""];
  }
  const after = name.slice(name.indexOf("*") + 1).toLowerCase();
  const endings = TEST_FILE_ENDINGS.filter((ending) => ending.endsWith(after)).map(
    (ending) => `x${ending.slice(0, ending.length - after.length)}`,
  );
  return ["x", ".", ".x", ...endings];
}

function parsePlannerPaths(value: unknown): string[] {
  return asList(value, "plannerPaths").map((item, index) => {
    const where = `plannerPaths[${index}]`;
    const text = asString(item, where);
    const slash = text.lastIndexOf("/");
    const name = text.slice(slash + 1);
    if (text.slice(0, Math.max(slash, 0)).includes("*")) {
      fail(where, "may hold a `*` only in its file name, never in a directory: docs/*-preconditions.md");
    }
    if (name.includes("*")) {
      if (slash < 0 || name === "*" || !PLANNER_PATTERN_NAME.test(name)) {
        fail(
          where,
          "a pattern is a file name with one `*` and fixed text beside it, inside a directory: docs/*-preconditions.md",
        );
      }
      asPlainDirectory(text.slice(0, slash), where);
    } else {
      asPlainDirectory(text, where);
    }
    if (
      starStandIns(name).some((stand) => {
        const candidate = name.replace("*", stand).toLowerCase();
        return ENV_SEGMENT.test(candidate) || TEST_FILE.test(candidate);
      }) ||
      text.split("/").some((segment) => ENV_SEGMENT.test(segment.toLowerCase()))
    ) {
      fail(where, "must not be a spec, a test file or a .env file: the planner writes no test code");
    }
    return text;
  });
}

function parseJudgeRoles(value: unknown): Record<string, string> {
  const roles = asRecord(value, "judgeRoles");
  return Object.fromEntries(
    Object.entries(roles).map(([role, file]) => {
      if (!JUDGE_ROLE.test(role) || KIT_JUDGE_ROLES.some((kit) => kit === role)) {
        fail(
          `judgeRoles["${role}"]`,
          `must be named in lower case letters, digits and -, and not be a role of the kit (${KIT_JUDGE_ROLES.join(", ")})`,
        );
      }
      return [role, asProjectFile(file, `judgeRoles["${role}"]`, CRITERIA_FILE, "a Markdown file of criteria")];
    }),
  );
}

function parseHealerPaths(value: unknown): string[] {
  return asList(value, "healerPaths").map((item, index) => asPlainDirectory(item, `healerPaths[${index}]`));
}

/**
 * The `suiteDir` of the project facts, normalised: `"."` when it is absent, otherwise a plain directory inside the
 * repository without trailing slashes.
 *
 * @throws Error when it is anything else.
 */
export function parseSuiteDir(value: unknown): string {
  if (value === undefined || value === ROOT_SUITE_DIR) {
    return ROOT_SUITE_DIR;
  }
  const text = asString(value, "suiteDir");
  if (!HEALER_PATH.test(text) || text.split("/").filter(Boolean).some(isForbiddenHealerSegment)) {
    fail("suiteDir", 'must be "." or a plain directory inside the repository, not git, qa, tooling or a short name');
  }
  return text.replace(TRAILING_SLASHES, "");
}

function asPlainDirectory(value: unknown, path: string): string {
  const text = asString(value, path);
  if (!HEALER_PATH.test(text) || text.split("/").filter(Boolean).some(isForbiddenHealerSegment)) {
    fail(path, "must be a plain directory inside the repository, not its root, git, qa, tooling or a short name");
  }
  return text;
}

/**
 * A spec path pattern, relative to the repository root: plain segments, at least one `<name>` placeholder for what the
 * spec is named after (`<feature>`, `<module>`), a script extension, and inside `suiteDir` when that is not the root.
 */
function asSpecPattern(value: unknown, path: string, suiteDir: string): string {
  const text = asString(value, path);
  const segments = text.split("/");
  const plain = segments.every(
    (segment) =>
      SPEC_SEGMENT.test(segment) &&
      !/[<>]/.test(segment.replace(PLACEHOLDER, "")) &&
      (segment.includes("<") || !isForbiddenHealerSegment(segment)),
  );
  if (!plain || !SPEC_FILE.test(text) || text.match(PLACEHOLDER) === null) {
    fail(
      path,
      "must be a relative spec path with at least one <name> placeholder and a script extension, such as tests/<feature>.spec.ts",
    );
  }
  if (suiteDir !== ROOT_SUITE_DIR && !text.startsWith(`${suiteDir}/`)) {
    fail(path, `must lie in suiteDir "${suiteDir}": spec paths are relative to the repository root`);
  }
  return text;
}

function parseLayout(value: unknown, suiteDir: string): Layout {
  const layout = asRecord(value, "layout");
  const stray = Object.keys(layout).find((key) => key !== "specs" && key !== "layers");
  if (stray !== undefined) {
    fail(`layout.${stray}`, "is not a field of layout (specs, layers)");
  }
  const specs = asList(present(layout, "specs", "layout.specs"), "layout.specs").map((item, index) =>
    asSpecPattern(item, `layout.specs[${index}]`, suiteDir),
  );
  if (specs.length === 0) {
    fail("layout.specs", "is empty");
  }
  const layers = Object.fromEntries(
    Object.entries(layout["layers"] === undefined ? {} : asRecord(layout["layers"], "layout.layers")).map(
      ([key, dir]) => {
        if (!LAYER_KEY.test(key)) {
          return fail(`layout.layers["${key}"]`, "must be named in camelCase, such as pageObjects or testData");
        }
        return [key, asPlainDirectory(dir, `layout.layers.${key}`)];
      },
    ),
  );
  return { specs, layers };
}

function asTestOptionKind(value: unknown, path: string): TestOptionKind {
  const kind = TEST_OPTION_KINDS.find((item) => item === value);
  if (kind === undefined) {
    fail(path, `is not a kind (${TEST_OPTION_KINDS.join(", ")})`);
  }
  return kind;
}

function parseTestOptions(value: unknown): Record<string, TestOption> {
  if (value === undefined) {
    return { ...DEFAULT_TEST_OPTIONS };
  }
  const options = Object.entries(asRecord(value, "testOptions")).map(([name, item]) => {
    const path = `testOptions.${name}`;
    if (!OPTION_NAME.test(name)) {
      return fail(`testOptions["${name}"]`, "is not an option name");
    }
    const option = asRecord(item, path);
    const set = asString(present(option, "set", `${path}.set`), `${path}.set`);
    if (!set.includes(TEST_USE) || !new RegExp(`\\b${name.replace(/\$/g, "\\$")}\\b`).test(set)) {
      fail(`${path}.set`, `must show the test.use call that sets ${name}, such as test.use({ ${name}: … })`);
    }
    return [
      name,
      {
        kind: asTestOptionKind(present(option, "kind", `${path}.kind`), `${path}.kind`),
        requires: asString(present(option, "requires", `${path}.requires`), `${path}.requires`),
        set,
      },
    ] as const;
  });
  if (options.length === 0) {
    fail("testOptions", "is empty: leave it out for the default, modules only");
  }
  return Object.fromEntries(options);
}

/** The arguments that point Playwright at the suite: none for a suite at the repository root, else `--config`. */
export function playwrightConfigArgs(suiteDir: string): string[] {
  return suiteDir === ROOT_SUITE_DIR ? [] : [`--config=${suiteDir}`];
}

/**
 * Whether the suite is its own npm project: a suite directory other than the root with its own `package.json`. Its
 * dependencies, Playwright among them, are then in `<suiteDir>/node_modules`, and the root may have none.
 */
export function isOwnNpmProject(projectDir: string, suiteDir: string): boolean {
  return suiteDir !== ROOT_SUITE_DIR && existsSync(join(projectDir, suiteDir, PACKAGE_FILE));
}

/** The directory, relative to the repository root, whose `node_modules` holds the suite's dependencies. */
export function suitePackageDir(projectDir: string, suiteDir: string): string {
  return isOwnNpmProject(projectDir, suiteDir) ? suiteDir : ROOT_SUITE_DIR;
}

/**
 * The words that start a tool the suite installs, from the repository root and never fetching a package: `npx --no`
 * for the root's `node_modules`, `npm exec --prefix <packageDir> --no --` for a suite that is its own npm project. The
 * command still runs in the root, so `--config` and spec paths stay repository-relative.
 */
export function toolLauncher(packageDir: string): string[] {
  return packageDir === ROOT_SUITE_DIR ? ["npx", "--no"] : ["npm", "exec", "--prefix", packageDir, "--no", "--"];
}

/** The command that starts Playwright Test on the suite from the repository root: the launcher, then the config. */
export function playwrightCommand(projectDir: string, suiteDir: string): string[] {
  const launcher = toolLauncher(suitePackageDir(projectDir, suiteDir));
  return [...launcher, "playwright", "test", ...playwrightConfigArgs(suiteDir)];
}

/**
 * Imports a package the suite installs, such as `@babel/parser`: as the checks resolve it (the root's
 * `node_modules`), else, for a suite that is its own npm project, from `<suiteDir>/node_modules`.
 *
 * @throws the error of the first import when neither has the package or the facts cannot be read.
 */
export async function importSuiteDependency<T>(specifier: string, projectDir: string = findProjectDir()): Promise<T> {
  try {
    return (await import(specifier)) as T;
  } catch (error) {
    let resolved: string;
    try {
      const { suiteDir } = readProjectFactsIn(projectDir);
      resolved = isOwnNpmProject(projectDir, suiteDir)
        ? createRequire(join(projectDir, suiteDir, PACKAGE_FILE)).resolve(specifier)
        : "";
    } catch {
      resolved = "";
    }
    if (resolved === "") {
      throw error;
    }
    return (await import(pathToFileURL(resolved).href)) as T;
  }
}

const CONFIGURATION_NAME = /^[a-z][a-z0-9_]*$/;
const CONFIGURATION = "CONFIGURATION";
const CONFIGURATIONS_DIR = "configurations";

function suiteFile(suiteDir: string, file: string): string {
  return suiteDir === ROOT_SUITE_DIR ? file : `${suiteDir}/${file}`;
}

function nonEmpty(value: string | undefined): string | undefined {
  return value === undefined || value === "" ? undefined : value;
}

/**
 * The names of the suite's configurations, one per `<suiteDir>/configurations/<name>.json` whose name is a
 * configuration name; empty for a suite that keeps everything in `.env`.
 */
export function suiteConfigurations(projectDir: string, suiteDir: string): string[] {
  const dir = join(projectDir, suiteFile(suiteDir, CONFIGURATIONS_DIR));
  return existsSync(dir)
    ? readdirSync(dir)
        .filter((file) => file.endsWith(".json"))
        .map((file) => file.slice(0, -".json".length))
        .filter((name) => CONFIGURATION_NAME.test(name))
        .sort()
    : [];
}

function hasConfigurations(projectDir: string, suiteDir: string): boolean {
  const dir = join(projectDir, suiteFile(suiteDir, CONFIGURATIONS_DIR));
  return existsSync(dir) && readdirSync(dir).some((file) => file.endsWith(".json"));
}

/** The suite's `.env` file, relative to the repository root: `<suiteDir>/.env`, or `.env` for a suite at the root. */
export function suiteEnvPath(suiteDir: string): string {
  return suiteFile(suiteDir, ENV_FILE);
}

/** The files that hold the variables of a run, relative to the repository root. */
export type SuiteVariableFiles = {
  /** `<suiteDir>/configurations/<name>.json`, or `undefined` in a suite that keeps everything in `.env`. */
  configurationPath: string | undefined;
  /** The `.env` file that holds the secrets, or `undefined` when the configuration has none. */
  secretsPath: string | undefined;
};

/**
 * The files of a run, found as the suite's `parseConfiguration` finds them: the configuration is the shell's
 * `CONFIGURATION`, else the one the suite's `.env` names. Without one, `.env` alone. With one, its configuration file
 * and its secrets file, `.env.<name>` when that exists, else `.env` when that names it.
 *
 * @throws Error when the suite has configurations and none is named, or the name is not lower-case letters, digits
 * and `_`, starting with a letter.
 */
export function suiteVariableFiles(
  projectDir: string,
  suiteDir: string,
  shell: Readonly<Record<string, string | undefined>>,
): SuiteVariableFiles {
  const envPath = suiteEnvPath(suiteDir);
  const envFile = join(projectDir, envPath);
  const named = existsSync(envFile) ? nonEmpty(parseEnv(readFileSync(envFile, "utf8"))[CONFIGURATION]) : undefined;
  const name = nonEmpty(shell[CONFIGURATION]) ?? named;
  if (name === undefined) {
    if (hasConfigurations(projectDir, suiteDir)) {
      throw new Error("the suite has configurations: name one with CONFIGURATION");
    }
    return { configurationPath: undefined, secretsPath: envPath };
  }
  if (!CONFIGURATION_NAME.test(name)) {
    throw new Error(`CONFIGURATION "${name}" must be lower-case letters, digits and _, starting with a letter`);
  }
  const configurationPath = suiteFile(suiteDir, `${CONFIGURATIONS_DIR}/${name}.json`);
  const ownPath = suiteFile(suiteDir, `${ENV_FILE}.${name}`);
  if (existsSync(join(projectDir, ownPath))) {
    const ownNamed = nonEmpty(parseEnv(readFileSync(join(projectDir, ownPath), "utf8"))[CONFIGURATION]);
    if (ownNamed !== undefined && ownNamed !== name) {
      throw new Error(`${ownPath} names the configuration "${ownNamed}", not "${name}"`);
    }
    return { configurationPath, secretsPath: ownPath };
  }
  return { configurationPath, secretsPath: named === name ? envPath : undefined };
}

/**
 * Validates the parsed contents of a project facts file.
 *
 * @throws Error `"project.json: <path> <problem>"` naming the first missing or invalid field.
 */
export function parseProjectFacts(json: unknown): ProjectFacts {
  const root = asRecord(json, "file");
  const roles = asStringMap(present(root, "roles", "roles"), "roles");
  const roleFor = parseRoleFor(present(root, "roleFor", "roleFor"), roles);
  const permissions = root["rolePermissions"];
  const passwordFor = root["passwordFor"];
  const suiteDir = parseSuiteDir(root["suiteDir"]);
  const layout = root["layout"];
  return {
    suiteDir,
    ...(layout === undefined ? {} : { layout: parseLayout(layout, suiteDir) }),
    testOptions: parseTestOptions(root["testOptions"]),
    ...(root["tracker"] === undefined ? {} : { tracker: parseTracker(root["tracker"]) }),
    ...(root["codeHost"] === undefined ? {} : { codeHost: parseCodeHost(root["codeHost"]) }),
    docSources: parseDocSources(present(root, "docSources", "docSources")),
    commands: parseCommands(present(root, "commands", "commands")),
    critical: asStringList(present(root, "critical", "critical"), "critical"),
    knowledgeDir: asString(present(root, "knowledgeDir", "knowledgeDir"), "knowledgeDir"),
    roles,
    roleFor,
    ...(permissions === undefined ? {} : { rolePermissions: parseRolePermissions(permissions, roles) }),
    ...(passwordFor === undefined ? {} : { passwordFor: parsePasswordFor(passwordFor, roles) }),
    coverageWeights: parseCoverageWeights(present(root, "coverageWeights", "coverageWeights")),
    flakyRunSeries: parseFlakyRunSeries(present(root, "flakyRunSeries", "flakyRunSeries")),
    quality: parseQuality(present(root, "quality", "quality")),
    autonomy: parseAutonomy(present(root, "autonomy", "autonomy")),
    healerPaths: parseHealerPaths(present(root, "healerPaths", "healerPaths")),
    ...(root["readOnlyScripts"] === undefined
      ? {}
      : { readOnlyScripts: parseReadOnlyScripts(root["readOnlyScripts"]) }),
    ...(root["plannerPaths"] === undefined ? {} : { plannerPaths: parsePlannerPaths(root["plannerPaths"]) }),
    ...(root["judgeRoles"] === undefined ? {} : { judgeRoles: parseJudgeRoles(root["judgeRoles"]) }),
  };
}

/**
 * The directory the agents work in: the nearest of `start` and the directories above it that holds
 * `.qa/project.json`, so a check started in a subdirectory, or in a suite whose `.claude/` and `.qa/` sit in a
 * subdirectory of the git repository, finds the facts of its own project and not of the repository root. `start`
 * itself when none does, so that reading the facts then reports them missing there.
 */
export function findProjectDir(start: string = process.cwd()): string {
  let dir = resolve(start);
  for (;;) {
    if (existsSync(join(dir, PROJECT_FACTS_PATH))) {
      return dir;
    }
    const parent = dirname(dir);
    if (parent === dir) {
      return resolve(start);
    }
    dir = parent;
  }
}

/** The path of the facts file {@link findProjectDir} finds, relative to the current directory. */
function projectFactsPath(): string {
  const path = relative(process.cwd(), join(findProjectDir(), PROJECT_FACTS_PATH));
  return path.split(sep).join("/");
}

/**
 * Reads and validates the project facts of the repository the agents work in, by default the nearest
 * `.qa/project.json` at or above the current directory ({@link findProjectDir}). There is no fallback: a
 * missing or broken file stops the agents instead of letting them guess.
 *
 * @throws Error `"project.json: <path> cannot be read"` or the first validation error.
 */
export function readProjectFacts(path = projectFactsPath()): ProjectFacts {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return fail(path, "cannot be read");
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return fail(path, "is not valid JSON");
  }
  return parseProjectFacts(json);
}

/** {@link readProjectFacts} of the repository at `projectDir`. */
export function readProjectFactsIn(projectDir: string): ProjectFacts {
  return readProjectFacts(join(projectDir, PROJECT_FACTS_PATH));
}

if (basename(process.argv[1] ?? "") === CLI_FILE_NAME) {
  try {
    const projectDir = findProjectDir();
    const facts = readProjectFacts();
    const world = await readSuiteWorld(projectDir, facts.suiteDir, {
      packageDir: suitePackageDir(projectDir, facts.suiteDir),
      loadParser: (): Promise<BabelParser> => importSuiteDependency("@babel/parser", projectDir),
    });
    const { problems, notes } = crossCheck(facts, world);
    for (const note of notes) {
      process.stderr.write(`project-facts: ${note}\n`);
    }
    const refused = [...placeholderProblems(facts), ...problems];
    if (refused.length > 0) {
      throw new Error(refused.map((problem) => `project.json: ${problem}`).join("\n"));
    }
    const playwright = playwrightCommand(projectDir, facts.suiteDir).join(" ");
    process.stdout.write(`${JSON.stringify({ ...facts, playwright }, null, 2)}\n`);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
