import type { ProjectFacts } from "./project-facts.mts";

import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";

import { passwordNames, runVariables } from "./browser-secrets.mts";
import { EXTRACTORS } from "./explore-extractors.mts";
import { plannerNamePattern } from "./facts-consistency.mts";
import {
  PROJECT_FACTS_PATH,
  playwrightConfigArgs,
  readProjectFactsIn,
  SHORT_NAME_SEGMENT,
  suiteConfigurations,
  suitePackageDir,
  TEST_FILE,
  toolLauncher,
} from "./project-facts.mts";
import { standMode, standOrigins } from "./stand.mts";

/**
 * How the suite's tools start from the repository root (`toolLauncher`), the suite's Playwright config arguments
 * (`playwrightConfigArgs`) and the names of its configurations (`suiteConfigurations`), or undefined when the facts
 * cannot be read.
 */
export type SuiteConfig =
  | {
      launcher: readonly string[];
      config: readonly string[];
      configurations?: readonly string[];
      /** The project's read-only scripts (`readOnlyScripts` of the facts), run as `node <path> <arguments>`. */
      scripts?: readonly string[];
    }
  | undefined;

export const READ_ONLY_AGENTS = ["vc-qa-reviewer", "vc-qa-explorer", "vc-qa-coverage", "vc-qa-judge"] as const;

export const HEALER_AGENT = "vc-qa-healer";

export const ALLOWED_QA_MODULES = [
  "project-facts",
  "ticket-card",
  "contract",
  "reconcile-run",
  "rank-gaps",
  "stand",
  "test-shape",
  "test-duration",
] as const;

export const JUDGE_AGENT = "vc-qa-judge";

export const JUDGE_QA_MODULES = ["judge-verdict", "prove-fails"] as const;

export const JUDGE_WRITE_DIR = ".qa/judge";

export const EXPLORER_AGENT = "vc-qa-explorer";

export const EXPLORER_QA_MODULES = ["introspect", "probe"] as const;

/**
 * The planner reads sources and writes only its contract: no test run, seed or request that changes a stand, because
 * the stand may be shared with a client's team.
 */
export const PLANNER_AGENT = "vc-qa-planner";

export const CONTRACT_DIR = ".qa/contracts";

const CONTRACT_NAME = /^[A-Za-z0-9]+(-[A-Za-z0-9]+)*\.md$/;

/** A command that reads a code host or a tracker over the `cli` route, and how the planner's block message names it. */
export type HostRead = { readonly read: RegExp; readonly forbidden: RegExp; readonly shown: string };

const CLI_ROUTE = "cli";
const AZ_FORBIDDEN = /[;&|`$<>\\\r\n]|--in-file|--out-file|--http-method(?!(=| +)"?GET"?( |$))/i;
const GITHUB_PR_READ: HostRead = {
  read: /^gh pr (view|diff|list)( |$)/,
  forbidden: /[;&|`$<>\\\r\n]|(?:^| )(?:--web|-w)(?:=| |$)/,
  shown: "gh pr view|diff|list",
};
const AZURE_REPOS_READ: HostRead = {
  read: /^az repos (list|show|pr (list|show))( |$)/,
  forbidden: AZ_FORBIDDEN,
  shown: "az repos list|show and az repos pr list|show",
};
const AZURE_BOARDS_READ: HostRead = {
  read: /^az boards work-item show( |$)/,
  forbidden: AZ_FORBIDDEN,
  shown: "az boards work-item show",
};
const AZURE_DEVOPS_INVOKE: HostRead = {
  read: /^az devops invoke( |$)/,
  forbidden: AZ_FORBIDDEN,
  shown: "az devops invoke (GET, no body file)",
};

export const COVERAGE_AGENT = "vc-qa-coverage";

export const EXPLORER_WRITE_DIR = ".qa/reports";

export const PROBE_DIR = ".qa/probes";

const PROBE_NAME = /^[a-z0-9]+(-[a-z0-9]+)*[.](graphql|get)$/;

/** The probe files the explorer may write and `probe.mts` may send: `.qa/probes/<slug>.graphql` or `.get`. */
export const PROBE_FILE = new RegExp(`^${PROBE_DIR.replace(/[.]/g, "[.]")}/${PROBE_NAME.source.slice(1)}`);

export const HEALER_RUN_DIR = ".qa/runs";

export const BROWSER_TOOL_PREFIX = "mcp__playwright__browser_";

const BROWSER_TOOL_KEYS: Readonly<Record<string, readonly string[]>> = {
  navigate: ["url"],
  navigate_back: [],
  snapshot: ["target", "depth", "boxes"],
  take_screenshot: ["type", "fullPage", "element", "target"],
  click: ["element", "target", "doubleClick", "button", "modifiers"],
  hover: ["element", "target"],
  type: ["element", "target", "text", "submit", "slowly"],
  fill_form: ["fields"],
  find: ["text", "regex"],
  handle_dialog: ["accept", "promptText"],
  select_option: ["element", "target", "values"],
  press_key: ["key"],
  wait_for: ["time", "text", "textGone"],
  tabs: ["action", "index", "url"],
  console_messages: ["level", "all"],
  network_requests: ["includeStatic", "static", "filter"],
  network_request: ["index", "part"],
  evaluate: ["function", "element", "target"],
  resize: ["width", "height"],
  close: [],
};

const RESPONSE_BODY = "response-body";

export const BROWSER_TOOLS = Object.keys(BROWSER_TOOL_KEYS).map((name) => `${BROWSER_TOOL_PREFIX}${name}`);

export const WRITING_TOOLS = ["Edit", "MultiEdit", "NotebookEdit", "PowerShell"] as const;

const TOKEN = /^[A-Za-z0-9_./:=@,+^~-]+$/;
const GIT_SUBCOMMANDS = ["diff", "log", "show", "status"];
const GIT_FORBIDDEN_PREFIXES = ["--output", "--ext-diff", "--textconv", "--no-index", "--open-files", "--exec", "-O"];
const PLAYWRIGHT_FLAGS = [
  /^--no-deps$/,
  /^--list$/,
  /^--reporter=(json|list|null)$/,
  /^--project=[\w.-]+$/,
  /^--grep(-invert)?=\S+$/,
  /^--repeat-each=\d{1,2}$/,
];
const PLAYWRIGHT_PATH = /^[\w./@-]+$/;
const CHECKS_DIR = ".claude/checks";
const CHECKS_DIR_PATTERN = CHECKS_DIR.replace(/[.]/g, "[.]");
const PROVE_FAILS_PATH = `${CHECKS_DIR}/prove-fails.mts`;
const TEST_SHAPE_PATH = `${CHECKS_DIR}/test-shape.mts`;
const TEST_DURATION_PATH = `${CHECKS_DIR}/test-duration.mts`;
const TEST_DURATION_ARGUMENTS = [2, 3];
const PROVE_FAILS_PROJECT = /^--project=[\w.-]+$/;
const PROVE_FAILS_IN = "--in=";
const PROVE_FAILS_TEST_LINE = /^--test-line=\d+$/;
const REPORTER_FLAG = /^--reporter=/;
const OUTPUT_VARIABLE = "PLAYWRIGHT_JSON_OUTPUT_FILE=";
const CONFIGURATION_VARIABLE = "CONFIGURATION=";
const REVIEWER_AGENT = "vc-qa-reviewer";
const REVIEWER_OUTPUT =
  /^PLAYWRIGHT_JSON_OUTPUT_FILE=\.qa\/runs\/(?![Hh][Ee][Aa][Ll]-)[\w-]+\/review-list\.[\w-]+(?:\.(?<configuration>[\w-]+))?\.json$/;
const HEALER_REVIEW_OUTPUT =
  /^PLAYWRIGHT_JSON_OUTPUT_FILE=\.qa\/runs\/heal-[a-z0-9]+(-[a-z0-9]+)*\/review-list\.[\w-]+(?:\.(?<configuration>[\w-]+))?\.json$/;
const NPX = "npx";
const NPM = "npm";
const NPX_NO_INSTALL = "--no";
const END_OF_OPTIONS = "--";
const QA_MODULE_PATH = modulePattern(ALLOWED_QA_MODULES);
const JUDGE_QA_MODULE_PATH = modulePattern([...ALLOWED_QA_MODULES, ...JUDGE_QA_MODULES]);
const EXPLORER_QA_MODULE_PATH = modulePattern([...ALLOWED_QA_MODULES, ...EXPLORER_QA_MODULES]);
const INTROSPECT_PATH = `${CHECKS_DIR}/introspect.mts`;
const PROBE_PATH = `${CHECKS_DIR}/probe.mts`;
const INTROSPECT_KINDS = ["graphql", "rest"];
const MAX_SHOWN_COMMAND = 80;

/**
 * Text that holds a credential value: a JSON Web Token, a `Bearer` header with its token, or an `access_token`,
 * `refresh_token`, `id_token`, `password` or `client_secret` field with a value (`"password": "s3cret"`,
 * `access_token=abc…`). The field names alone, an empty value, `null` and a `<placeholder>` are not credentials, so a
 * report on an auth area may name the fields it saw. The explorer's report, a probe's answer and an observed value in a
 * contract never hold one.
 */
