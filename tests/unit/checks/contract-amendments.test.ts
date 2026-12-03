import { expect, test } from "@playwright/test";

import { checkContract } from "../../../.claude/checks/contract.mts";
import { contractSeries } from "../../../.claude/checks/run-record.mts";

const SPEC = "tests/graphql/cart/cart-prices.spec.ts";
const APPROVED = 'Approved: A. Person, 2026-12-01 (relayed: "yes")';

const BASE = `# Contract: area cart prices

## Source

area: pricing

## Scope

- a price

## Out of scope

- nothing

## Existing coverage

None found, searched the specs

## Cases

| Case | Technique | Project | Data role | Critical flow | Parameters | Oracle |
|---|---|---|---|---|---|---|
| C-01 below the minimum | boundary value analysis | graphql | none | no | quantity 4 | ticket: x |
| C-02 at the minimum | boundary value analysis | graphql | none | no | quantity 5 | ticket: x |

## Stand needs

- Profile: default

## Preconditions

None

## Building blocks

- Reuse: none

## Not buildable yet

- C-01: the stand has no tier prices

## Platform defects

- None

## Verification

- \`npx playwright test --project=graphql --workers=1 suite/${SPEC}\`

## Approval

${APPROVED}
`;

function amendment(title: string, body: string, approval: string | undefined = APPROVED): string {
  return [`### ${title}`, "", body, "", ...(approval === undefined ? [] : [approval, ""])].join("\n");
}

function amended(...entries: string[]): string {
  return `${BASE}\n## Amendments\n\n${entries.join("\n")}`;
}

const PARALLEL_VERIFICATION = amendment(
  "A-1 the tests run in parallel",
  [
    "Cases: C-01, C-02",
    "Changes: ## Verification runs the default workers instead of one",
    "",
    "The cases share no account.",
    "",
    "#### Verification",
    "",
    `- \`npx playwright test --project=graphql suite/${SPEC}\``,
  ].join("\n"),
);

function workersOf(markdown: string): (string | undefined)[] {
  return contractSeries(markdown).map((series) => series.flags.get("workers"));
}

test.describe("the effective contract: the base with its approved amendments", () => {
  test("the series is compared with the Verification an approved amendment restates", () => {
    expect(workersOf(BASE)).toEqual(["1"]);
    expect(workersOf(amended(PARALLEL_VERIFICATION))).toEqual([undefined]);
  });

  test("an amendment without its approval line leaves the base Verification in force", () => {
    const unapproved = PARALLEL_VERIFICATION.replace(`${APPROVED}\n`, "");

    expect(workersOf(amended(unapproved))).toEqual(["1"]);
  });

  test("the later of two approved amendments that restate a section wins", () => {
    const serial = amendment(
      "A-2 the tests run one at a time again",
      [
        "Cases: C-01, C-02",
        "Changes: ## Verification runs one worker again",
        "",
        "#### Verification",
        "",
        `- \`npx playwright test --project=graphql --workers=2 suite/${SPEC}\``,
      ].join("\n"),
    );

    expect(workersOf(amended(PARALLEL_VERIFICATION, serial))).toEqual(["2"]);
  });

  test("the check reads the platform defects an approved amendment restates", () => {
    const defect = amendment(
      "A-1 below the minimum is a platform defect",
      [
        "Cases: C-01",
        "Changes: ## Platform defects names C-01",
        "",
        "#### Platform defects",
        "",
        "- C-01: https://tracker.example.com/browse/PLAT-1",
      ].join("\n"),
    );

    expect(checkContract(amended(defect))).toContain(
      "contract: ## Not buildable yet names C-01, which is also under ## Platform defects: it is one or the other",
    );
  });

  test("an amendment may not restate the source, the approval or a section the contract does not have", () => {
    const source = amendment(
      "A-1 another source",
      ["Cases: C-01", "Changes: ## Source", "", "#### Source", "", "area: other", "", "#### Weather", "", "sunny"].join(
        "\n",
      ),
    );

    expect(checkContract(amended(source))).toEqual([
      'contract: ## Amendments entry "A-1 another source" restates ## Source, which an amendment cannot change: it restates one of Scope, Out of scope, Existing coverage, Cases, Stand needs, Preconditions, Building blocks, Platform defects, Verification, Not buildable yet, Observed only',
      'contract: ## Amendments entry "A-1 another source" restates ## Weather, which an amendment cannot change: it restates one of Scope, Out of scope, Existing coverage, Cases, Stand needs, Preconditions, Building blocks, Platform defects, Verification, Not buildable yet, Observed only',
    ]);
  });
});
