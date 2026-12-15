import type { ContractReferences } from "./contract.mts";

import { readFileSync } from "node:fs";
import { basename, join } from "node:path";

import { contractReferences } from "./contract.mts";
import { findProjectDir, KIT_JUDGE_ROLES, readProjectFactsIn } from "./project-facts.mts";

export const JUDGE_ROLES = KIT_JUDGE_ROLES;

/** A role of the kit, whose criteria file is `vc-judge-criteria/<role>.md`, or one of the facts' `judgeRoles`. */
export type JudgeRole = string;

/** The judge roles a project adds (`judgeRoles` of the facts): each role with its criteria file. */
export type ProjectJudgeRoles = Readonly<Record<string, string>>;

const CLI_FILE_NAME = "judge-verdict.mts";
const DEFAULT_CRITERIA_DIR = ".claude/skills/vc-judge-criteria";
const CRITERION_LINE = /^- `([a-z][a-z0-9-]*)`/;
const HEADING = /^(#{1,6})\s+(.*)$/;
const CRITERIA_HEADING = /^criteria\b/i;
const PROOF_ROLE: JudgeRole = "expert";
const PROOF_CRITERION = "fails-when-behaviour-breaks";
const PROOF_KINDS = ["mechanical", "reasoned"] as const;
const UNBUILDABLE_FIELD = "approvedUnbuildable";
const PARKED_FIELD = "parkedDefects";
const NOT_RUN = "notRun";

function problem(text: string): string {
  return `judge verdict: ${text}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isKitRole(value: unknown): boolean {
  return JUDGE_ROLES.some((role) => role === value);
}

/**
 * The lines of the section under the first heading whose text starts with `Criteria` (`## Criteria`, `# Criteria: …`),
 * up to the next heading of the same or a higher level; the whole text when no heading starts with it, so a file that
 * holds more than its criteria, such as a project skill, lists only its criteria.
 */
function criteriaSection(lines: readonly string[]): readonly string[] {
  const start = lines.findIndex((line) => CRITERIA_HEADING.test(HEADING.exec(line)?.[2] ?? ""));
  if (start < 0) {
    return lines;
  }
  const level = HEADING.exec(lines[start] ?? "")?.[1]?.length ?? 1;
  const end = lines.findIndex(
    (line, index) => index > start && (HEADING.exec(line)?.[1]?.length ?? Number.POSITIVE_INFINITY) <= level,
  );
  return lines.slice(start + 1, end < 0 ? undefined : end);
}

/**
 * The criteria file of a role: `<directory>/<role>.md` for a role of the kit, the file the facts' `judgeRoles` name
 * for a project's role, relative to `projectDir`.
 *
 * @throws Error when the role is neither.
 */
export function criteriaFileOf(
  role: JudgeRole,
  directory: string = DEFAULT_CRITERIA_DIR,
  projectRoles: ProjectJudgeRoles = {},
  projectDir = ".",
): string {
  if (isKitRole(role)) {
    return join(directory, `${role}.md`);
  }
  const file = Object.hasOwn(projectRoles, role) ? projectRoles[role] : undefined;
  if (file === undefined) {
    throw new Error(problem(`role ${JSON.stringify(role)} is not one of ${rolesShown(projectRoles)}`));
  }
  return join(projectDir, file);
}

function rolesShown(projectRoles: ProjectJudgeRoles): string {
  const own = Object.keys(projectRoles);
  return own.length === 0
    ? `${JUDGE_ROLES.join(", ")} (a project adds its own in judgeRoles of .qa/project.json)`
    : `${JUDGE_ROLES.join(", ")} or the project's ${own.join(", ")}`;
}

/**
 * The criteria of a role, in the order its file lists them: every list line that starts with a name in backticks, in
 * the section under the file's `Criteria` heading when it has one.
 *
 * @throws Error when the role is unknown, or its file cannot be read or lists no criteria.
 */
export function criteriaOf(
  role: JudgeRole,
  directory: string = DEFAULT_CRITERIA_DIR,
  projectRoles: ProjectJudgeRoles = {},
  projectDir = ".",
): string[] {
  const file = criteriaFileOf(role, directory, projectRoles, projectDir);
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    throw new Error(problem(`the criteria file ${file} cannot be read`));
  }
  const names = criteriaSection(text.split(/\r?\n/)).flatMap((line) => CRITERION_LINE.exec(line)?.[1] ?? []);
  if (names.length === 0) {
    throw new Error(problem(`the criteria file ${file} lists no criteria`));
  }
  return names;
}

/**
 * The expert's verdict records how its cases were proved: `proofs` holds the whole numbers `mechanical` (cases proved
 * with `prove-fails`) and `reasoned` (cases judged from the assertion), at least one case in all. Without a single
 * mechanical proof the criterion `fails-when-behaviour-breaks` may pass only with a non-empty `proofs.explanation` of why none
 * could be. A verdict whose every case is approved-unbuildable or a parked defect proves none: neither kind is counted
 * here, because its test never runs. `notRun`, when present, counts the cases whose
 * proof `prove-fails` could not run (the stand, Playwright, the worktree or the facts failed, not a refusal of the
 * assertion's shape): such a case is unproven, never reasoned instead, so the criterion cannot pass while it is above 0.
 */
function proofProblems(
  json: Record<string, unknown>,
  criteria: readonly unknown[],
  everyCaseUnbuildable: boolean,
): string[] {
  const proofs = json["proofs"];
  if (!isRecord(proofs)) {
    return [
      problem(
        `proofs is missing: write "proofs": { "mechanical": <cases proved with prove-fails>, "reasoned": <cases judged from the assertion>, "explanation": "<why none could be proved, when mechanical is 0>" }`,
      ),
    ];
  }
  const counts = PROOF_KINDS.map((kind) => proofs[kind]);
  const bad = PROOF_KINDS.filter((_, index) => !Number.isInteger(counts[index]) || Number(counts[index]) < 0);
  if (bad.length > 0) {
    return bad.map((kind) => problem(`proofs.${kind} is not a whole number of cases`));
  }
  const notRunValue = proofs[NOT_RUN] ?? 0;
  if (!Number.isInteger(notRunValue) || Number(notRunValue) < 0) {
    return [problem(`proofs.${NOT_RUN} is not a whole number of cases`)];
  }
  const notRun = Number(notRunValue);
  const [mechanical = 0, reasoned = 0] = counts.map(Number);
  if (mechanical + reasoned + notRun === 0) {
    return everyCaseUnbuildable ? [] : [problem("proofs counts no case")];
  }
  const explanation = typeof proofs["explanation"] === "string" ? proofs["explanation"].trim() : "";
  const answer = criteria.find((entry) => isRecord(entry) && entry["name"] === PROOF_CRITERION);
  const passes = isRecord(answer) && answer["pass"] === true;
  if (notRun > 0 && passes) {
    return [
      problem(
        `criterion "${PROOF_CRITERION}" passes, but proofs.${NOT_RUN} counts ${notRun} case(s) whose proof could not run: they are unproven, never reasoned instead`,
      ),
    ];
  }
  return mechanical === 0 && explanation === "" && passes
    ? [
        problem(
          `criterion "${PROOF_CRITERION}" passes with no case proved mechanically and no proofs.explanation saying why`,
        ),
      ]
    : [];
}

function readTextFile(path: string): string | undefined {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
}

/** A list of the expert's verdict of cases whose test never runs, and where the contract must name each of them. */
type NeverRun = {
  field: string;
  approved: (references: ContractReferences) => string[];
  refusal: string;
};

/**
 * The expert's cases whose test never runs, each list checked against the contract (the verdict's `subject`):
 * `approvedUnbuildable`, the cases it approves as not buildable yet, and `parkedDefects`, the cases it lists under its
 * effective `## Platform defects` whose test is parked (`test.fixme`) as the framework's rules or the repository's own
 * override of "Platform Defects" allow. A `test.fixme` of any other case is a failure, never counted here.
 */
const NEVER_RUN: readonly NeverRun[] = [
  {
    field: UNBUILDABLE_FIELD,
    approved: (references) => references.notBuildable,
    refusal: "the contract does not approve as not buildable yet",
  },
  {
    field: PARKED_FIELD,
    approved: (references) => references.platformDefects,
    refusal: `the contract does not list under ## Platform defects`,
  },
];

function neverRunProblems(
  json: Record<string, unknown>,
  readContract: (path: string) => string | undefined,
): { problems: string[]; coversEveryCase: boolean } {
  const problems: string[] = [];
  const named: string[] = [];
  let references: ContractReferences | undefined;
  for (const { field, approved, refusal } of NEVER_RUN) {
    const listed = json[field];
    if (listed === undefined) {
      continue;
    }
    if (!Array.isArray(listed) || listed.some((id) => typeof id !== "string" || id.trim() === "")) {
      problems.push(problem(`${field} is not a list of case ids`));
      continue;
    }
    const ids = listed.map(String);
    const repeated = ids.find((id, index) => ids.indexOf(id) !== index);
    if (repeated !== undefined) {
      problems.push(problem(`${field} lists ${repeated} twice`));
      continue;
    }
    if (ids.length === 0) {
      continue;
    }
    const subject = typeof json["subject"] === "string" ? json["subject"] : "";
    const contract = subject === "" ? undefined : readContract(subject);
    if (contract === undefined) {
      problems.push(problem(`${field} needs the contract as subject, and ${JSON.stringify(subject)} cannot be read`));
      continue;
    }
    references ??= contractReferences(contract);
    const allowed = approved(references);
    problems.push(
      ...ids
        .filter((id) => !allowed.includes(id))
        .map((id) => problem(`${field} names ${id}, which ${refusal}: its test.fixme is a failure`)),
    );
    named.push(...ids);
  }
  const liveCases = references?.caseIds.filter((id) => !references?.dropped.includes(id)) ?? [];
  return {
    problems,
    coversEveryCase: problems.length === 0 && liveCases.length > 0 && liveCases.every((id) => named.includes(id)),
  };
}

type Criterion = { name: string; pass: boolean | undefined; evidence: unknown };

function criteriaProblems(entries: readonly unknown[], expected: readonly string[], role: JudgeRole): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  const parsed: Criterion[] = [];
  entries.forEach((entry, index) => {
    if (!isRecord(entry)) {
      problems.push(problem(`criteria[${index}] is not an object`));
      return;
    }
    const name = typeof entry["name"] === "string" ? entry["name"] : "";
    const pass = entry["pass"];
    parsed.push({ name, pass: typeof pass === "boolean" ? pass : undefined, evidence: entry["evidence"] });
    if (seen.has(name)) {
      problems.push(problem(`criterion "${name}" appears twice`));
    }
    seen.add(name);
  });
  for (const name of expected.filter((wanted) => !seen.has(wanted))) {
    problems.push(problem(`criterion "${name}" is missing`));
  }
  for (const criterion of parsed) {
    if (!expected.includes(criterion.name)) {
      problems.push(problem(`criterion "${criterion.name}" is not a criterion of the ${role}`));
    } else if (criterion.pass === undefined) {
      problems.push(problem(`criterion "${criterion.name}" has no true or false pass`));
    } else if (typeof criterion.evidence !== "string" || criterion.evidence.trim() === "") {
      problems.push(problem(`criterion "${criterion.name}" has no evidence`));
    }
  }
  return problems;
}

