import type { Section } from "./contract-sections.mts";

import { spawnSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";

import {
  AMENDABLE_SECTIONS,
  AMENDMENTS_HEADING,
  APPROVAL,
  APPROVAL_LINE,
  allAmendments,
  amendmentEntries,
  approvedAmendments,
  effectiveContract,
  effectiveSections,
  parseSections,
  restatedSections,
  withoutComments,
} from "./contract-sections.mts";
import {
  findProjectDir,
  PLAYWRIGHT_CLI,
  playwrightConfigArgs,
  readProjectFacts,
  suitePackageDir,
} from "./project-facts.mts";
import { CREDENTIAL_SHAPE } from "./readonly-shell.mts";
import { walkRoot } from "./reconcile-run.mts";
import { contractSeries, sameSpec } from "./run-record.mts";

const CLI_FILE_NAME = "contract.mts";
const APPROVED_FLAG = "--approved";
const IMPLEMENTED_FLAG = "--implemented";
const FLAGS = [APPROVED_FLAG, IMPLEMENTED_FLAG];
const CASES_FILE = "cases.txt";
const CASE_LINE = /^(\S+)\s+(?:→|->)\s+(\S.*)$/;
const SOURCE_KINDS = ["ticket", "doc", "area", "gap"] as const;
const ORACLE_SOURCES = ["ticket", "doc", "schema", "observed"] as const;
const REQUIRED_SECTIONS = [
  "Source",
  "Scope",
  "Out of scope",
  "Existing coverage",
  "Cases",
  "Stand needs",
  "Preconditions",
  "Building blocks",
  "Platform defects",
  "Verification",
] as const;
const CASE_COLUMNS = ["Case", "Technique", "Project", "Data role", "Critical flow", "Parameters", "Oracle"] as const;
const NO_ROLE = "none";
const NOT_CRITICAL = "no";
const LOCAL_STATE = /\.qa\/(?:reports|kb)\/[^\s`'"()<>,;]*/g;
const PATH_END_PUNCTUATION = /[.:!?\]]+$/;
const FILE_NAME = /[^/]\.[A-Za-z0-9]+$/;
const GLOB = /[*?]/;
const STATED_DATE = /\((\d{4}-\d{2}-\d{2})\)/;
const AMENDMENT_FIELDS = ["Cases", "Changes"] as const;
const DROPS_LINE = /^Drops:\s*(.+)$/im;
const TITLE_SEPARATOR = " › ";
const LIST_BUFFER = 256 * 1024 * 1024;
const MAX_REASON = 300;
const APPROVAL_SECTION = "Approval";
const CONFIRMATION = /^(characterization|confirmed by \S.*)$/;
const OBSERVED = "observed:";
const PENDING = /^pending\b/;
const AT_FIRST_RUN = /^at first run\s+\S/;
const FIRST_RUN_LINE = /\(first run\)$/;
const REGEX_SPECIALS = /[.*+?^${}()|[\]\\]/g;
const RECORDED = /^(.*?)\s*\(([^()]*)\)$/;
const ESCAPED_PIPE = /\\\|/g;
const REPORTS_DIR = ".qa/";
const REPORT_PATH = /^\.qa\/reports\/explore-[a-z0-9]+(-[a-z0-9]+)*\.md$/;
const OBSERVED_VALUES = "Observed values";
const NOT_BUILDABLE_SECTION = "Not buildable yet";
const PLATFORM_DEFECTS_SECTION = "Platform defects";
const NOT_BUILDABLE_ENTRY = /^[-*]\s+(\S+?):\s*(.*)$/;
const NOT_BUILDABLE_AMENDMENT = /^Not buildable:\s*(\S+?):\s*(.*)$/i;
const BUILDABLE_AGAIN_AMENDMENT = /^Buildable again:\s*(.*)$/i;
const SINGLE_CASE_ID = /^\S+$/;
const PRECONDITIONS_SECTION = "Preconditions";
const VERIFICATION_SECTION = "Verification";
const TEMPLATE_PLACEHOLDER = /<[a-z][^<>]*>/i;
const MAX_DROPPED_SHOWN = 5;
const GIT_LISTING_MAX_BYTES = 64 * 1024 * 1024;
const NO_PRECONDITIONS = "None";
const PRECONDITION_ENTRY = /^[-*]\s+([^:]+?):\s*(.*)$/;
const PRECONDITION_PART = /;\s*(source|differs):\s*/;
const SEEDED = "seeded ";
// A collection is named as its directory in the dataset (kebab case: organization-memberships), never as its manifest key
// (organizationMemberships), so a contract points at one place.
const PRECONDITION_SOURCES = [
  /^seeded new [a-z0-9]+(-[a-z0-9]+)*$/,
  /^seeded (?!new )[a-z0-9]+(-[a-z0-9]+)*\/\S+$/,
  /^arrange$/,
  /^before the step$/,
  /^by the act$/,
] as const;
const PRECONDITION_SOURCE_NAMES =
  "seeded <collection>/<file>, seeded new <collection> (the collection as its dataset directory, such as organization-memberships), arrange, before the step, by the act";

type CaseRow = { name: string; dataRole: string; oracle: string };

function problem(text: string): string {
  return `contract: ${text}`;
}

function hasText(lines: string[]): boolean {
  return lines.some((line) => line.trim() !== "");
}

/**
 * The files a line names under `.qa/reports/` or `.qa/kb/`. A path ends at whitespace, a backtick, a quote or a
 * bracket, and the sentence's closing punctuation is not part of it. A directory (`.qa/reports/`), a name with no
 * extension and a pattern (`coverage-*.md`) name no file, as in "none exists under `.qa/reports/`".
 */
function localStateFiles(line: string): string[] {
  return [...line.matchAll(LOCAL_STATE)]
    .map((match) => match[0].replace(PATH_END_PUNCTUATION, ""))
    .filter((path) => FILE_NAME.test(path) && !GLOB.test(path));
}

/**
 * A line of `## Source` that names a report or a knowledge snapshot (`.qa/reports/…`, `.qa/kb/…`) must carry the date
 * the planner read it, `(<yyyy-mm-dd>)`, and the file must not have changed after that date (`modifiedOn`, when given).
 */
function checkLocalState(lines: string[], modifiedOn: ((path: string) => string | undefined) | undefined): string[] {
  const problems: string[] = [];
  for (const line of lines) {
    const date = STATED_DATE.exec(line)?.[1];
    for (const path of localStateFiles(line)) {
      const changed = date === undefined ? undefined : modifiedOn?.(path);
      if (date === undefined) {
        problems.push(
          problem(`## Source names ${path} with no date: write (<yyyy-mm-dd>) after it, the day it was read`),
        );
      } else if (changed !== undefined && changed > date) {
        problems.push(
          problem(
            `## Source: ${path} changed on ${changed}, after the ${date} the contract states: read it again and update the date`,
          ),
        );
      }
    }
  }
  return problems;
}

function checkSource(lines: string[], modifiedOn: ((path: string) => string | undefined) | undefined): string[] {
  const first = lines.find((line) => line.trim() !== "")?.trim() ?? "";
  const accepted = SOURCE_KINDS.some((kind) => new RegExp(`^${kind}:\\s*\\S`).test(first));
  return [
    ...(accepted ? [] : [problem("## Source must start with ticket:, doc:, area: or gap:")]),
    ...checkLocalState(lines, modifiedOn),
  ];
}

/** Splits the Oracle cell on `separator` outside double quotes, so a quoted observed value may hold `;`. */
function splitOutsideQuotes(text: string, separator: string): string[] {
  const parts = [""];
  let quoted = false;
  for (const character of text) {
    if (character === '"') {
      quoted = !quoted;
    }
    if (character === separator && !quoted) {
      parts.push("");
    } else {
      parts[parts.length - 1] += character;
    }
  }
  return parts;
}

/** Splits a table row on every `|` that is not escaped as `\|`, the Markdown way to write a pipe in a cell. */
function splitRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/(?<!\\)\|$/, "")
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim());
}

