import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, test } from "@playwright/test";

import { checkJudgeVerdict, criteriaOf } from "../../../.claude/checks/judge-verdict.mts";

const KIT = fileURLToPath(new URL("../../../.claude/skills/vc-judge-criteria", import.meta.url));
const CLI = fileURLToPath(new URL("../../../.claude/checks/judge-verdict.mts", import.meta.url));
const TEMPLATE_FACTS = fileURLToPath(new URL("../../../templates/suite/.qa/project.json", import.meta.url));
const CRITERIA_FILE = ".claude/skills/wave-judge/SKILL.md";
const ROLES = { "migration-wave": CRITERIA_FILE };
const SKILL = [
  "# Wave judge",
  "",
  "## The records it reads",
  "",
  "- `ledger`: the ledger file, which is no criterion",
  "",
  "## Criteria",
  "",
  "- `source-complete`: every scenario of the wave has an entry",
  "- `ledger-consistent`: every entry has a known status",
  "",
  "## The verdict",
  "",
  "- `verdict`: pass or fail, which is no criterion either",
  "",
].join("\n");

function verdict(criteria: readonly string[], extra: Record<string, unknown> = {}): unknown {
  return {
    role: "migration-wave",
    subject: "wave 1",
    criteria: criteria.map((name) => ({ name, pass: true, evidence: `${name}: seen in the ledger, line 1` })),
    verdict: "pass",
    ...extra,
  };
}

test.describe("the judge's verdict for a role the project adds", () => {
  let top = "";

  test.beforeEach(() => {
    top = realpathSync(mkdtempSync(join(tmpdir(), "vc-judge-verdict-")));
    mkdirSync(join(top, ".qa"), { recursive: true });
    writeFileSync(
      join(top, ".qa", "project.json"),
      JSON.stringify({ ...JSON.parse(readFileSync(TEMPLATE_FACTS, "utf8")), judgeRoles: ROLES }),
    );
    mkdirSync(join(top, ".claude", "skills", "wave-judge"), { recursive: true });
    writeFileSync(join(top, CRITERIA_FILE), SKILL);
  });

  test.afterEach(() => {
    rmSync(top, { recursive: true, force: true });
  });

  test("reads only the criteria under the file's Criteria heading", () => {
    expect(criteriaOf("migration-wave", KIT, ROLES, top)).toEqual(["source-complete", "ledger-consistent"]);
  });

  test("still reads a role of the kit from its own criteria file", () => {
    expect(criteriaOf("planner", KIT, ROLES, top).length).toBeGreaterThan(0);
  });

  test("accepts a verdict that answers each of the role's criteria", () => {
    expect(
      checkJudgeVerdict(verdict(["source-complete", "ledger-consistent"]), "migration-wave", KIT, () => "", ROLES, top),
    ).toEqual([]);
  });

  test("checks the shape of the verdict against the role's own criteria", () => {
    expect(
      checkJudgeVerdict(verdict(["source-complete", "ledger"]), "migration-wave", KIT, () => "", ROLES, top),
    ).toEqual([
      'judge verdict: criterion "ledger-consistent" is missing',
      'judge verdict: criterion "ledger" is not a criterion of the migration-wave',
    ]);
    expect(
      checkJudgeVerdict(
        verdict(["source-complete", "ledger-consistent"], { approvedUnbuildable: ["TC-1"] }),
        "migration-wave",
        KIT,
        () => "",
        ROLES,
        top,
      ),
    ).toEqual(["judge verdict: approvedUnbuildable belongs only to the expert's verdict"]);
  });

  test("names the roles it knows when a role is neither the kit's nor the project's", () => {
    expect(() => criteriaOf("release", KIT, ROLES, top)).toThrow(
      'role "release" is not one of planner, expert, explorer, healer, coverage or the project\'s migration-wave',
    );
    expect(() => criteriaOf("release", KIT, {}, top)).toThrow(
      "a project adds its own in judgeRoles of .qa/project.json",
    );
  });

  test("checks a project role's verdict file from the command line", () => {
    const file = join(top, ".qa", "judge", "wave-1", "judge-migration-wave.json");
    mkdirSync(join(top, ".qa", "judge", "wave-1"), { recursive: true });
    writeFileSync(file, JSON.stringify(verdict(["source-complete", "ledger-consistent"])));

    const run = spawnSync(process.execPath, [CLI, "check", file], { cwd: top, encoding: "utf8" });

    expect(run.stderr).toBe("");
    expect(run.stdout).toBe("ok\n");
  });
});