/**
 * Checks a judge's verdict file against its role's criteria file: the role matches, the subject is named, every
 * criterion of the role answered once with true or false and non-empty evidence, no other criterion, the verdict is
 * `pass` exactly when every criterion passes, and, for the expert, the `proofs` record of `proofProblems` and the
 * `approvedUnbuildable` and `parkedDefects` cases of `neverRunProblems`, which no other role of the kit may hold. A
 * project's role (`projectRoles`, the facts' `judgeRoles`) gets the same shape check against its own criteria file,
 * resolved from `projectDir`; its other fields (`proofs`, `approvedUnbuildable`, `notes`, a progress record) are for
 * its own criteria to define and check, because its subject need not be a contract. Returns one line per problem; an
 * empty list is a good file.
 *
 * @throws Error when the role is unknown, or its criteria file cannot be read or lists no criteria.
 */
export function checkJudgeVerdict(
  json: unknown,
  role: JudgeRole,
  directory: string = DEFAULT_CRITERIA_DIR,
  readContract: (path: string) => string | undefined = readTextFile,
  projectRoles: ProjectJudgeRoles = {},
  projectDir = ".",
): string[] {
  if (!isRecord(json)) {
    return [problem("not a JSON object")];
  }
  const problems: string[] = [];
  if (json["role"] !== role) {
    problems.push(problem(`role is ${JSON.stringify(json["role"])}, expected "${role}"`));
  }
  const subject = json["subject"];
  if (typeof subject !== "string" || subject.trim() === "") {
    problems.push(problem("subject is not a non-empty string"));
  }
  const verdict = json["verdict"];
  if (verdict !== "pass" && verdict !== "fail") {
    problems.push(problem('verdict is not "pass" or "fail"'));
  }
  const criteria = json["criteria"];
  if (!Array.isArray(criteria)) {
    problems.push(problem("criteria is not a list"));
    return problems;
  }
  problems.push(...criteriaProblems(criteria, criteriaOf(role, directory, projectRoles, projectDir), role));
  if (role === PROOF_ROLE) {
    const neverRun = neverRunProblems(json, readContract);
    problems.push(...neverRun.problems, ...proofProblems(json, criteria, neverRun.coversEveryCase));
  } else if (isKitRole(role)) {
    for (const { field } of NEVER_RUN.filter(({ field: name }) => json[name] !== undefined)) {
      problems.push(problem(`${field} belongs only to the expert's verdict`));
    }
  }
  const answers = criteria.flatMap((entry) => (isRecord(entry) && typeof entry["pass"] === "boolean" ? [entry] : []));
  const failed = answers.find((entry) => entry["pass"] === false);
  if (verdict === "pass" && failed !== undefined) {
    problems.push(problem(`verdict is "pass" but criterion "${String(failed["name"])}" failed`));
  }
  if (verdict === "fail" && answers.length === criteria.length && failed === undefined && problems.length === 0) {
    problems.push(problem('verdict is "fail" but every criterion passed'));
  }
  return problems;
}