function isSeparator(cells: string[]): boolean {
  return cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function oracleParts(oracle: string): string[] {
  return splitOutsideQuotes(oracle, ";").map((part) => part.trim());
}

function oracleSources(oracle: string): string[] {
  return oracleParts(oracle)
    .map((part) => ORACLE_SOURCES.find((source) => part.trim().startsWith(`${source}:`)))
    .filter((source) => source !== undefined);
}

function isObservedOnly(oracle: string): boolean {
  const sources = oracleSources(oracle);
  return sources.length > 0 && sources.every((source) => source === "observed");
}

function checkCases(
  lines: string[],
  roles: string[] | undefined,
  critical: string[] | undefined,
): { problems: string[]; rows: CaseRow[] } {
  const problems: string[] = [];
  const rows: CaseRow[] = [];
  const tableLines = lines.filter((line) => line.trim().startsWith("|"));
  const header = splitRow(tableLines[0] ?? "");
  const index = new Map(CASE_COLUMNS.map((column) => [column, header.indexOf(column)]));
  for (const column of CASE_COLUMNS) {
    if (index.get(column) === -1) {
      problems.push(problem(`## Cases table has no ${column} column`));
    }
  }
  const body = tableLines
    .slice(1)
    .map(splitRow)
    .filter((cells) => !isSeparator(cells));
  if (body.length === 0) {
    problems.push(problem("## Cases table has no case rows"));
  }
  const cell = (cells: string[], column: (typeof CASE_COLUMNS)[number]): string => cells[index.get(column) ?? -1] ?? "";
  for (const [position, cells] of body.entries()) {
    if (cells.length !== header.length) {
      problems.push(problem(`## Cases row ${position + 1} has ${cells.length} cells, the header has ${header.length}`));
      continue;
    }
    const name = cell(cells, "Case");
    const label = name === "" ? `row ${position + 1}` : `case "${name}"`;
    for (const column of CASE_COLUMNS) {
      if (index.get(column) !== -1 && cell(cells, column) === "") {
        problems.push(problem(`${label} has an empty ${column} cell`));
      }
    }
    const oracle = cell(cells, "Oracle");
    if (
      index.get("Oracle") !== -1 &&
      oracle !== "" &&
      !ORACLE_SOURCES.some((source) => oracle.startsWith(`${source}:`))
    ) {
      problems.push(problem(`${label} oracle must start with ticket:, doc:, schema: or observed:`));
    }
    if ((oracle.match(/"/g) ?? []).length % 2 === 1) {
      problems.push(problem(`${label} oracle has an unbalanced double quote, which hides the parts after it`));
    }
    const dataRole = cell(cells, "Data role");
    for (const role of dataRole.split(",").map((item) => item.trim())) {
      if (roles !== undefined && role !== "" && role !== NO_ROLE && !roles.includes(role)) {
        problems.push(problem(`${label} data role "${role}" is not in the facts roles`));
      }
    }
    const flow = cell(cells, "Critical flow");
    for (const item of flow.split(",").map((value) => value.trim())) {
      if (critical !== undefined && item !== "" && item !== NOT_CRITICAL && !critical.includes(item)) {
        problems.push(
          problem(`${label} critical flow "${item}" is not in the facts critical list (or ${NOT_CRITICAL})`),
        );
      }
    }
    rows.push({ name, dataRole, oracle });
  }
  return { problems, rows };
}

/** The value as the explorer writes it in the report: raw, never quoted, with `\|` unescaped. */
function rawValue(value: string): string {
  const unquoted = value.length >= 2 && value.startsWith('"') && value.endsWith('"') ? value.slice(1, -1) : value;
  return unquoted.replace(ESCAPED_PIPE, "|");
}

function recordedLine(report: string, caseId: string, value: string): string | undefined {
  const recorded = parseSections(report).find((section) => section.heading === OBSERVED_VALUES)?.lines ?? [];
  return recorded.map((line) => line.trim()).find((line) => line.startsWith(`- ${caseId}: ${value} (`));
}

/** True when `text` (a test title) names `caseId` as a whole word: `C-1` is not named by `C-10`. */
export function namesCase(text: string, caseId: string): boolean {
  return new RegExp(`(^|[^\\w-])${caseId.replace(REGEX_SPECIALS, "\\$&")}([^\\w-]|$)`).test(text);
}

type OraclePart = { text: string; splitOnSemicolon: boolean };

/**
 * What an observed part is checked against: the report reader, whether the contract has its approval line, the text
 * of its approved amendment entries, and whether the implementation must be finished (`--implemented`).
 */
type ObservedContext = {
  readReport: ((path: string) => string | undefined) | undefined;
  approved: boolean;
  approvedAmendments: string;
  implemented: boolean;
};

/** The Oracle's parts; a part that starts with no source prefix is joined back to the part before it. */
function sourceParts(oracle: string): OraclePart[] {
  const parts: OraclePart[] = [];
  for (const text of oracleParts(oracle)) {
    const last = parts.at(-1);
    if (last !== undefined && !ORACLE_SOURCES.some((source) => text.startsWith(`${source}:`))) {
      last.text = `${last.text}; ${text}`;
      last.splitOnSemicolon = true;
    } else {
      parts.push({ text, splitOnSemicolon: false });
    }
  }
  return parts;
}

function checkObservedPart(
  label: string,
  caseId: string,
  part: OraclePart,
  context: ObservedContext,
): string | undefined {
  const { readReport, approved, approvedAmendments, implemented } = context;
  const rest = part.text.slice(OBSERVED.length).trim();
  if (part.splitOnSemicolon) {
    return `${label} observed: the value holds an unquoted ;: write the value in double quotes`;
  }
  if (AT_FIRST_RUN.test(rest)) {
    if (implemented) {
      return `${label} observed: at first run is unresolved: the expert has not recorded and pinned its value`;
    }
    return approved ? undefined : `${label} observed: at first run awaits the person's approval (## Approval)`;
  }
  const match = RECORDED.exec(rest);
  const value = match?.[1]?.trim();
  const path = match?.[2]?.trim();
  if (value === undefined || path === undefined || !(path.startsWith(REPORTS_DIR) || path.endsWith(".md"))) {
    return PENDING.test(rest)
      ? `${label} observed: oracle has no recorded value: observe it first, then write observed: <value> (.qa/reports/explore-<slug>-observed.md)`
      : `${label} observed: this contract predates observe-before-approval: re-plan its observed cases (observed: pending <what to observe>)`;
  }
  if (!REPORT_PATH.test(path)) {
    return `${label} observed: report path must be .qa/reports/explore-<slug>[-observed].md, not "${path}"`;
  }
  if (value === "") {
    return `${label} observed: oracle names a report but no value before it`;
  }
  if (CREDENTIAL_SHAPE.test(value)) {
    return `${label} observed: the value looks like a credential (a token, a password field or a Bearer header); never record one`;
  }
  if (readReport === undefined) {
    return undefined;
  }
  const report = readReport(path);
  if (report === undefined) {
    return `${label} observed: oracle names ${path}, which does not exist`;
  }
  const line = recordedLine(report, caseId, rawValue(value));
  if (line === undefined) {
    return `${label} observed: ${path} has no line "- ${caseId}: ${rawValue(value)} (" under ## ${OBSERVED_VALUES}`;
  }
  return FIRST_RUN_LINE.test(line) && !namesCase(approvedAmendments, caseId)
    ? `${label} observed: the first-run value of ${caseId} needs an approved amendment naming it (A-n first-run values: ${caseId} = <value> (<report>))`
    : undefined;
}

function checkObservedValues(rows: CaseRow[], context: ObservedContext): string[] {
  const problems: string[] = [];
  for (const row of rows) {
    const label = row.name === "" ? "a case" : `case "${row.name}"`;
    const caseId = row.name.split(/\s+/)[0] ?? "";
    for (const part of sourceParts(row.oracle).filter((item) => item.text.startsWith(OBSERVED))) {
      const found = checkObservedPart(label, caseId, part, context);
      if (found !== undefined) {
        problems.push(problem(found));
      }
    }
  }
  return problems;
}

function checkObservedOnly(lines: string[] | undefined, rows: CaseRow[]): string[] {
  const observed = rows.filter((row) => row.name !== "" && isObservedOnly(row.oracle));
  if (observed.length === 0) {
    return [];
  }
  if (lines === undefined) {
    return [problem("## Observed only is missing")];
  }
  const problems: string[] = [];
  for (const row of observed) {
    const entry = lines
      .map((line) => line.trim())
      .find((line) => /^[-*]\s/.test(line) && line.slice(2).startsWith(`${row.name}:`));
    if (entry === undefined) {
      problems.push(problem(`## Observed only does not list case "${row.name}"`));
    } else if (!CONFIRMATION.test(entry.slice(2 + row.name.length + 1).trim())) {
      problems.push(
        problem(`## Observed only case "${row.name}" must be marked confirmed by <who> or characterization`),
      );
    }
  }
  return problems;
}

function checkApproval(lines: string[]): string[] {
  const written = lines.map((line) => line.trim()).filter((line) => line !== "");
  return written.length === 1 && APPROVAL_LINE.test(written[0] ?? "")
    ? []
    : [
        problem(
          `## ${APPROVAL_SECTION} must hold one line: Approved: <who>, <date>, optionally ending (relayed: "<the person's words>")`,
        ),
      ];
}

/** The title and text of every amendment entry that carries its approval line, for the first-run values it names. */
function approvedAmendmentText(sections: Section[]): string {
  return approvedAmendments(sections)
    .map((entry) => [entry.title, ...entry.body].join("\n"))
    .join("\n");
}

/** The case ids an approved amendment drops (`Drops: C-04, C-05`): they need no test. */
function droppedCases(sections: Section[]): string[] {
  return approvedAmendments(sections)
    .flatMap((entry) => (DROPS_LINE.exec(entry.body.join("\n"))?.[1] ?? "").split(/[\s,]+/))
    .filter((id) => id !== "");
}

/**
 * One step of a case's not-buildable state, in the order the contract writes it: an entry or a `Not buildable:` line
 * makes the case not buildable yet, a `Buildable again:` line (`lifts`) makes it buildable again.
 */
type NotBuildable = { caseId: string; reason: string; where: string; lifts: boolean };

/**
 * The steps that make cases not buildable yet and buildable again: first the entries `- <case id>: <reason>` of the
 * effective `## Not buildable yet` (approved with the contract or restated), then, amendment by amendment and line by
 * line as written, the `Not buildable: <case id>: <reason>` and `Buildable again: <case id>` lines of approved
 * amendments. A line of the section that is not such an entry is returned with an empty case id, a `Buildable again:`
 * line that does not name one case id with its whole text as the reason.
 */
function notBuildableCases(sections: Section[]): NotBuildable[] {
  const listed = sections
    .filter(({ heading }) => heading === NOT_BUILDABLE_SECTION)
    .flatMap(({ lines }) => lines.map((line) => line.trim()).filter((line) => line !== ""))
    .map((line) => {
      const entry = NOT_BUILDABLE_ENTRY.exec(line);
      return {
        caseId: entry?.[1] ?? "",
        reason: entry?.[2]?.trim() ?? line,
        where: `## ${NOT_BUILDABLE_SECTION}`,
        lifts: false,
      };
    });
  const amended = approvedAmendments(sections).flatMap((entry) =>
    entry.body.flatMap((line): NotBuildable[] => {
      const where = `amendment "${entry.title}"`;
      const added = NOT_BUILDABLE_AMENDMENT.exec(line.trim());
      if (added !== null) {
        return [{ caseId: added[1] ?? "", reason: added[2]?.trim() ?? "", where, lifts: false }];
      }
      const named = BUILDABLE_AGAIN_AMENDMENT.exec(line.trim())?.[1]?.trim();
      if (named === undefined) {
        return [];
      }
      return [{ caseId: SINGLE_CASE_ID.test(named) ? named : "", reason: line.trim(), where, lifts: true }];
    }),
  );
  return [...listed, ...amended];
}

/** The cases not buildable yet once every step is applied in order: a case lifted and not added again is not one. */
function stillNotBuildable(steps: readonly NotBuildable[]): string[] {
  const current = new Set<string>();
  for (const { caseId, lifts } of steps) {
    if (caseId !== "" && lifts) {
      current.delete(caseId);
    } else if (caseId !== "") {
      current.add(caseId);
    }
  }
  return [...current];
}

/**
 * Each case approved as not buildable yet names a case of `## Cases` once, with a reason, and is not also a platform
 * defect: a defect's test runs and fails, an unbuildable case's test is never run. An amendment adds a case with its
 * `Not buildable:` line alone: the effective `## Not buildable yet` (the base's, or an approved `#### Not buildable yet`
 * restatement) never lists a case such a line adds, or the case would be counted twice. A later approved amendment's
 * `Buildable again: <case id>` line makes a case buildable again: it names one case of `## Cases` that is not
 * buildable yet at that point, and not one its own amendment adds. A case lifted so may be added again by a later line.
 */
function checkNotBuildable(sections: Section[], rows: CaseRow[]): string[] {
  const caseIds = rows.map((row) => row.name.split(/\s+/)[0] ?? "");
  const defects = sections
    .filter(({ heading }) => heading === PLATFORM_DEFECTS_SECTION)
    .flatMap(({ lines }) => lines.map((line) => NOT_BUILDABLE_ENTRY.exec(line.trim())?.[1] ?? ""));
  const listed = `## ${NOT_BUILDABLE_SECTION}`;
  const problems: string[] = [];
  const seen = new Map<string, string>();
  for (const { caseId, reason, where, lifts } of notBuildableCases(sections)) {
    const first = seen.get(caseId);
    if (lifts) {
      if (caseId === "") {
        problems.push(problem(`${where} line "${reason}" is not Buildable again: <one case id>`));
      } else if (!caseIds.includes(caseId)) {
        problems.push(problem(`${where} makes ${caseId} buildable again, which is not a case of ## Cases`));
      } else if (first === undefined) {
        problems.push(
          problem(
            `${where} makes ${caseId} buildable again, which is not buildable yet at that point: Buildable again: lifts a case of ${listed} or of an earlier approved amendment's Not buildable: line`,
          ),
        );
      } else if (first === where) {
        problems.push(problem(`${where} both adds ${caseId} as not buildable yet and makes it buildable again`));
      }
      seen.delete(caseId);
      continue;
    }
    if (caseId === "") {
      problems.push(problem(`${where} line "${reason}" is not - <case id>: <why it cannot be built yet>`));
    } else if (!caseIds.includes(caseId)) {
      problems.push(problem(`${where} names ${caseId}, which is not a case of ## Cases`));
    } else if (reason === "") {
      problems.push(problem(`${where} gives ${caseId} no reason: say why it cannot be built yet`));
    } else if (first === listed && where !== listed) {
      problems.push(
        problem(
          `${where} adds ${caseId} with its Not buildable: line, and ${listed} already lists it: an amendment adds a case with that line alone and never lists it in a #### ${NOT_BUILDABLE_SECTION} restatement`,
        ),
      );
    } else if (first !== undefined) {
      problems.push(problem(`${where} names ${caseId} again: a case is not buildable once, for one reason`));
    }
    if (first === undefined) {
      seen.set(caseId, where);
    }
  }
  for (const [caseId, where] of seen) {
    if (caseId !== "" && caseIds.includes(caseId) && defects.includes(caseId)) {
      problems.push(
        problem(`${where} names ${caseId}, which is also under ## ${PLATFORM_DEFECTS_SECTION}: it is one or the other`),
      );
    }
  }
  const section = sections.find(({ heading }) => heading === NOT_BUILDABLE_SECTION);
  if (section !== undefined && !hasText(section.lines)) {
    problems.push(problem(`## ${NOT_BUILDABLE_SECTION} is empty: leave it out when every case can be built`));
  }
  return problems;
}

/** One line of `## Preconditions`: `- <case ids>: <what is needed>; source: <source>; differs: <A ≠ B>`. */
type Precondition = { caseIds: string[]; need: string; source: string | undefined; differs: string | undefined };

function parsePrecondition(line: string): Precondition | undefined {
  const entry = PRECONDITION_ENTRY.exec(line);
  if (entry === null) {
    return undefined;
  }
  const [need = "", ...rest] = (entry[2] ?? "").split(PRECONDITION_PART);
  const parts = new Map<string, string>();
  for (let index = 0; index + 1 < rest.length; index += 2) {
    parts.set(rest[index] ?? "", (rest[index + 1] ?? "").trim());
  }
  return {
    caseIds: (entry[1] ?? "").split(",").map((id) => id.trim()),
    need: need.trim(),
    source: parts.get("source"),
    differs: parts.get("differs"),
  };
}

/**
 * Returns the problem of a precondition's source, or `undefined` when it is valid. The source is one of
 * `seeded <collection>/<file>`, `seeded new <collection>`, `arrange`, `before the step` or `by the act`
 * (`vc-create-dataset`, Step 1).
 *
 * @param source the text after `source:`, or `undefined` when the line has none.
 * @param differs the text after `differs:`, or `undefined` when the line has none.
 */
function sourceProblem(source: string | undefined, differs: string | undefined): string | undefined {
  if (source === undefined || source === "") {
    return "has no source: write ; source: <source>";
  }
  if (!PRECONDITION_SOURCES.some((pattern) => pattern.test(source))) {
    return `source "${source}" must be one of ${PRECONDITION_SOURCE_NAMES}`;
  }
  if (source.startsWith(SEEDED) && (differs === undefined || differs === "")) {
    return "a seeded source needs ; differs: <the values that tell right from wrong>";
  }
  return undefined;
}

/**
 * Each line of `## Preconditions` names cases of `## Cases`, what they need and where it comes from, or the section is
 * the single line `None`.
 */
function checkPreconditions(lines: string[] | undefined, rows: CaseRow[]): string[] {
  const entries = (lines ?? []).map((line) => line.trim()).filter((line) => line !== "");
  if (entries.length === 1 && entries[0] === NO_PRECONDITIONS) {
    return [];
  }
  const caseIds = rows.map((row) => row.name.split(/\s+/)[0] ?? "");
  const where = `## ${PRECONDITIONS_SECTION}`;
  const problems: string[] = [];
  for (const line of entries) {
    const precondition = parsePrecondition(line);
    if (precondition === undefined || precondition.need === "") {
      problems.push(problem(`${where} line "${line}" is not - <case ids>: <what is needed>; source: <source>`));
      continue;
    }
    for (const caseId of precondition.caseIds.filter((id) => !caseIds.includes(id))) {
      problems.push(problem(`${where} names ${caseId}, which is not a case of ## Cases`));
    }
    const invalid = sourceProblem(precondition.source, precondition.differs);
    if (invalid !== undefined) {
      problems.push(problem(`${where} "${precondition.need}": ${invalid}`));
    }
  }
  return problems;
}

/**
 * Each command of `## Verification` can run: none still holds a `<…>` placeholder of the template. Its run command
 * names the spec files, so `--implemented` can find the contract's tests: checked when the contract is written, not
 * first by the judge after the implementation.
 */
function checkVerification(lines: string[] | undefined, markdown: string): string[] {
  const placeholders = (lines ?? [])
    .map((line) => TEMPLATE_PLACEHOLDER.exec(line)?.[0])
    .filter((placeholder) => placeholder !== undefined)
    .map((placeholder) =>
      problem(`## ${VERIFICATION_SECTION} still holds the template's ${placeholder}: write the command it stands for`),
    );
  if (placeholders.length > 0 || lines === undefined || !hasText(lines)) {
    return placeholders;
  }
  return contractSeries(markdown).some((series) => series.specs.length > 0)
    ? []
    : [
        problem(
          `## ${VERIFICATION_SECTION} names no spec file: its run command names each spec file the contract adds or changes (a folder or a --grep does not count), so --implemented can find this contract's tests`,
        ),
      ];
}

/** The spec files the commands of a `## Verification` text run, as {@link contractSeries} reads them. */
function verificationSpecs(lines: readonly string[]): string[] {
  return contractSeries([`## ${VERIFICATION_SECTION}`, ...lines].join("\n")).flatMap((series) => series.specs);
}

/**
 * Refuses only a pending amendment, measured against the effective Verification before it: an approved one was
 * approved as written. A spec file `specExists` answers false for may go.
 */
function checkVerificationKept(sections: Section[], specExists: ((spec: string) => boolean) | undefined): string[] {
  let inForce = verificationSpecs(sections.find(({ heading }) => heading === VERIFICATION_SECTION)?.lines ?? []);
  const problems: string[] = [];
  for (const entry of allAmendments(sections)) {
    const restated = restatedSections(entry)
      .filter(({ heading }) => heading === VERIFICATION_SECTION)
      .at(-1);
    if (restated === undefined) {
      continue;
    }
    const specs = verificationSpecs(restated.lines);
    if (APPROVAL.test(entry.body.join("\n"))) {
      inForce = specs;
      continue;
    }
    const dropped = inForce.filter(
      (before, index) =>
        inForce.findIndex((other) => sameSpec(other, before)) === index &&
        !specs.some((kept) => sameSpec(kept, before)) &&
        (specExists?.(before) ?? true),
    );
    if (dropped.length === 0) {
      continue;
    }
    const shown = dropped.slice(0, MAX_DROPPED_SHOWN).join(", ");
    const more = dropped.length > MAX_DROPPED_SHOWN ? ` and ${dropped.length - MAX_DROPPED_SHOWN} more` : "";
    problems.push(
      problem(
        `amendment "${entry.title}" restates ## ${VERIFICATION_SECTION} without ${shown}${more}, which the ${VERIFICATION_SECTION} before it runs: a restatement holds the whole section, so it keeps every spec file of the contract's tests (only a spec file that no longer exists may go) and adds the amendment's own series`,
      ),
    );
  }
  return problems;
}

function checkAmendments(heading: string, lines: string[]): string[] {
  const { entries, outside } = amendmentEntries(lines);
  const problems: string[] = [];
  if (hasText(outside)) {
    problems.push(problem(`## ${heading} has text outside a ### entry`));
  }
  for (const entry of entries) {
    const body = entry.body.join("\n");
    if (!APPROVAL.test(body)) {
      problems.push(problem(`## ${heading} entry "${entry.title}" has no Approved: <who>, <date> line`));
    }
    for (const field of AMENDMENT_FIELDS) {
      if (!new RegExp(`^${field}:\\s*\\S`, "m").test(body)) {
        problems.push(problem(`## ${heading} entry "${entry.title}" has no ${field}: line naming what it changes`));
      }
    }
    for (const restated of restatedSections(entry)) {
      if (!(AMENDABLE_SECTIONS as readonly string[]).includes(restated.heading)) {
        problems.push(
          problem(
            `## ${heading} entry "${entry.title}" restates ## ${restated.heading}, which an amendment cannot change: it restates one of ${AMENDABLE_SECTIONS.join(", ")}`,
          ),
        );
      }
    }
  }
  return problems;
}

/** A test the suite lists: its spec file, relative to the config's root directory, and its own title. */
export type ListedTest = { file: string; title: string };

/**
 * Every case that is not dropped by an approved amendment has a test: a line `<case id> → <title>` of the run record's
 * `cases.txt` whose title is the own title of a listed test of a spec file the contract's `## Verification` runs. Case
 * ids (`C-01`) repeat from one contract to the next, so a test of another contract's spec never counts. No title there
 * carries a case id.
 */
function checkTestsExist(
  rows: CaseRow[],
  tests: readonly ListedTest[],
  markdown: string,
  dropped: string[],
  cases: string | undefined,
): string[] {
  const specs = contractSeries(markdown).flatMap((series) => series.specs);
  if (specs.length === 0) {
    // checkVerification reports a Verification that names no spec file, with or without --implemented.
    return [];
  }
  const titles = tests.filter((test) => specs.some((spec) => sameSpec(spec, test.file))).map((test) => test.title);
  const caseIds = rows.map((row) => row.name.split(/\s+/)[0] ?? "").filter((caseId) => caseId !== "");
  const problems = titles
    .filter((title) => caseIds.some((caseId) => namesCase(title, caseId)))
    .map((title) =>
      problem(`test "${title}" carries a case id in its title: the case goes into ${CASES_FILE} instead`),
    );
  if (cases === undefined) {
    return [
      ...problems,
      problem(`the run record has no ${CASES_FILE}: write one <case id> → <title> line for each test of the contract`),
    ];
  }
  const covered = new Set<string>();
  for (const line of cases.split(/\r?\n/).map((text) => text.trim())) {
    if (line === "" || line.startsWith("#")) {
      continue;
    }
    const entry = CASE_LINE.exec(line);
    const caseId = entry?.[1] ?? "";
    const title = entry?.[2]?.trim() ?? "";
    if (entry === null) {
      problems.push(problem(`${CASES_FILE} line "${line}" is not <case id> → <title>`));
    } else if (!caseIds.includes(caseId)) {
      problems.push(problem(`${CASES_FILE} names ${caseId}, which is not a case of ## Cases`));
    } else if (!titles.includes(title)) {
      problems.push(
        problem(`${CASES_FILE}: ${caseId} → "${title}" is not a test of the spec files of ## Verification`),
      );
    } else {
      covered.add(caseId);
    }
  }
  for (const caseId of caseIds.filter((id) => !dropped.includes(id) && !covered.has(id))) {
    problems.push(problem(`case ${caseId} has no test: ${CASES_FILE} has no line for it`));
  }
  return problems;
}

/** What the contract is checked against besides its own text; every part is optional and the CLI fills them from disk. */
export type ContractChecks = {
  /** Every data role in the cases table must be one of these (or `none`). */
  roles?: string[];
  /** Every critical flow in the cases table must be one of these (or `no`): the facts' `critical`. */
  critical?: string[];
  /** The text of a report an `observed:` oracle names, or `undefined` when it does not exist: the report must hold the value. */
  readReport?: (path: string) => string | undefined;
  /** The day (`yyyy-mm-dd`) a local file last changed, or `undefined` when it does not exist: for the dates in `## Source`. */
  modifiedOn?: (path: string) => string | undefined;
  /**
   * Whether a spec file that a `## Verification` command names exists. A spec file that does not exist may leave the
   * Verification an amendment restates. Omitted, every spec file counts as existing.
   */
  specExists?: (spec: string) => boolean;
  /** The contract must also carry its `## Approval` line (`check --approved`). */
  requireApproval?: boolean;
  /**
   * No `observed: at first run` part may be left and, when `listedTests` is given, every case has a line of
   * `cases` naming one of them in a spec file of `## Verification` (`check --implemented`).
   */
  requireImplemented?: boolean;
  /** The tests the suite lists (`--list`): spec file and own title, without describe titles. */
  listedTests?: ListedTest[];
  /**
   * The text of the run record's `cases.txt`, one `<case id> → <title>` line per test, or `undefined` when it does not
   * exist.
   */
  cases?: string | undefined;
};

/**
 * Checks the shape of a contract. Only the shape: it does not judge whether the cases are good. `<!-- -->` comments are
 * ignored.
 *
 * @param checks what to check besides the text, see {@link ContractChecks}; omitted, only the shape is checked.
 * @returns one line per problem, empty when the contract is valid.
 */
export function checkContract(markdown: string, checks: ContractChecks = {}): string[] {
  const {
    roles,
    critical,
    readReport,
    modifiedOn,
    specExists,
    requireApproval = false,
    requireImplemented = false,
  } = checks;
  const parsed = parseSections(withoutComments(markdown));
  const effective = effectiveSections(parsed);
  const sections = new Map<string, string[]>();
  const problems: string[] = [];
  const written = new Set<string>();
  for (const { heading } of parsed) {
    if (written.has(heading) && !problems.includes(problem(`## ${heading} appears more than once`))) {
      problems.push(problem(`## ${heading} appears more than once`));
    }
    written.add(heading);
  }
  for (const { heading, lines } of effective) {
    if (!sections.has(heading)) {
      sections.set(heading, lines);
    }
  }
  for (const heading of REQUIRED_SECTIONS) {
    const lines = sections.get(heading);
    if (lines === undefined) {
      problems.push(problem(`## ${heading} is missing`));
    } else if (!hasText(lines)) {
      problems.push(problem(`## ${heading} is empty`));
    }
  }
  const source = sections.get("Source");
  if (source !== undefined && hasText(source)) {
    problems.push(...checkSource(source, modifiedOn));
  }
  const cases = sections.get("Cases");
  const checked =
    cases !== undefined && hasText(cases) ? checkCases(cases, roles, critical) : { problems: [], rows: [] };
  problems.push(
    ...checked.problems,
    ...checkObservedValues(checked.rows, {
      readReport,
      approved: sections.has(APPROVAL_SECTION),
      approvedAmendments: approvedAmendmentText(parsed),
      implemented: requireImplemented,
    }),
    ...checkObservedOnly(sections.get("Observed only"), checked.rows),
    ...checkNotBuildable(effective, checked.rows),
    ...checkPreconditions(sections.get(PRECONDITIONS_SECTION), checked.rows),
    ...checkVerification(sections.get(VERIFICATION_SECTION), markdown),
    ...checkVerificationKept(parsed, specExists),
    ...(requireImplemented && checks.listedTests !== undefined
      ? checkTestsExist(
          checked.rows,
          checks.listedTests,
          effectiveContract(markdown),
          droppedCases(parsed),
          checks.cases,
        )
      : []),
  );
  const approval = sections.get(APPROVAL_SECTION);
  if (approval !== undefined) {
    problems.push(...checkApproval(approval));
  } else if (requireApproval) {
    problems.push(problem(`## ${APPROVAL_SECTION} is missing: a person has not approved this contract`));
  }
  for (const { heading, lines } of parsed) {
    if (AMENDMENTS_HEADING.test(heading)) {
      problems.push(...checkAmendments(heading, lines));
    }
  }
  return problems;
}

/** What another check reads from a contract besides its shape. */
export type ContractReferences = {
  /** The id of every row of `## Cases`, the first word of its Case cell. */
  caseIds: string[];
  /** The case ids an approved amendment drops (`Drops:`). */
  dropped: string[];
  /** The `.qa/reports/explore-<slug>[-observed].md` reports its `observed:` oracles name. */
  observedReports: string[];
  /** The files under `.qa/reports/` and `.qa/kb/` its `## Source` names. */
  sourceFiles: string[];
  /** Whether it has an `## Approval` section. */
  approved: boolean;
  /**
   * The cases approved as not buildable yet: `## Not buildable yet` and approved amendments' `Not buildable:` lines,
   * less those a later approved amendment's `Buildable again:` line lifts.
   */
  notBuildable: string[];
  /** The cases of the effective `## Platform defects` (an approved amendment may restate it): `- <case id>: …` entries. */
  platformDefects: string[];
};

/**
 * Reads the case ids, the dropped cases, the reports and the approval of a contract, without checking its shape.
 * `<!-- -->` comments are ignored.
 *
 * @returns what the contract names; a missing section gives an empty list.
 */
function sectionLines(parsed: Section[], heading: string): string[] {
  return parsed.find((section) => section.heading === heading)?.lines ?? [];
}

export function contractReferences(markdown: string): ContractReferences {
  const parsed = parseSections(withoutComments(markdown));
  const effective = effectiveSections(parsed);
  const cases = sectionLines(effective, "Cases");
  const rows = hasText(cases) ? checkCases(cases, undefined, undefined).rows : [];
  const caseIds = rows.map((row) => row.name.split(/\s+/)[0] ?? "").filter((caseId) => caseId !== "");
  const platformDefects = sectionLines(effective, PLATFORM_DEFECTS_SECTION)
    .map((line) => NOT_BUILDABLE_ENTRY.exec(line.trim())?.[1] ?? "")
    .filter((caseId) => caseIds.includes(caseId));
  const observedReports = rows
    .flatMap((row) => sourceParts(row.oracle))
    .filter((part) => part.text.startsWith(OBSERVED))
    .map((part) => RECORDED.exec(part.text.slice(OBSERVED.length).trim())?.[2]?.trim() ?? "")
    .filter((path) => REPORT_PATH.test(path));
  return {
    caseIds,
    dropped: droppedCases(parsed),
    observedReports: [...new Set(observedReports)],
    sourceFiles: [...new Set(sectionLines(parsed, "Source").flatMap(localStateFiles))],
    approved: parsed.some((section) => section.heading === APPROVAL_SECTION),
    notBuildable: stillNotBuildable(notBuildableCases(effective)),
    platformDefects: [...new Set(platformDefects)],
  };
}

function readReportFile(path: string): string | undefined {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
}

function twoDigits(value: number): string {
  return String(value).padStart(2, "0");
}

/**
 * The suite's files that git tracks or would track, relative to the repository root, through `git ls-files`;
 * `undefined` when git cannot list them.
 */
export function suiteFiles(suiteDir: string): string[] | undefined {
  const listing = spawnSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "--", suiteDir], {
    cwd: findProjectDir(),
    encoding: "utf8",
    maxBuffer: GIT_LISTING_MAX_BYTES,
  });
  return listing.status === 0 ? listing.stdout.split(/\r?\n/).filter((line) => line !== "") : undefined;
}

/** Whether `files` hold the spec by any path {@link sameSpec} accepts; without a listing every spec counts as existing. */
export function specFileExists(files: readonly string[] | undefined, spec: string): boolean {
  return files === undefined || files.some((file) => sameSpec(file, spec));
}

function modifiedOnDay(path: string): string | undefined {
  try {
    const time = statSync(path).mtime;
    return `${time.getFullYear()}-${twoDigits(time.getMonth() + 1)}-${twoDigits(time.getDate())}`;
  } catch {
    return undefined;
  }
}

/**
 * Every test the suite lists (`playwright test --list --reporter=json` with the suite's config, Playwright from the
 * suite's own `node_modules` when it is its own npm project): its spec file and its own title, without describe titles.
 *
 * @throws Error when the list cannot be made or is not Playwright JSON.
 */
function listedTests(suiteDir: string): ListedTest[] {
  const cli = join(findProjectDir(), suitePackageDir(findProjectDir(), suiteDir), ...PLAYWRIGHT_CLI);
  const { PLAYWRIGHT_JSON_OUTPUT_FILE: _output, ...environment } = process.env;
  const listed = spawnSync(
    process.execPath,
    [cli, "test", ...playwrightConfigArgs(suiteDir), "--list", "--reporter=json"],
    { cwd: findProjectDir(), env: environment, encoding: "utf8", maxBuffer: LIST_BUFFER, windowsHide: true },
  );
  if (listed.status !== 0) {
    const reason = ((listed.stderr || listed.stdout).trim().split("\n")[0] ?? "").trim().slice(0, MAX_REASON);
    throw new Error(`contract: --implemented could not list the tests: ${reason}`);
  }
  const tests: ListedTest[] = [];
  try {
    walkRoot(JSON.parse(listed.stdout), "list", (test) => {
      const parts = test.split(TITLE_SEPARATOR);
      tests.push({ file: parts[0] ?? "", title: parts.at(-1) ?? "" });
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`contract: --implemented could not read the list of tests: ${reason}`);
  }
  return tests;
}

/**
 * The run record's `cases.txt` of a contract, `.qa/runs/<contract-name>/cases.txt` under `root`, or `undefined` when it
 * is missing.
 */
export function readCasesFile(contractName: string, root: string = findProjectDir()): string | undefined {
  try {
    return readFileSync(join(root, ".qa", "runs", contractName, CASES_FILE), "utf8");
  } catch {
    return undefined;
  }
}

/** The titles each case id maps to in a `cases.txt`; lines that are not `<case id> → <title>` are left out. */
export function caseTitles(cases: string | undefined): Map<string, string[]> {
  const titles = new Map<string, string[]>();
  for (const line of (cases ?? "").split(/\r?\n/)) {
    const entry = CASE_LINE.exec(line.trim());
    if (entry?.[1] !== undefined && entry[2] !== undefined) {
      titles.set(entry[1], [...(titles.get(entry[1]) ?? []), entry[2].trim()]);
    }
  }
  return titles;
}

if (basename(process.argv[1] ?? "") === CLI_FILE_NAME) {
  try {
    const [command, ...rest] = process.argv.slice(2);
    const flags = rest.filter((argument) => argument.startsWith("--"));
    const [file, extra] = rest.filter((argument) => !argument.startsWith("--"));
    if (
      command !== "check" ||
      file === undefined ||
      extra !== undefined ||
      flags.some((flag) => !FLAGS.includes(flag)) ||
      new Set(flags).size !== flags.length
    ) {
      throw new Error(
        `contract: usage is node .claude/checks/contract.mts check [${APPROVED_FLAG}] [${IMPLEMENTED_FLAG}] <file>, run from the repository root (report paths resolve from it)`,
      );
    }
    let text: string;
    try {
      text = readFileSync(file, "utf8");
    } catch {
      throw new Error(`contract: ${file} cannot be read`);
    }
    const facts = readProjectFacts();
    const implemented = flags.includes(IMPLEMENTED_FLAG);
    const files = suiteFiles(facts.suiteDir);
    const problems = checkContract(text, {
      roles: Object.keys(facts.roles),
      critical: facts.critical,
      readReport: readReportFile,
      modifiedOn: modifiedOnDay,
      specExists: (spec) => specFileExists(files, spec),
      requireApproval: flags.includes(APPROVED_FLAG),
      requireImplemented: implemented,
      ...(implemented
        ? { listedTests: listedTests(facts.suiteDir), cases: readCasesFile(basename(file).replace(/\.md$/, "")) }
        : {}),
    });
    if (problems.length > 0) {
      process.stderr.write(`${problems.join("\n")}\n`);
      process.exitCode = 1;
    } else {
      process.stdout.write(`ok ${file}\n`);
    }
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
