import { fileURLToPath } from "node:url";

import { expect, test } from "@playwright/test";

import { checkJudgeVerdict } from "../../../.claude/checks/judge-verdict.mts";

const CRITERIA_DIR = fileURLToPath(new URL("../../../.claude/skills/vc-judge-criteria", import.meta.url));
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

function verdict(fields: Record<string, unknown>, proofPasses = true): Record<string, unknown> {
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

function check(json: Record<string, unknown>): string[] {
  return checkJudgeVerdict(json, "expert", CRITERIA_DIR, (path) => (path === SUBJECT ? CONTRACT : undefined));
}

test.describe("the expert's verdict: a case parked as a known platform defect", () => {
  test("is counted apart from the proofs, like an approved-unbuildable case", () => {
    const json = verdict({
      proofs: { mechanical: 1, reasoned: 0, notRun: 0 },
      approvedUnbuildable: ["C-03"],
      parkedDefects: ["C-02"],
    });

    expect(check(json)).toEqual([]);
  });

  test("lets a verdict whose every case is parked or not buildable prove none", () => {
    const parked = CONTRACT.replace("- C-02: an order", "- C-01: an order is lost\n- C-02: an order");
    const json = verdict({
      proofs: { mechanical: 0, reasoned: 0, notRun: 0 },
      approvedUnbuildable: ["C-03"],
      parkedDefects: ["C-01", "C-02"],
    });

    expect(checkJudgeVerdict(json, "expert", CRITERIA_DIR, () => parked)).toEqual([]);
  });

  test("is refused when the contract does not list it under Platform defects: its test.fixme is a failure", () => {
    const json = verdict({ proofs: { mechanical: 1, reasoned: 0, notRun: 0 }, parkedDefects: ["C-01", "C-02"] });

    expect(check(json)).toEqual([
      "judge verdict: parkedDefects names C-01, which the contract does not list under ## Platform defects: its test.fixme is a failure",
    ]);
  });

  test("never counts a proof that could not run: notRun above 0 still fails the criterion", () => {
    const json = verdict({ proofs: { mechanical: 1, reasoned: 0, notRun: 1 }, parkedDefects: ["C-02"] });

    expect(check(json)).toEqual([
      'judge verdict: criterion "fails-when-behaviour-breaks" passes, but proofs.notRun counts 1 case(s) whose proof could not run: they are unproven, never reasoned instead',
    ]);
  });

  test("belongs only to the expert's verdict", () => {
    const json = { ...verdict({ parkedDefects: ["C-02"] }), role: "healer" };

    expect(checkJudgeVerdict(json, "healer", CRITERIA_DIR, () => CONTRACT)).toContain(
      "judge verdict: parkedDefects belongs only to the expert's verdict",
    );
  });
});
