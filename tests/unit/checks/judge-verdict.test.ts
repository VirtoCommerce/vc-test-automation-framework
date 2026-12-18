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
  });

  test("leaves the role's own records to its criteria: unbuildable cases, proofs, notes and progress", () => {
    const records = {
      approvedUnbuildable: ["ct-kh TC-8 edit order (A-2, approved 2026-12-15)"],
      parkedDefects: ["ct-kh TC-9"],
      proofs: { mechanical: 3, reasoned: 0 },
      notes: ["Progress: 31 items, 31 done"],
      progress: { items: 31, done: 31 },
    };

    expect(
      checkJudgeVerdict(
        verdict(["source-complete", "ledger-consistent"], records),
        "migration-wave",
        KIT,
        () => undefined,
        ROLES,
        top,
      ),
    ).toEqual([]);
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

  test("says why it knows no project role when the facts cannot be read", () => {
    const file = join(top, "judge-migration-wave.json");
    writeFileSync(file, JSON.stringify(verdict(["source-complete", "ledger-consistent"])));
    writeFileSync(join(top, ".qa", "project.json"), "{");

    const run = spawnSync(process.execPath, [CLI, "check", file], { cwd: top, encoding: "utf8" });

    expect(run.status).toBe(1);
    expect(run.stderr).toContain(`role "migration-wave" is not one of planner`);
    expect(run.stderr).toContain("the project's own roles are unknown because project.json:");
    expect(run.stderr).toContain("is not valid JSON");
  });
});

const EXPERT_CRITERIA_DIR = fileURLToPath(new URL("../../../.claude/skills/vc-judge-criteria", import.meta.url));
const SUBJECT = ".qa/contracts/order-actions.md";
const SPEC = "tests/ui/orders/order-actions.spec.ts";
const APPROVED = 'Approved: A. Person, 2026-12-11 (relayed: "yes")';

const CONTRACT = `# Contract: order actions

## Cases

| Case | Technique | Project | Data role | Critical flow | Parameters | Oracle |
|---|---|---|---|---|---|---|
| C-01 confirm an order | state transition | ui | distributor | no | new order | ticket: x |
| C-02 reject an order | state transition | ui | distributor | no | new order | ticket: x |
| C-03 deliver an order | state transition | ui | distributor | no | order on its way | ticket: x |

## Not buildable yet

- C-03: the stand has no delivery integration

## Platform defects

- None

## Verification

- \`npx playwright test --project=ui ${SPEC}\`

## Approval

${APPROVED}

## Amendments

### A-1 rejecting an order is a known product bug

Cases: C-02
Changes: ## Platform defects names C-02; its test is parked, as the repository's rule for a known bug that fails on some runs says

An order is saved twice after its shipment, and the next save fails on some runs.

#### Platform defects

- C-02: an order is saved twice after its shipment; no ticket yet

${APPROVED}
`;

function expertVerdict(fields: Record<string, unknown>, proofPasses = true): Record<string, unknown> {
  const names = ["case-has-test", "checks-claimed-behaviour", "fails-when-behaviour-breaks", "seeded-data-tells"];
  return {
    role: "expert",
    subject: SUBJECT,
    criteria: [...names, "skip-has-reason"].map((name) => ({
      name,
      pass: name === "fails-when-behaviour-breaks" ? proofPasses : true,
      evidence: "seen in the spec",
    })),
    verdict: proofPasses ? "pass" : "fail",
    ...fields,
  };
}

function checkExpert(json: Record<string, unknown>): string[] {
  return checkJudgeVerdict(json, "expert", EXPERT_CRITERIA_DIR, (path) => (path === SUBJECT ? CONTRACT : undefined));
}

test.describe("the expert's verdict: a case parked as a known platform defect", () => {
  test("is counted apart from the proofs, like an approved-unbuildable case", () => {
    const json = expertVerdict({
      proofs: { mechanical: 1, reasoned: 0, notRun: 0 },
      approvedUnbuildable: ["C-03"],
      parkedDefects: ["C-02"],
    });

    expect(checkExpert(json)).toEqual([]);
  });

  test("lets a verdict whose every case is parked or not buildable prove none", () => {
    const parked = CONTRACT.replace("- C-02: an order", "- C-01: an order is lost\n- C-02: an order");
    const json = expertVerdict({
      proofs: { mechanical: 0, reasoned: 0, notRun: 0 },
      approvedUnbuildable: ["C-03"],
      parkedDefects: ["C-01", "C-02"],
    });

    expect(checkJudgeVerdict(json, "expert", EXPERT_CRITERIA_DIR, () => parked)).toEqual([]);
  });

  test("is refused when the contract does not list it under Platform defects: its test.fixme is a failure", () => {
    const json = expertVerdict({ proofs: { mechanical: 1, reasoned: 0, notRun: 0 }, parkedDefects: ["C-01", "C-02"] });

    expect(checkExpert(json)).toEqual([
      "judge verdict: parkedDefects names C-01, which the contract does not list under ## Platform defects: its test.fixme is a failure",
    ]);
  });

  test("never counts a proof that could not run: notRun above 0 still fails the criterion", () => {
    const json = expertVerdict({ proofs: { mechanical: 1, reasoned: 0, notRun: 1 }, parkedDefects: ["C-02"] });

    expect(checkExpert(json)).toEqual([
      'judge verdict: criterion "fails-when-behaviour-breaks" passes, but proofs.notRun counts 1 case(s) whose proof could not run: they are unproven, never reasoned instead',
    ]);
  });

  test("refuses a case a later approved amendment made buildable again as approved-unbuildable", () => {
    const lifted = `${CONTRACT}
### A-2 delivering an order runs: the stand has a delivery integration

Cases: C-03
Changes: C-03, from a case not buildable yet to a buildable case run on the stand
Buildable again: C-03

The stand's delivery stand-in answers now.

${APPROVED}
`;
    const json = expertVerdict({
      proofs: { mechanical: 1, reasoned: 0, notRun: 0 },
      approvedUnbuildable: ["C-03"],
      parkedDefects: ["C-02"],
    });

    expect(checkJudgeVerdict(json, "expert", EXPERT_CRITERIA_DIR, () => lifted)).toEqual([
      expect.stringContaining(
        "approvedUnbuildable names C-03, which the contract does not approve as not buildable yet",
      ),
    ]);
  });

  test("belongs only to the expert's verdict", () => {
    const json = { ...expertVerdict({ parkedDefects: ["C-02"] }), role: "healer" };

    expect(checkJudgeVerdict(json, "healer", EXPERT_CRITERIA_DIR, () => CONTRACT)).toContain(
      "judge verdict: parkedDefects belongs only to the expert's verdict",
    );
  });
});