function readJson(file: string): unknown {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    throw new Error(problem(`${file} cannot be read`));
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(problem(`${file} is not valid JSON`));
  }
}

type ProjectRolesHere = { roles: ProjectJudgeRoles; projectDir: string; unread: string | undefined };

function roleOf(json: unknown, argument: string | undefined, { roles, unread }: ProjectRolesHere): JudgeRole {
  const role = argument ?? (isRecord(json) ? json["role"] : undefined);
  if (typeof role !== "string" || !(isKitRole(role) || Object.hasOwn(roles, role))) {
    const why = unread === undefined ? "" : `; the project's own roles are unknown because ${unread}`;
    throw new Error(problem(`role ${JSON.stringify(role)} is not one of ${rolesShown(roles)}${why}`));
  }
  return role;
}

/**
 * The facts' `judgeRoles` and the directory they are relative to; none when the facts cannot be read, with the reason,
 * so that a project's role is never refused as unknown without it.
 */
function projectRolesHere(): ProjectRolesHere {
  try {
    const projectDir = findProjectDir();
    return { roles: readProjectFactsIn(projectDir).judgeRoles ?? {}, projectDir, unread: undefined };
  } catch (error) {
    return { roles: {}, projectDir: ".", unread: error instanceof Error ? error.message : String(error) };
  }
}

if (basename(process.argv[1] ?? "") === CLI_FILE_NAME) {
  try {
    const [command, file, roleArgument] = process.argv.slice(2);
    if (command !== "check" || file === undefined) {
      throw new Error(problem("usage is node .claude/checks/judge-verdict.mts check <file> [role]"));
    }
    const json = readJson(file);
    const here = projectRolesHere();
    const role = roleOf(json, roleArgument, here);
    const { roles, projectDir } = here;
    const problems = checkJudgeVerdict(json, role, DEFAULT_CRITERIA_DIR, readTextFile, roles, projectDir);
    if (problems.length === 0) {
      process.stdout.write("ok\n");
    } else {
      process.stderr.write(`${problems.join("\n")}\n`);
      process.exitCode = 1;
    }
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