export const CREDENTIAL_SHAPE =
  /\beyJ[\w-]+\.[\w-]+\.[\w-]+|\bBearer\s+[\w.~+/-]{16,}|["']?\b(access_token|refresh_token|id_token|password|client_secret)["']?\s*[:=]\s*["']?(?!null\b|<)[^\s"',}<]{4,}/i;

const QA_DIR_TOKEN = /(^|\/)\.qa(\/|$)/i;
const REPORT_FILE = /^explore-[a-z0-9]+(-[a-z0-9]+)*\.md$/;
const COVERAGE_FILE = /^coverage-[0-9]{4}-[0-9]{2}-[0-9]{2}(-[a-z0-9-]+)?\.md$/;
const JUDGE_FILE = /\.json$/;
const PATH_SEPARATORS = /[\\/]/;
const WEB_PROTOCOLS = ["http:", "https:"];
const HEAL_SLUG = /^heal-[a-z0-9]+(-[a-z0-9]+)*$/;
const HEAL_REPORT = /^(heal-[a-z0-9]+(-[a-z0-9]+)*|flaky)\.md$/;
const HEAL_JSON_OUTPUT = /^PLAYWRIGHT_JSON_OUTPUT_FILE=\.qa\/runs\/heal-[a-z0-9]+(-[a-z0-9]+)*\/[\w.-]+\.json$/;
const HEALER_PLAYWRIGHT_FLAGS = [
  /^--no-deps$/,
  /^--project=[\w.-]+$/,
  /^--repeat-each=\d{1,3}$/,
  /^--retries=0$/,
  /^--grep=[\w.+^~,:@/=][\w.+^~,:@/=-]*$/,
];
const HEALER_REPORTER = /^--reporter=(list|json|null)(,(list|json))*$/;
const GREP_VALUE = /^[\w.+^~,:@/=][\w.+^~,:@/=-]*$/;
const GUARD_BASE = /^--base=[0-9a-f]{7,64}$/;
const GUARD_PATH = `${CHECKS_DIR}/expectation-guard.mts`;
const DRIVE_PATH = /^[A-Za-z]:/;
const CONFIG_FLAG = "--config";
const CONFIG_PREFIX = `${CONFIG_FLAG}=`;
const CONFIG_SHORT_FLAG = "-c";
const NO_EMIT = "--noEmit";
const ENV_FILE_NAME = /^\.env(\.|$)/;
const WINDOWS_TRAILING = /[. ]+$/;
const GIT_DIR = ".git";
const NO_HOOKS_DIR = "";
const GIT_HOOKS_DIR_ARGS = ["-c", "core.fsmonitor=false", "rev-parse", "--path-format=absolute", "--git-path", "hooks"];

function modulePattern(modules: readonly string[]): RegExp {
  return new RegExp(`^${CHECKS_DIR_PATTERN}/(${modules.join("|")})[.]mts$`);
}

function bareName(agent: string | undefined): string | undefined {
  return agent?.split(":").pop();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isGitRead(tokens: readonly string[]): boolean {
  const [, subcommand, ...rest] = tokens;
  if (subcommand === undefined || !GIT_SUBCOMMANDS.includes(subcommand)) {
    return false;
  }
  return rest.every((token) => !GIT_FORBIDDEN_PREFIXES.some((prefix) => token.startsWith(prefix)));
}

function npxArgs(tokens: readonly string[]): readonly string[] | undefined {
  if (tokens[0] !== NPX || tokens[1] !== NPX_NO_INSTALL) {
    return undefined;
  }
  return tokens[2] === END_OF_OPTIONS ? tokens.slice(3) : tokens.slice(2);
}

/**
 * The words after the suite's tool launcher: `npx --no`, optionally then `--`, for the root's `node_modules` (also
 * when the facts cannot be read), exactly `npm exec --prefix <suiteDir> --no --` for a suite that is its own npm
 * project.
 */
function toolArgs(tokens: readonly string[], suite: SuiteConfig): readonly string[] | undefined {
  const launcher = suite?.launcher;
  if (launcher === undefined || launcher[0] === NPX) {
    return npxArgs(tokens);
  }
  const launched = tokens.length > launcher.length && launcher.every((word, index) => tokens[index] === word);
  return launched ? tokens.slice(launcher.length) : undefined;
}

function isConfigFlag(token: string): boolean {
  return token === CONFIG_SHORT_FLAG || token.startsWith(CONFIG_FLAG);
}

/**
 * True when `args` carry exactly the suite's config arguments (`playwrightConfigArgs`): `--config=<suiteDir>` once,
 * or no config flag for a suite at the repository root. An unknown config (the facts could not be read) never passes.
 */
function hasSuiteConfig(args: readonly string[], suite: SuiteConfig): boolean {
  const config = suite?.config;
  if (config === undefined) {
    return false;
  }
  const given = args.filter(isConfigFlag);
  return given.length === config.length && given.every((token, index) => token === config[index]);
}

function namesEnvFile(path: string): boolean {
  return path
    .split(PATH_SEPARATORS)
    .some((segment) => ENV_FILE_NAME.test(segment.toLowerCase().replace(WINDOWS_TRAILING, "")));
}

function isPlaywrightList(tokens: readonly string[], config: SuiteConfig): boolean {
  const [tool, subcommand, ...rest] = toolArgs(tokens, config) ?? [];
  if (tool !== "playwright" || subcommand !== "test" || !rest.includes("--list")) {
    return false;
  }
  if (rest.some((token) => QA_DIR_TOKEN.test(token) || namesEnvFile(token)) || !hasSuiteConfig(rest, config)) {
    return false;
  }
  if (rest.filter((token) => REPORTER_FLAG.test(token)).length !== 1) {
    return false;
  }
  return rest
    .filter((token) => !isConfigFlag(token))
    .every((token) =>
      token.startsWith("-") ? PLAYWRIGHT_FLAGS.some((flag) => flag.test(token)) : PLAYWRIGHT_PATH.test(token),
    );
}

/** A repository-relative path `prove-fails` may read and change on its copy: no `.env` file, nothing under `.qa/`. */
function isProvablePath(path: string): boolean {
  return (
    PLAYWRIGHT_PATH.test(path) &&
    !path.startsWith("-") &&
    !path.startsWith("/") &&
    !path.split("/").includes("..") &&
    !namesEnvFile(path) &&
    !QA_DIR_TOKEN.test(path)
  );
}

/**
 * The judge's `prove-fails` call, in the shapes `prove-fails.mts` itself accepts: `<spec> <line> [<title words>]
 * [--project=<name>] [--in=<file> [--test-line=<line>]]`. The title words are optional; `--test-line` names a line of
 * the test when the assertion lives in the `--in` helper, so it comes only with `--in`. As in the script, the flags
 * may stand anywhere and every other word counts in order, so a title word may start with one `-`. Each flag at most
 * once, no other `--` word, and no path or title word naming a `.env` file or anything under `.qa/`.
 */
function isProveFailsCall(tokens: readonly string[]): boolean {
  const [, , ...args] = tokens;
  const flags = args.filter(isProveFailsFlag);
  const [spec = "", line = "", ...words] = args.filter((token) => !isProveFailsFlag(token));
  const projects = flags.filter((flag) => PROVE_FAILS_PROJECT.test(flag));
  const files = flags.filter((flag) => flag.startsWith(PROVE_FAILS_IN));
  const testLines = flags.filter((flag) => PROVE_FAILS_TEST_LINE.test(flag));
  return (
    isProvablePath(spec) &&
    /^\d+$/.test(line) &&
    projects.length <= 1 &&
    files.length <= 1 &&
    testLines.length <= files.length &&
    files.every((flag) => isProvablePath(flag.slice(PROVE_FAILS_IN.length))) &&
    words.every((word) => !word.startsWith("--") && !namesEnvFile(word) && !QA_DIR_TOKEN.test(word))
  );
}

function isProveFailsFlag(token: string): boolean {
  return PROVE_FAILS_PROJECT.test(token) || token.startsWith(PROVE_FAILS_IN) || PROVE_FAILS_TEST_LINE.test(token);
}

function isQualityCall(tokens: readonly string[]): boolean {
  const [, module, ...args] = tokens;
  const count = module === TEST_SHAPE_PATH ? args.length > 0 : TEST_DURATION_ARGUMENTS.includes(args.length);
  return count && args.every(isRepoPath);
}

/**
 * A run of one of the project's read-only scripts: `node <path>` exactly as `readOnlyScripts` of the facts lists it,
 * then plain words, none of them naming a `.env` file. The facts' owner vouches that the script only reads.
 */
function isProjectScript(tokens: readonly string[], config: SuiteConfig): boolean {
  const [command, script = "", ...args] = tokens;
  return (
    command === "node" &&
    config?.scripts?.includes(script) === true &&
    args.every((token) => !namesEnvFile(token) && !token.startsWith(OUTPUT_VARIABLE))
  );
}

function qaModulePatternOf(agent: string | undefined): RegExp {
  const bare = bareName(agent);
  if (bare === JUDGE_AGENT) {
    return JUDGE_QA_MODULE_PATH;
  }
  return bare === EXPLORER_AGENT ? EXPLORER_QA_MODULE_PATH : QA_MODULE_PATH;
}

function isQaModule(tokens: readonly string[], agent: string | undefined): boolean {
  if (tokens[0] !== "node" || !qaModulePatternOf(agent).test(tokens[1] ?? "")) {
    return false;
  }
  if (tokens[1] === INTROSPECT_PATH) {
    return tokens.length === 3 && INTROSPECT_KINDS.includes(tokens[2] ?? "");
  }
  if (tokens[1] === PROBE_PATH) {
    return tokens.length === 3 && PROBE_FILE.test(tokens[2] ?? "");
  }
  if (tokens[1] === TEST_SHAPE_PATH || tokens[1] === TEST_DURATION_PATH) {
    return isQualityCall(tokens);
  }
  return tokens[1] !== PROVE_FAILS_PATH || isProveFailsCall(tokens);
}

function outputPatternOf(agent: string | undefined): RegExp | undefined {
  const bare = bareName(agent);
  if (bare === REVIEWER_AGENT) {
    return REVIEWER_OUTPUT;
  }
  return bare === HEALER_AGENT ? HEALER_REVIEW_OUTPUT : undefined;
}

/**
 * The words without the one `CONFIGURATION=<name>` that leads them, or that follows the output file of a listing,
 * when `<name>` is a configuration of the suite (`<suiteDir>/configurations/<name>.json`); undefined for another name
 * or a second assignment, so a command chooses only which of the suite's configurations it runs with.
 */
function withoutConfiguration(tokens: readonly string[], config: SuiteConfig): readonly string[] | undefined {
  const index = tokens[0]?.startsWith(OUTPUT_VARIABLE) === true ? 1 : 0;
  const word = tokens[index] ?? "";
  if (!word.startsWith(CONFIGURATION_VARIABLE)) {
    return tokens;
  }
  const rest = [...tokens.slice(0, index), ...tokens.slice(index + 1)];
  const known = config?.configurations?.includes(word.slice(CONFIGURATION_VARIABLE.length)) === true;
  return known && rest[index]?.startsWith(CONFIGURATION_VARIABLE) !== true ? rest : undefined;
}

/**
 * The words without the output file that leads a listing, when the agent may write it: `review-list.<project>.json`,
 * or `review-list.<project>.<configuration>.json` only when `configuration` is the one the command names, so a run
 * record keeps one listing per project and configuration and never names a configuration the listing did not use.
 */
function withoutOutputAssignment(
  tokens: readonly string[],
  agent: string | undefined,
  configuration: string | undefined,
): readonly string[] | undefined {
  const [first = ""] = tokens;
  if (!first.startsWith(OUTPUT_VARIABLE)) {
    return tokens;
  }
  const match = outputPatternOf(agent)?.exec(first);
  const named = match?.groups?.["configuration"];
  return match !== null && match !== undefined && (named === undefined || named === configuration)
    ? tokens.slice(1)
    : undefined;
}

/** The configuration a command names with `CONFIGURATION=<name>`, once {@link withoutConfiguration} accepted it. */
function configurationOf(words: readonly string[], tokens: readonly string[]): string | undefined {
  return words.length === tokens.length
    ? undefined
    : words.find((word) => word.startsWith(CONFIGURATION_VARIABLE))?.slice(CONFIGURATION_VARIABLE.length);
}

/**
 * True only for a single plain command on the allowlist: `<launcher> playwright test --config=<suiteDir> --list
 * --reporter=json|list|null …` (`--repeat-each=<1-2 digits>` allowed there, so a reviewer can list a series; the
 * config flag exactly as `config` holds it, none for a suite at the repository root, and no path to a `.env` file),
 * `git diff|log|show|status …`, `node .claude/checks/<module>.mts …` (`test-shape` and `test-duration` only with
 * repository paths and a project name, as 1+ and 2-3 arguments); `vc-qa-judge` also has `judge-verdict` and
 * `prove-fails`, and `vc-qa-explorer` has `introspect` (`graphql` or `rest`) and `probe` (one `.qa/probes/<slug>.graphql|get`
 * file), and every guarded agent has the project's own read-only scripts, `node <path> <words>` for each path of
 * `readOnlyScripts` in the facts. The launcher is the suite's (`toolLauncher`): `npx --no`, optionally then `--` (npm 12 needs it before a
 * tool whose next word is a flag), or `npm exec --prefix <suiteDir> --no --` for a suite that is its own npm project,
 * so npm never fetches a package. Only `vc-qa-reviewer` may lead the listing with
 * `PLAYWRIGHT_JSON_OUTPUT_FILE=.qa/runs/<contract-name>/review-list.<project>.json`, `<contract-name>` not starting
 * with `heal-`, and `vc-qa-healer` only with the directory `heal-<slug>`; the file is
 * `review-list.<project>.<configuration>.json` only in a command that names that configuration. Any of these may be led, or the listing's
 * output file followed, by one `CONFIGURATION=<name>` that names a configuration of the suite
 * (`<suiteDir>/configurations/<name>.json`). No chaining, substitution, redirection, quoting, globbing or variable
 * expansion.
 *
 * @param config the suite's launcher and Playwright config arguments; undefined blocks every Playwright command.
 */
export function isReadOnlyCommand(command: string, agent: string | undefined, config: SuiteConfig): boolean {
  const text = command.trim();
  if (text === "") {
    return false;
  }
  const words = text.split(" ");
  if (!words.every((token) => TOKEN.test(token))) {
    return false;
  }
  const tokens = withoutConfiguration(words, config);
  if (tokens === undefined) {
    return false;
  }
  const bare = withoutOutputAssignment(tokens, agent, configurationOf(words, tokens));
  if (bare === undefined) {
    return false;
  }
  if (bare !== tokens) {
    return isPlaywrightList(bare, config);
  }
  if (tokens[0] === "git") {
    return isGitRead(tokens);
  }
  if (tokens[0] === NPX || tokens[0] === NPM) {
    return isPlaywrightList(tokens, config);
  }
  return isQaModule(tokens, agent) || isProjectScript(tokens, config);
}

function isRepoPath(token: string): boolean {
  return (
    PLAYWRIGHT_PATH.test(token) &&
    !token.startsWith("-") &&
    !token.startsWith("/") &&
    !DRIVE_PATH.test(token) &&
    !token.split("/").includes("..") &&
    !namesEnvFile(token)
  );
}

function isHealerPlaywright(tokens: readonly string[], config: SuiteConfig): boolean {
  const [tool, subcommand, ...rest] = toolArgs(tokens, config) ?? [];
  if (tool !== "playwright" || subcommand !== "test" || !hasSuiteConfig(rest, config)) {
    return false;
  }
  let reporters = 0;
  for (let index = 0; index < rest.length; index += 1) {
    const token = rest[index] ?? "";
    if (isConfigFlag(token)) {
    } else if (token === "-g") {
      index += 1;
      if (!GREP_VALUE.test(rest[index] ?? "")) {
        return false;
      }
    } else if (token === "--list") {
    } else if (token.startsWith("--reporter=")) {
      reporters += 1;
      if (reporters > 1 || !HEALER_REPORTER.test(token)) {
        return false;
      }
    } else if (token.startsWith("-")) {
      if (!HEALER_PLAYWRIGHT_FLAGS.some((flag) => flag.test(token))) {
        return false;
      }
    } else if (!isRepoPath(token)) {
      return false;
    }
  }
  return true;
}

function isTypecheck(args: readonly string[], config: SuiteConfig): boolean {
  if (args.length === 1) {
    return args[0] === NO_EMIT;
  }
  const suiteDir = config?.config[0]?.slice(CONFIG_PREFIX.length);
  return suiteDir !== undefined && args.length === 3 && args[0] === "-p" && args[1] === suiteDir && args[2] === NO_EMIT;
}

/**
 * True only for a single plain command the healer may run besides the read-only ones, each tool started with the
 * suite's launcher as {@link isReadOnlyCommand} takes it: `playwright test --config=<suiteDir>` (the config flag
 * exactly as `config` holds it) on repository paths with `--project`,
 * `--repeat-each`, `--retries=0`, `--reporter=list|json|null`, `--grep` or `-g` and `--list`, optionally led by
 * `PLAYWRIGHT_JSON_OUTPUT_FILE=.qa/runs/heal-<slug>/<name>.json`; `node .claude/checks/expectation-guard.mts
 * --snapshot|--base=<sha>`; `tsc --noEmit` and, for a suite in a directory, `tsc -p <suiteDir> --noEmit`; `biome
 * check <paths>` with no flag. No path names a `.env` file. Nothing that fetches a package,
 * writes to git, updates snapshots, picks another config or an output directory, and not the main session's
 * `--repo-fingerprint`.
 */
export function isHealerCommand(command: string, config: SuiteConfig): boolean {
  const text = command.trim();
  const words = text.split(" ");
  if (text === "" || !words.every((token) => TOKEN.test(token))) {
    return false;
  }
  const tokens = withoutConfiguration(words, config);
  if (tokens === undefined) {
    return false;
  }
  const [first = "", second, third, ...rest] = tokens;
  if (first.startsWith(OUTPUT_VARIABLE)) {
    return HEAL_JSON_OUTPUT.test(first) && isHealerPlaywright(tokens.slice(1), config);
  }
  if (first === "node") {
    return (
      second === GUARD_PATH &&
      rest.length === 0 &&
      third !== undefined &&
      (third === "--snapshot" || GUARD_BASE.test(third))
    );
  }
  const [tool, subcommand, ...args] = toolArgs(tokens, config) ?? [];
  if (tool === "playwright") {
    return isHealerPlaywright(tokens, config);
  }
  if (tool === "tsc") {
    return isTypecheck([subcommand ?? "", ...args], config);
  }
  if (tool === "biome") {
    return subcommand === "check" && args.length > 0 && args.every(isRepoPath);
  }
  return false;
}

export function isReadOnlyAgent(name: string | undefined): boolean {
  const bare = bareName(name);
  return READ_ONLY_AGENTS.some((agent) => agent === bare);
}

function realPathOf(path: string): string | undefined {
  let existing = path;
  while (!exists(existing)) {
    const parent = dirname(existing);
    if (parent === existing) {
      return undefined;
    }
    existing = parent;
  }
  try {
    return join(realpathSync(existing), relative(existing, path));
  } catch {
    return undefined;
  }
}

function exists(path: string): boolean {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
}

function hasShortName(path: string): boolean {
  return path.split(PATH_SEPARATORS).some((segment) => SHORT_NAME_SEGMENT.test(segment));
}

function pathInside(projectDir: string, dir: string, file: string): string[] | undefined {
  const requested = resolve(projectDir, file);
  const area = realPathOf(resolve(projectDir, dir));
  const target = realPathOf(requested);
  if (area === undefined || target === undefined || hasShortName(relative(projectDir, requested))) {
    return undefined;
  }
  const path = relative(area, target);
  if (path === "" || path.startsWith("..") || isAbsolute(path) || hasShortName(path)) {
    return undefined;
  }
  return path.split(PATH_SEPARATORS);
}

function isReportFile(segments: readonly string[]): boolean {
  return segments.length === 1 && REPORT_FILE.test(segments[0] ?? "");
}

function isCoverageFile(segments: readonly string[]): boolean {
  return segments.length === 1 && COVERAGE_FILE.test(segments[0] ?? "");
}

function isJudgeFile(segments: readonly string[]): boolean {
  return segments.length >= 2 && JUDGE_FILE.test(segments.at(-1) ?? "") && !segments.some((name) => name.includes(":"));
}

type WriteRule = { dir: string; allows: (segments: readonly string[]) => boolean; shown: string };

function isProbeFile(segments: readonly string[]): boolean {
  return segments.length === 1 && PROBE_NAME.test(segments[0] ?? "");
}

function plannerPathsOf(projectDir: string): readonly string[] {
  try {
    return readProjectFactsIn(projectDir).plannerPaths ?? [];
  } catch {
    return [];
  }
}

function isDirectoryAt(path: string): boolean {
  return exists(path) && lstatSync(path).isDirectory();
}

/**
 * The rule of one `plannerPaths` entry, as `crossCheck` of the facts accepts it: for a directory (one that exists, or
 * an entry that ends with `/`), every file inside it whose path is clean (no git, `.claude`, `.env` or short name) and
 * that is no spec or test file, once the directory exists; for a file, that file alone, which the planner may create
 * when its directory exists; for a file pattern (`docs/*-preconditions.md`), each clean file directly in its existing
 * directory whose name the pattern matches and that is no spec or test file. A directory that does not exist allows
 * nothing.
 */
function plannerPathRule(projectDir: string, entry: string): WriteRule {
  const path = entry.replace(/\/+$/, "");
  const pattern = plannerNamePattern(path);
  if (pattern !== undefined) {
    const directory = dirname(path);
    const directoryExists = isDirectoryAt(join(projectDir, directory));
    return {
      dir: directory,
      allows: (segments) =>
        directoryExists &&
        segments.length === 1 &&
        pattern.test(segments[0] ?? "") &&
        cleanHealerSegments(segments) !== undefined &&
        !TEST_FILE.test((segments[0] ?? "").toLowerCase()),
      shown: directoryExists ? path : `${path} (once its directory ${directory}/ exists)`,
    };
  }
  const isDirectory = isDirectoryAt(join(projectDir, path));
  if (entry.endsWith("/") || isDirectory) {
    return {
      dir: path,
      allows: (segments) =>
        isDirectory &&
        cleanHealerSegments(segments) !== undefined &&
        !TEST_FILE.test((segments.at(-1) ?? "").toLowerCase()),
      shown: isDirectory ? `${path}/ (no spec or test file)` : `${path}/ (once it exists)`,
    };
  }
  const name = basename(path);
  const parentExists = isDirectoryAt(join(projectDir, dirname(path)));
  return {
    dir: dirname(path),
    allows: (segments) => parentExists && segments.length === 1 && segments[0] === name,
    shown: parentExists ? path : `${path} (once its directory ${dirname(path)}/ exists)`,
  };
}

function writeRulesOf(agent: string, projectDir: string): WriteRule[] {
  const bare = bareName(agent);
  if (bare === JUDGE_AGENT) {
    return [
      {
        dir: JUDGE_WRITE_DIR,
        allows: isJudgeFile,
        shown: `.json files under ${JUDGE_WRITE_DIR}/<contract-name>/`,
      },
    ];
  }
  if (bare === EXPLORER_AGENT) {
    return [
      { dir: EXPLORER_WRITE_DIR, allows: isReportFile, shown: `${EXPLORER_WRITE_DIR}/explore-<slug>.md` },
      { dir: PROBE_DIR, allows: isProbeFile, shown: `${PROBE_DIR}/<slug>.graphql|get` },
    ];
  }
  if (bare === COVERAGE_AGENT) {
    return [
      {
        dir: EXPLORER_WRITE_DIR,
        allows: isCoverageFile,
        shown: `${EXPLORER_WRITE_DIR}/coverage-<yyyy-mm-dd>[-<slug>].md`,
      },
    ];
  }
  if (bare === PLANNER_AGENT) {
    return [
      {
        dir: CONTRACT_DIR,
        allows: (segments) => segments.length === 1 && CONTRACT_NAME.test(segments[0] ?? ""),
        shown: `${CONTRACT_DIR}/<ticket-key-or-slug>.md`,
      },
      ...plannerPathsOf(projectDir).map((entry) => plannerPathRule(projectDir, entry)),
    ];
  }
  return [];
}

/**
 * The code host and tracker reads the facts allow the planner over the `cli` route, and nothing for a host they do not
 * declare: `gh pr view|diff|list` for `codeHost.kind` `github`; `az repos` reads for `azure-repos`;
 * `az boards work-item show` for `tracker.kind` `azure-boards`; and `az devops invoke` with GET only, also for a wiki of
 * the same organization, for either Azure DevOps service. Each needs `cli` in its routes.
 *
 * @param facts - The tracker and the code host of the project facts.
 * @returns The reads, in that order.
 */
export function hostReadsOf(facts: Pick<ProjectFacts, "tracker" | "codeHost">): HostRead[] {
  const { codeHost, tracker } = facts;
  const github = codeHost?.kind === "github" && codeHost.routes.includes(CLI_ROUTE);
  const repos = codeHost?.kind === "azure-repos" && codeHost.routes.includes(CLI_ROUTE);
  const boards = tracker?.kind === "azure-boards" && tracker.routes.includes(CLI_ROUTE);
  return [
    ...(github ? [GITHUB_PR_READ] : []),
    ...(repos ? [AZURE_REPOS_READ] : []),
    ...(boards ? [AZURE_BOARDS_READ] : []),
    ...(repos || boards ? [AZURE_DEVOPS_INVOKE] : []),
  ];
}

/**
 * True for a single command that one of the reads allows: no other command chained to it and no option that writes or
 * opens a browser.
 *
 * @param command - The command of a Bash call.
 * @param reads - The reads the facts allow, from {@link hostReadsOf}.
 */
export function isHostRead(command: string, reads: readonly HostRead[]): boolean {
  const text = command.trim();
  return reads.some((rule) => rule.read.test(text) && !rule.forbidden.test(text));
}

function hostReadsIn(projectDir: string): HostRead[] {
  try {
    return hostReadsOf(readProjectFactsIn(projectDir));
  } catch {
    return [];
  }
}

function hostReadsShown(reads: readonly HostRead[]): string {
  return reads.length === 0
    ? "no code host or tracker command (no codeHost or tracker of the facts has the cli route of a kind the kit reads), "
    : `${reads.map((rule) => rule.shown).join(", ")}, `;
}

function plannerBlockReason(agent: string, tool: unknown, toolInput: unknown, projectDir: string): string | undefined {
  if (tool !== undefined && typeof tool !== "string") {
    return `${agent} is restricted and its tool could not be identified; blocked`;
  }
  if (tool === "Write" || tool === "Edit" || tool === "MultiEdit") {
    return writeBlockReason(agent, toolInput, projectDir);
  }
  if (tool === "NotebookEdit" || tool === "PowerShell") {
    return `${agent} may not use ${tool}; blocked`;
  }
  if (typeof tool === "string" && tool.startsWith("mcp__")) {
    return isTrackerRead(tool, projectDir) ? undefined : browserBlockReason(agent, tool, toolInput, projectDir);
  }
  if (tool !== undefined && tool !== "Bash") {
    return undefined;
  }
  const command = isRecord(toolInput) ? toolInput["command"] : undefined;
  const config = suiteConfigOf(projectDir);
  const reads = hostReadsIn(projectDir);
  if (typeof command === "string" && (isReadOnlyCommand(command, agent, config) || isHostRead(command, reads))) {
    return undefined;
  }
  const shown = JSON.stringify(typeof command === "string" ? command.slice(0, MAX_SHOWN_COMMAND) : null);
  return `${agent} plans and never runs tests, a seed, a probe or a request that changes the stand (what only a run can tell is an assumed: line or an observed: pending oracle for the explorer); it may run only git diff|log|show|status, ${playwrightShown(config)} --list [--no-deps] --reporter=json|list|null, node ${CHECKS_DIR}/<module>.mts, ${scriptsShown(config)}${hostReadsShown(reads)}one command per call, never on a .env file; blocked: ${shown}`;
}

function writeBlockReason(agent: string, toolInput: unknown, projectDir: string): string | undefined {
  const rules = writeRulesOf(agent, projectDir);
  if (rules.length === 0) {
    return `${agent} is read-only and may not write files; blocked`;
  }
  const file = isRecord(toolInput) ? toolInput["file_path"] : undefined;
  const allowed =
    typeof file === "string" &&
    file !== "" &&
    rules.some((rule) => {
      const segments = pathInside(projectDir, rule.dir, file);
      return segments !== undefined && rule.allows(segments);
    });
  if (allowed) {
    const content = isRecord(toolInput) ? toolInput["content"] : undefined;
    return bareName(agent) === EXPLORER_AGENT && typeof content === "string" && CREDENTIAL_SHAPE.test(content)
      ? `${agent} may not write a token, password or Bearer header into a report; blocked`
      : undefined;
  }
  const shown = JSON.stringify(typeof file === "string" ? file.slice(0, MAX_SHOWN_COMMAND) : null);
  return `${agent} may write only ${rules.map((rule) => rule.shown).join(" and ")}; blocked: ${shown}`;
}

function cleanHealerSegments(segments: readonly string[] | undefined): readonly string[] | undefined {
  const bad = segments?.some((name) => {
    const lower = name.toLowerCase();
    const windowsName = lower.replace(WINDOWS_TRAILING, "");
    return (
      name.includes(":") ||
      lower.startsWith(".git") ||
      windowsName === ".claude" ||
      ENV_FILE_NAME.test(windowsName) ||
      /~\d/.test(name)
    );
  });
  return bad === false ? segments : undefined;
}

function healerPathsOf(projectDir: string): readonly string[] | undefined {
  try {
    return readProjectFactsIn(projectDir).healerPaths;
  } catch {
    return undefined;
  }
}

function suiteConfigOf(projectDir: string): SuiteConfig {
  try {
    const { suiteDir, readOnlyScripts } = readProjectFactsIn(projectDir);
    return {
      launcher: toolLauncher(suitePackageDir(projectDir, suiteDir)),
      config: playwrightConfigArgs(suiteDir),
      configurations: suiteConfigurations(projectDir, suiteDir),
      scripts: readOnlyScripts ?? [],
    };
  } catch {
    return undefined;
  }
}

function scriptsShown(config: SuiteConfig): string {
  const scripts = config?.scripts ?? [];
  return scripts.length === 0
    ? "the project's read-only scripts (none: readOnlyScripts of the facts lists none), "
    : `node ${scripts.join("|")} <words>, `;
}

function launcherShown(config: SuiteConfig): string {
  return (config?.launcher ?? [NPX, NPX_NO_INSTALL]).join(" ");
}

function playwrightShown(config: SuiteConfig): string {
  return config === undefined
    ? `npx --no playwright test (not now: ${PROJECT_FACTS_PATH} could not be read)`
    : [launcherShown(config), "playwright test", ...config.config].join(" ");
}

function typecheckShown(config: SuiteConfig): string {
  const tsc = `${launcherShown(config)} tsc`;
  const suiteDir = config?.config[0]?.slice(CONFIG_PREFIX.length);
  return suiteDir === undefined ? `${tsc} ${NO_EMIT}` : `${tsc} ${NO_EMIT}, ${tsc} -p ${suiteDir} ${NO_EMIT}`;
}

function healerMayWrite(file: string, projectDir: string, healerPaths: readonly string[]): boolean {
  if (healerPaths.some((dir) => cleanHealerSegments(pathInside(projectDir, dir, file)) !== undefined)) {
    return true;
  }
  const report = cleanHealerSegments(pathInside(projectDir, EXPLORER_WRITE_DIR, file));
  if (report?.length === 1 && HEAL_REPORT.test(report[0] ?? "")) {
    return true;
  }
  const run = cleanHealerSegments(pathInside(projectDir, HEALER_RUN_DIR, file));
  return run !== undefined && run.length >= 2 && HEAL_SLUG.test(run[0] ?? "");
}

/**
 * The directory git runs hooks from (`core.hooksPath`, else `.git/hooks`), resolved by git itself. Outside a repository
 * there is none (`NO_HOOKS_DIR`); a repository whose configuration git cannot read gives undefined, which blocks.
 */
function hooksDirOf(projectDir: string): string | undefined {
  try {
    return execFileSync("git", GIT_HOOKS_DIR_ARGS, {
      cwd: projectDir,
      encoding: "utf8",
      env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" },
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return exists(join(projectDir, GIT_DIR)) ? undefined : NO_HOOKS_DIR;
  }
}

function isInsideHooksDir(file: string, projectDir: string, hooksDir: string): boolean {
  return hooksDir !== NO_HOOKS_DIR && pathInside(projectDir, hooksDir, file) !== undefined;
}

function healerWriteBlockReason(agent: string, toolInput: unknown, projectDir: string): string | undefined {
  const file = isRecord(toolInput) ? toolInput["file_path"] : undefined;
  const shown = JSON.stringify(typeof file === "string" ? file.slice(0, MAX_SHOWN_COMMAND) : null);
  const healerPaths = healerPathsOf(projectDir);
  if (healerPaths === undefined) {
    return `${agent} may not write: ${PROJECT_FACTS_PATH} could not be read; blocked: ${shown}`;
  }
  const hooksDir = hooksDirOf(projectDir);
  if (hooksDir === undefined) {
    return `${agent} may not write: the git hooks directory could not be resolved; blocked: ${shown}`;
  }
  if (typeof file === "string" && file !== "" && isInsideHooksDir(file, projectDir, hooksDir)) {
    return `${agent} may not write into the directory git runs hooks from; blocked: ${shown}`;
  }
  if (typeof file === "string" && file !== "" && healerMayWrite(file, projectDir, healerPaths)) {
    return undefined;
  }
  return `${agent} may write only under its healer paths, ${EXPLORER_WRITE_DIR}/heal-<slug>.md, ${EXPLORER_WRITE_DIR}/flaky.md and ${HEALER_RUN_DIR}/heal-<slug>/; blocked: ${shown}`;
}

const READ_VERBS = new Set([
  "get",
  "search",
  "list",
  "read",
  "fetch",
  "view",
  "query",
  "find",
  "lookup",
  "show",
  "describe",
]);
const TRACKER_ROUTE_MCP = "mcp";

/**
 * Whether the planner may call an MCP tool to read a ticket: a tool of a server other than the browser's, whose name
 * starts with a reading verb (`get_issue`, `get_pull_request`, `searchJiraIssuesUsingJql`), when the facts'
 * `tracker.routes` or `codeHost.routes` has `mcp`. Every other MCP tool, such as one that comments on or moves a
 * ticket or merges a pull request, stays blocked.
 */
function isTrackerRead(tool: string, projectDir: string): boolean {
  if (tool.startsWith(BROWSER_TOOL_PREFIX)) {
    return false;
  }
  const action = tool.split("__").at(-1) ?? "";
  const verb = (action.split(/[_-]|(?=[A-Z])/)[0] ?? "").toLowerCase();
  if (!READ_VERBS.has(verb)) {
    return false;
  }
  try {
    const { tracker, codeHost } = readProjectFactsIn(projectDir);
    return [tracker?.routes, codeHost?.routes].some((routes) => routes?.includes(TRACKER_ROUTE_MCP) === true);
  } catch {
    return false;
  }
}

function healerBlockReason(agent: string, tool: unknown, toolInput: unknown, projectDir: string): string | undefined {
  if (tool !== undefined && typeof tool !== "string") {
    return `${agent} is restricted and its tool could not be identified; blocked`;
  }
  if (tool === "Write" || tool === "Edit" || tool === "MultiEdit") {
    return healerWriteBlockReason(agent, toolInput, projectDir);
  }
  if (tool === "NotebookEdit" || tool === "PowerShell") {
    return `${agent} may not use ${tool}; blocked`;
  }
  if (typeof tool === "string" && tool.startsWith("mcp__")) {
    return browserBlockReason(agent, tool, toolInput, projectDir);
  }
  if (tool !== undefined && tool !== "Bash") {
    return undefined;
  }
  const command = isRecord(toolInput) ? toolInput["command"] : undefined;
  const sharedRun =
    typeof command === "string" && /playwright/i.test(command) ? sharedStandReason(projectDir, command) : undefined;
  if (sharedRun !== undefined) {
    return `${sharedRun}: ${agent} runs no Playwright command here, not even --list, which loads the files it edits; heal on a throwaway stack; blocked`;
  }
  const config = suiteConfigOf(projectDir);
  if (typeof command === "string" && (isReadOnlyCommand(command, agent, config) || isHealerCommand(command, config))) {
    return undefined;
  }
  const shown = JSON.stringify(typeof command === "string" ? command.slice(0, MAX_SHOWN_COMMAND) : null);
  return `${agent} may run only git diff|log|show|status, node ${CHECKS_DIR}/<module>.mts, ${playwrightShown(config)} <specs> with --project, --no-deps, --repeat-each, --retries=0, --reporter, -g and --list, node ${GUARD_PATH} --snapshot|--base=<sha>, ${typecheckShown(config)} and ${launcherShown(config)} biome check <paths>, never on a .env file; blocked: ${shown}`;
}

function isWebUrl(value: unknown): boolean {
  if (typeof value !== "string") {
    return false;
  }
  try {
    return WEB_PROTOCOLS.includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

function isShippedExtractor(script: unknown): boolean {
  return typeof script === "string" && EXTRACTORS.includes(script.trim());
}

function originsOf(projectDir: string, shell: Readonly<Record<string, string | undefined>>): string[] | string {
  try {
    return Object.values(standOrigins(runVariables(projectDir, shell)));
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/**
 * The origins of every stand the suite runs against: the one of the configuration the session runs with (the shell's
 * `CONFIGURATION`, else the suite's `.env`) and the one of each configuration of the suite, read as the suite reads
 * them (`configurations/<name>.json` under `.env.<name>`), because a command chooses its configuration with
 * `CONFIGURATION=<name>` and a browser call names none. A configuration whose origins cannot be read adds none; the
 * reason why the session's cannot is returned when no stand is known at all. Only origins leave this function.
 */
function standOriginList(projectDir: string): string[] | string {
  const session = originsOf(projectDir, process.env);
  let names: string[] = [];
  try {
    names = suiteConfigurations(projectDir, readProjectFactsIn(projectDir).suiteDir);
  } catch {
    names = [];
  }
  const each = names.map((name) => originsOf(projectDir, { ...process.env, CONFIGURATION: name }));
  const origins = [...new Set([session, ...each].flatMap((found) => (typeof found === "string" ? [] : found)))];
  return origins.length === 0 ? session : origins;
}

function signInSecretNames(projectDir: string): string[] {
  try {
    return passwordNames(readProjectFactsIn(projectDir).passwordFor);
  } catch {
    return [];
  }
}

function openBlockReason(agent: string, tool: string, url: unknown, projectDir: string): string | undefined {
  if (!isWebUrl(url)) {
    return `${agent} may open only http or https addresses in ${tool}; blocked`;
  }
  const origins = standOriginList(projectDir);
  if (typeof origins === "string") {
    return `${agent} may open only the stand, whose origins are unknown (${origins}); blocked`;
  }
  const origin = new URL(String(url)).origin;
  return origins.includes(origin)
    ? undefined
    : `${agent} may open only the stand (${origins.join(", ")}), not ${origin}; blocked`;
}

function browserBlockReason(agent: string, tool: string, toolInput: unknown, projectDir: string): string | undefined {
  if (!BROWSER_TOOLS.includes(tool)) {
    return `${agent} is read-only and may not use ${tool}; blocked`;
  }
  if (toolInput !== undefined && toolInput !== null && !isRecord(toolInput)) {
    return `${agent} may call ${tool} only with named arguments; blocked`;
  }
  const input = isRecord(toolInput) ? toolInput : {};
  const name = tool.slice(BROWSER_TOOL_PREFIX.length);
  const extra = Object.keys(input).find((key) => !(BROWSER_TOOL_KEYS[name] ?? []).includes(key));
  if (extra !== undefined) {
    return `${agent} may not pass ${JSON.stringify(extra.slice(0, MAX_SHOWN_COMMAND))} to ${tool}; blocked`;
  }
  if (name === "network_request" && (bareName(agent) !== EXPLORER_AGENT || input["part"] !== RESPONSE_BODY)) {
    return `${agent} may read only part "${RESPONSE_BODY}" of a request in ${tool}, and only as ${EXPLORER_AGENT}; blocked`;
  }
  if (name === "evaluate" && !isShippedExtractor(input["function"])) {
    return `${agent} may run only the shipped page extractor in ${tool}; blocked`;
  }
  if (name === "type" && input["submit"] !== undefined && input["submit"] !== false) {
    const text = input["text"];
    if (typeof text !== "string" || !signInSecretNames(projectDir).includes(text)) {
      return `${agent} may type with submit in ${tool} only a password name from passwordFor, to sign in; blocked`;
    }
  }
  if (name === "navigate" || (name === "tabs" && input["url"] !== undefined)) {
    return openBlockReason(agent, tool, input["url"], projectDir);
  }
  return undefined;
}

const NPM_VALUE = String.raw`(?:"[^"]*"|'[^']*'|[^\s"']\S*)`;
const NPM_SUBCOMMAND = String.raw`(?:test|tst|t|run-script|run|rum|urn)(?:\s|$)`;
const NPM_VALUE_OPTION = String.raw`(?:--prefix|--workspace|-C|-w)(?:=|\s+)${NPM_VALUE}`;
const NPM_FLAG = String.raw`--?(?!(?:prefix|workspace|C|w)(?:[\s=]|$))[A-Za-z][\w-]*(?:=${NPM_VALUE}|\s+(?!-|${NPM_SUBCOMMAND})${NPM_VALUE})?`;
const NPM_OPTIONS = String.raw`(?:\s+(?:${NPM_VALUE_OPTION}|${NPM_FLAG}))*`;
const NPM_RUN = String.raw`\bnpm${NPM_OPTIONS}\s+`;
const NPM_SCRIPT = String.raw`(?:run-script|run|rum|urn)\s+`;
const OTHER_RUNNER = String.raw`\b(?:pnpm|yarn|bun)\b(?:\s+\S+)*?\s+(?:run\s+)?(?:test|seed)[\w:-]*|\bnode\s+--run[= ](?:test|seed)[\w:-]*`;
const TEST_RUN = new RegExp(
  String.raw`\bplaywright\S*(\s+\S+)*?\s+test\b|${NPM_RUN}(?:test|tst|t)\b|${NPM_RUN}${NPM_SCRIPT}(?:test|seed)[\w:-]*|${OTHER_RUNNER}`,
  "i",
);
const SEED_RUN = new RegExp(
  String.raw`--project[= ]seed\b|\bseed\.setup\b|${NPM_RUN}${NPM_SCRIPT}seed|\b(?:pnpm|yarn|bun)\b(?:\s+\S+)*?\s+(?:run\s+)?seed|\bnode\s+--run[= ]\S*seed`,
  "i",
);
const PROJECT_OPTION = /\s--project[= ](?:"([^"]*)"|'([^']*)'|(\S+))/g;
const WRITING_METHOD = String.raw`["']?(?:POST|PUT|PATCH|DELETE)\b`;
const WRITING_REQUESTS = [
  new RegExp(
    String.raw`\b(curl|wget|http|Invoke-WebRequest|Invoke-RestMethod|iwr|irm)\b.*(\s-[A-Za-z]*X\s*${WRITING_METHOD}|\s--request[=\s]\s*${WRITING_METHOD}|\s--method[=\s]\s*${WRITING_METHOD}|\s-Me\w*[:\s]\s*${WRITING_METHOD}|\s(-d|--data[\w-]*|--json|-F|--form|-T|--upload-file|--post-data|--post-file|--body-data|--body-file|-Body|-InFile)\b)`,
    "i",
  ),
  /\b(node|deno|bun|python3?|py)\b.*\s(-e|--eval|-p|--print|-c)\b.*(method\s*[:=]\s*["']?(POST|PUT|PATCH|DELETE)\b|\b(requests|axios|httpx)\.(post|put|patch|delete)\b)/i,
];

function factsCommands(projectDir: string): { seed?: string; unit: string[] } | undefined {
  try {
    const commands = readProjectFactsIn(projectDir).commands;
    const unit = Object.entries(commands.test)
      .filter(([name]) => name === "unit")
      .map(([, command]) => command.trim());
    return commands.seed === undefined ? { unit } : { seed: commands.seed.trim(), unit };
  } catch {
    return undefined;
  }
}

function onlyUnitProjects(text: string): boolean {
  const projects = [...text.matchAll(PROJECT_OPTION)].map((match) => match[1] ?? match[2] ?? match[3]);
  return projects.length > 0 && projects.every((project) => project === "unit");
}

const NPM_SCRIPT_ONLY = new RegExp(String.raw`^\s*${NPM_RUN}${NPM_SCRIPT}([\w:.-]+)\s*$`, "i");

/** The npm script a command runs when it is nothing more: `npm [options] run <script>`, with no argument after it. */
function npmScriptOf(text: string): string | undefined {
  return NPM_SCRIPT_ONLY.exec(text)?.[1];
}

/**
 * Whether a command runs the facts' unit tests: their command, or their npm script alone, run in the directory that
 * command runs in from the facts' `project` (`runsIn`); or only `unit` projects.
 */
function isUnitRun(text: string, unit: readonly string[], runsIn: string, project: string): boolean {
  const script = npmScriptOf(text);
  return (
    unit.some(
      (command) =>
        (command === text.trim() || (script !== undefined && npmScriptOf(command) === script)) &&
        relative(runDirOf(command, project), runsIn) === "",
    ) || onlyUnitProjects(text)
  );
}

/** A script body that starts only Node's own test runner: `node`, options without a separate value, then `--test`. */
const NODE_TEST_RUNNER = /^node(?:\s+-[\w-]+(?:=\S*)?)*\s+--test(?=\s|$)/;
/** What lets a script body run more than one command or another one's output: a chain, a pipe, a redirection, `$(`. */
const SHELL_COMPOSITION = /[;&|`<>\n]|\$\(/;
/** A Node option that loads code or variables before the tests, in either form (`--import x`, `--import=x`). */
const NODE_PRELOAD =
  /(?:^|\s)(?:--import|--require|-r|--loader|--experimental-loader|--env-file(?:-if-exists)?)(?:[=\s]|$)/;

/**
 * Whether a command is one npm script alone (`npm [options] run <script>`, nothing after it) whose body, in the
 * `package.json` of the directory it runs in (`runsIn`), starts Node's own test runner and nothing else: the tests of
 * the repository's scripts, such as a `test:scripts` of `node --test scripts/*.test.mjs`, which reach no stand. A
 * script the guard cannot read, whose body is anything more or preloads code, or that has a `pre` or `post` script npm
 * would run with it, is not.
 */
function runsNodeTestsOnly(text: string, runsIn: string): boolean {
  const script = npmScriptOf(text);
  if (script === undefined) {
    return false;
  }
  let manifest: unknown;
  try {
    manifest = JSON.parse(readFileSync(join(runsIn, "package.json"), "utf8"));
  } catch {
    return false;
  }
  const scripts = isRecord(manifest) ? manifest["scripts"] : undefined;
  if (!isRecord(scripts) || Object.hasOwn(scripts, `pre${script}`) || Object.hasOwn(scripts, `post${script}`)) {
    return false;
  }
  const body = scripts[script];
  return (
    typeof body === "string" &&
    !SHELL_COMPOSITION.test(body) &&
    !NODE_PRELOAD.test(body) &&
    NODE_TEST_RUNNER.test(body.trim())
  );
}

const DIRECTORY_CHANGE =
  /^\s*(?:cd|chdir|pushd|Push-Location|Set-Location|sl)(?:\s+-(?:Literal)?Path)?\s+(?:"([^"]*)"|'([^']*)'|(\S+))\s*$/i;
const UNFOLLOWED_DIRECTORY_CHANGE =
  /^\s*(?:[({!]\s*|(?:if|then|else|elif|do|while|until)\s+)*(?:cd|chdir|pushd|popd|Push-Location|Pop-Location|Set-Location|sl)\b(.*)$/i;
const NAMED_DIRECTORY = /(?:^|\s)(?!-|\d*[<>&])(?:"([^"]*)"|'([^']*)'|([^\s"'<>&|;)}]+))/;
const PACKAGE_DIRECTORY =
  /\b(?:npm|pnpm|yarn)\b.*?\s(?:--prefix|--dir|--cwd|-C)(?:=|\s+)(?:"([^"]*)"|'([^']*)'|([^\s"']\S*))/i;
const WORKSPACE = /\bnpm\b.*?\s(?:--workspace|-w)(?:=|\s+)(?:"([^"]*)"|'([^']*)'|([^\s"']\S*))/i;
const PLAYWRIGHT_CONFIG = /\bplaywright\b.*?\s(?:--config|-c)(?:=|\s+)(?:"([^"]*)"|'([^']*)'|([^\s"']\S*))/gi;
const GIT_BASH_DRIVE = /^\/([A-Za-z])(?=\/|$)/;
const PREVIOUS_DIRECTORY = "-";

/** A directory a shell names, from `from`: `~` is the home directory and, on Windows, `/c/...` of Git Bash is `C:/...`. */
function shellPath(path: string, from: string): string {
  const home = path === "~" || path.startsWith("~/") ? `${homedir()}${path.slice(1)}` : path;
  const native = process.platform === "win32" ? home.replace(GIT_BASH_DRIVE, (_, drive: string) => `${drive}:`) : home;
  return resolve(from, native);
}

/** The nearest directory at or above `dir` that holds the project facts, else `fallback`. */
function factsDirOf(dir: string, fallback: string): string {
  for (let current = dir; ; current = dirname(current)) {
    if (exists(join(current, PROJECT_FACTS_PATH))) {
      return current;
    }
    if (dirname(current) === current) {
      return fallback;
    }
  }
}

/** The package directory an npm, pnpm or yarn command runs in: its `--prefix`, `--dir`, `--cwd` or `-C` from `dir`, else `dir`. */
function packageDirOf(text: string, dir: string): string {
  const prefix = PACKAGE_DIRECTORY.exec(text);
  const packageDir = prefix === null ? undefined : (prefix[1] ?? prefix[2] ?? prefix[3]);
  return packageDir === undefined ? dir : shellPath(packageDir, dir);
}

/** The directory a command runs its script in from `dir`: npm's `--workspace` in its package directory, else that. */
function runDirOf(text: string, dir: string): string {
  const packageDir = packageDirOf(text, dir);
  const workspace = WORKSPACE.exec(text);
  const path = workspace === null ? undefined : (workspace[1] ?? workspace[2] ?? workspace[3]);
  return path === undefined ? packageDir : shellPath(path, packageDir);
}

/** The Playwright configs a command names with `--config` or `-c`, from the directory it runs in. */
function configsOf(text: string, runsIn: string): string[] {
  return [...text.matchAll(PLAYWRIGHT_CONFIG)].map((match) =>
    shellPath(match[1] ?? match[2] ?? match[3] ?? "", runsIn),
  );
}

/**
 * Each command of a chain with a project it may run in, one entry per project: the one whose facts are nearest to its
 * directory, which starts at the shell's (`cwd`), moves with `cd`, `pushd`, `Push-Location` or `Set-Location` and, for
 * one npm, pnpm or yarn command, with its `--prefix`, `--dir`, `--cwd` or `-C`; and the project of each `--workspace`
 * or Playwright `--config` it names. A change the guard cannot follow (`popd`, `Pop-Location`, `cd -`, `cd` alone, a
 * change with options, a redirection, in a subshell, a group or a condition, or one that a single `&` sends to the
 * background) leaves every directory the chain has been in, and the one it names, as candidates, the shell's and the
 * session's included, and the rest of its own segment is judged in all of them. A directory under no project's facts
 * keeps the session's project.
 */
function commandsWithProject(
  command: string,
  start: string,
  projectDir: string,
): { text: string; project: string; runsIn: string }[] {
  const found: { text: string; project: string; runsIn: string }[] = [];
  const visited = new Set([start, projectDir]);
  let dirs = [start];
  for (const text of command.split(/\s*(?:;|&&|\|\||\||\r?\n|`|\$\()\s*/).filter((part) => part.trim() !== "")) {
    const change = DIRECTORY_CHANGE.exec(text);
    const target = change === null ? undefined : (change[1] ?? change[2] ?? change[3] ?? "");
    if (target !== undefined && target !== PREVIOUS_DIRECTORY) {
      dirs = [...new Set(dirs.map((dir) => shellPath(target, dir)))];
      for (const dir of dirs) {
        visited.add(dir);
      }
      continue;
    }
    const unfollowed = UNFOLLOWED_DIRECTORY_CHANGE.exec(text);
    if (unfollowed !== null) {
      const named = NAMED_DIRECTORY.exec(unfollowed[1] ?? "");
      const path = named === null ? undefined : (named[1] ?? named[2] ?? named[3]);
      const into = path === undefined || path === PREVIOUS_DIRECTORY ? [] : dirs.map((dir) => shellPath(path, dir));
      for (const dir of into) {
        visited.add(dir);
      }
      dirs = [...visited];
    }
    for (const dir of dirs) {
      const runsIn = runDirOf(text, dir);
      const paths = [packageDirOf(text, dir), runsIn, ...configsOf(text, runsIn)];
      const projects = new Set(paths.map((path) => factsDirOf(path, projectDir)));
      for (const project of projects) {
        found.push({ text, project, runsIn });
      }
    }
  }
  return found;
}

const SHARED = "the stand is shared (STAND_MODE=shared)";
const UNKNOWN_MODE =
  "the stand may be shared: the run's variables cannot be read, so STAND_MODE is unknown (node .claude/checks/stand.mts says why)";
const CONFIGURATION_ON_COMMAND =
  /(?:^|[\s;&|(])(?:[$]env:CONFIGURATION\s*=(?!=)\s*|CONFIGURATION=(?!=))(?:"([^"]*)"|'([^']*)'|([^\s;&|)"']+))/gi;
const LIST_FLAG = "--list";
const VALUELESS_FLAGS = new Set([
  "--debug",
  "--fail-on-flaky-tests",
  "--forbid-only",
  "--fully-parallel",
  "--headed",
  "--ignore-snapshots",
  "--last-failed",
  "--list",
  "--no-deps",
  "--pass-with-no-tests",
  "--quiet",
  "--ui",
  "-x",
]);

function standModeReason(projectDir: string, shell: Readonly<Record<string, string | undefined>>): string | undefined {
  try {
    return standMode(runVariables(projectDir, shell)) === "shared" ? SHARED : undefined;
  } catch {
    return UNKNOWN_MODE;
  }
}

/**
 * Why the stand of a command counts as shared: `STAND_MODE=shared` in the run's variables of each configuration that
 * the command names with `CONFIGURATION=` (no space, as a POSIX shell assigns it) or `$env:CONFIGURATION =`, in any
 * case, since a Windows process reads its variables in any case; never `==` or code with spaces around `=`, such as
 * `configuration === "eu"` in a heredoc; else of the configuration the shell names; or
 * variables that cannot be read, such as a suite with configurations that names none, so the guard fails closed.
 */
function sharedStandReason(projectDir: string, command: string): string | undefined {
  const named = [...command.matchAll(CONFIGURATION_ON_COMMAND)].map((match) => match[1] ?? match[2] ?? match[3] ?? "");
  if (named.length === 0) {
    return standModeReason(projectDir, process.env);
  }
  for (const name of named) {
    const reason = standModeReason(projectDir, { ...process.env, CONFIGURATION: name });
    if (reason !== undefined) {
      return reason;
    }
  }
  return undefined;
}

/**
 * Whether a Playwright command lists the tests only: a `--list` that is no option's value, so
 * `--grep-invert --list`, where Playwright reads `--list` as the pattern, runs the tests. Only the flags that
 * take no value let the next word be an option.
 */
function listsOnly(text: string): boolean {
  const words = text
    .trim()
    .split(/\s+/)
    .map((word) => word.replace(/^["']|["']$/g, ""));
  return words.some((word, index) => {
    if (word !== LIST_FLAG) {
      return false;
    }
    const before = words[index - 1] ?? "";
    return !before.startsWith("-") || before.includes("=") || VALUELESS_FLAGS.has(before);
  });
}

/**
 * On a shared stand (`STAND_MODE=shared`, `stand.mts`), the reason to block a shell command that would change it: the
 * seed (`commands.seed`, the `seed` project), a test run other than `--list`, the facts' `commands.test.unit` and an
 * npm script that only starts Node's test runner (`runsNodeTestsOnly`), `prove-fails`, which runs a test, and a web
 * request that sends a body or a writing method. It holds for every caller,
 * the main session included. A best-effort net under the read-only rules, not an allowlist: the restricted agents keep
 * their own.
 *
 * Each command of a chain is judged in the project it runs in, the one whose facts are nearest to its directory: the
 * shell's (`cwd` of the hook input, else `projectDir`), moved by `cd`, `pushd`, `Push-Location` or `Set-Location` and,
 * for one npm, pnpm or yarn command, by its `--prefix`, `--dir`, `--cwd` or `-C`; and in the project of each npm
 * `--workspace` or Playwright `--config` it names. After a change the guard cannot follow (`popd`, `Pop-Location`,
 * `cd -`, `cd` alone, a change with options or a redirection, in a subshell, a group or a condition, or sent to the
 * background with `&`) it is judged in every directory the chain has been in and the one the change names, the shell's
 * and the session's included, and blocked when any of them is shared; the rest of that change's own segment is judged
 * too. A session opened in one repository that runs a command in another gets that repository's stand; a directory
 * under no project's facts keeps `projectDir`'s.
 *
 * The stand mode is read for each configuration that the command names (`CONFIGURATION=<name>` or
 * `$env:CONFIGURATION=`), else for the one that the shell or the suite's `.env` names. When the run's variables cannot
 * be read, such as in a suite with configurations that names none, the stand counts as shared.
 *
 * npm is read with the options it takes before its subcommand, as `npm --prefix <suite>` from a suite with a
 * `suiteDir` runs it, its aliases (`tst`, `run-script`, `rum`, `urn`) and any letter case. `--prefix`, `--workspace`,
 * `-C` and `-w` always take a value, quoted or not, so `npm --prefix test run typecheck` is no test run; any other
 * option takes the next word as its value unless that word is a subcommand, so `npm --loglevel warn test` is one. A
 * run counts as the unit tests only when it is the facts' command, the npm script of that command with nothing after
 * it (`npm run test:unit` in the suite's directory), or every `--project` it names is `unit`.
 */
export function sharedStandBlockReason(input: unknown, projectDir: string = process.cwd()): string | undefined {
  if (!isRecord(input) || (input["tool_name"] !== "Bash" && input["tool_name"] !== "PowerShell")) {
    return undefined;
  }
  const toolInput = input["tool_input"];
  const command = isRecord(toolInput) ? toolInput["command"] : undefined;
  if (typeof command !== "string") {
    return undefined;
  }
  const start = typeof input["cwd"] === "string" && input["cwd"] !== "" ? input["cwd"] : projectDir;
  const shown = JSON.stringify(command.trim().slice(0, MAX_SHOWN_COMMAND));
  // Each command of a chain on its own, so an allowed one never carries another through.
  for (const { text, project, runsIn } of commandsWithProject(command, start, projectDir)) {
    const why = sharedStandReason(project, command);
    if (why === undefined) {
      continue;
    }
    const commands = factsCommands(project);
    const seeds = SEED_RUN.test(text) || (commands?.seed !== undefined && text.includes(commands.seed));
    if (seeds) {
      return `${why}: never seed it; seed a throwaway stack instead; blocked: ${shown}`;
    }
    const unit = isUnitRun(text, commands?.unit ?? [], runsIn, project);
    if (text.includes(PROVE_FAILS_PATH)) {
      return `${why}: prove-fails runs the test; prove it on a throwaway stack; blocked: ${shown}`;
    }
    if (TEST_RUN.test(text) && !listsOnly(text) && !unit && !runsNodeTestsOnly(text, runsIn)) {
      return `${why}: only --list and the unit tests run here; run specs on a throwaway stack; blocked: ${shown}`;
    }
    if (WRITING_REQUESTS.some((pattern) => pattern.test(text))) {
      return `${why}: no request that writes; blocked: ${shown}`;
    }
  }
  return undefined;
}

/**
 * Decides a PreToolUse hook call for the Bash, Write and Playwright browser tools: a one-line reason to block it, or
 * undefined to let it pass. Only the read-only agents are limited; the main session and every other agent pass
 * untouched. A read-only agent's Bash call must be on the allowlist, its Playwright commands with the suite's
 * launcher and config arguments from the project facts (`suiteDir`). Its Write call is allowed for `vc-qa-judge` only as a `.json` file under
 * `.qa/judge/<contract-name>/`, for `vc-qa-explorer` only as `.qa/reports/explore-<slug>.md` or a probe file
 * `.qa/probes/<slug>.graphql|get` and for `vc-qa-coverage` only
 * as `.qa/reports/coverage-<yyyy-mm-dd>[-<slug>].md`, all under the
 * real path of the project directory (a link that leaves it does not count). The other writing tools are blocked, and
 * so is every `mcp__` tool but the fixed list of `mcp__playwright__browser_*` tools: `browser_evaluate` runs only the
 * shipped page extractor, `browser_type` submits only a password name from `passwordFor` (a sign-in),
 * `browser_navigate` and a new tab open only the origins of the suite's stands (`stand.mts`: the configuration the
 * session runs with and every other configuration of the suite),
 * `browser_network_request` is the explorer's only and reads only a response body. The tools that
 * only read pass.
 */
export function hookBlockReason(input: unknown, projectDir: string = process.cwd()): string | undefined {
  if (!isRecord(input)) {
    return undefined;
  }
  const agent = input["agent_type"];
  if (typeof agent === "string" && bareName(agent) === HEALER_AGENT) {
    return healerBlockReason(agent, input["tool_name"], input["tool_input"], projectDir);
  }
  if (typeof agent === "string" && bareName(agent) === PLANNER_AGENT) {
    return plannerBlockReason(agent, input["tool_name"], input["tool_input"], projectDir);
  }
  if (typeof agent !== "string" || !isReadOnlyAgent(agent)) {
    return undefined;
  }
  const tool = input["tool_name"];
  const toolInput = input["tool_input"];
  if (tool === "Write") {
    return writeBlockReason(agent, toolInput, projectDir);
  }
  if (tool !== undefined && typeof tool !== "string") {
    return `${agent} is read-only and its tool could not be identified; blocked`;
  }
  if (WRITING_TOOLS.some((writing) => writing === tool)) {
    return `${agent} is read-only and may not use ${tool}; blocked`;
  }
  if (typeof tool === "string" && tool.startsWith("mcp__")) {
    return browserBlockReason(agent, tool, toolInput, projectDir);
  }
  if (tool !== undefined && tool !== "Bash") {
    return undefined;
  }
  const command = isRecord(toolInput) ? toolInput["command"] : undefined;
  const config = suiteConfigOf(projectDir);
  if (typeof command === "string" && isReadOnlyCommand(command, agent, config)) {
    return undefined;
  }
  const shown = JSON.stringify(typeof command === "string" ? command.slice(0, MAX_SHOWN_COMMAND) : null);
  if (bareName(agent) === JUDGE_AGENT && typeof command === "string" && command.includes(PROVE_FAILS_PATH)) {
    return `${agent} may run prove-fails only as one command, node ${PROVE_FAILS_PATH} <spec> <line> [<title words>] [--project=<name>] [--in=<file> [--test-line=<line>]], with repository-relative paths, each flag at most once, no other --flag and no path or title word naming a .env file or anything under .qa/; blocked: ${shown}`;
  }
  return `${agent} is read-only and may run only git diff|log|show|status, ${playwrightShown(config)} --list [--no-deps] --reporter=json|list|null, ${scriptsShown(config)}and node ${CHECKS_DIR}/<module>.mts, each led by CONFIGURATION=<name> only for a configuration of the suite, never on a .env file; blocked: ${shown}`;
}
