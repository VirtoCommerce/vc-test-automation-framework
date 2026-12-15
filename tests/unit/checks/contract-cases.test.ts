import type { ListedTest } from "../../../.claude/checks/contract.mts";

import { expect, test } from "@playwright/test";

import { checkContract } from "../../../.claude/checks/contract.mts";

const SPEC = "tests/graphql/cart/cart-prices.spec.ts";

const CONTRACT = `# Contract: area cart prices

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

## Platform defects

- None

## Verification

- npm run test:vc -- --project=graphql --no-deps suite/${SPEC}
`;

const TESTS: ListedTest[] = [
  { file: SPEC, title: "a line below the minimum keeps the base price" },
  { file: SPEC, title: "a line at the minimum takes the tier price" },
  { file: "tests/graphql/cart/other.spec.ts", title: "a test of another contract" },
];

function implemented(cases: string | undefined, tests: ListedTest[] = TESTS): string[] {
  return checkContract(CONTRACT, { requireImplemented: true, listedTests: tests, cases });
}

test.describe("contract check --implemented", () => {
  test("passes when every case maps to a test of the verified specs and no title carries a case id", () => {
    const cases = [
      "C-01 → a line below the minimum keeps the base price",
      "",
      "C-02 -> a line at the minimum takes the tier price",
    ].join("\n");
    expect(implemented(cases)).toEqual([]);
  });

  test("asks for the run record's cases file when it is missing", () => {
    expect(implemented(undefined)).toEqual([
      "contract: the run record has no cases.txt: write one <case id> → <title> line for each test of the contract",
    ]);
  });

  test("reports a case without a line, a title that is not a verified test, an unknown case and a malformed line", () => {
    const cases = ["C-01 → a test of another contract", "C-09 → a line below the minimum keeps the base price", "C-02"];
    expect(implemented(cases.join("\n"))).toEqual([
      'contract: cases.txt: C-01 → "a test of another contract" is not a test of the spec files of ## Verification',
      "contract: cases.txt names C-09, which is not a case of ## Cases",
      'contract: cases.txt line "C-02" is not <case id> → <title>',
      "contract: case C-01 has no test: cases.txt has no line for it",
      "contract: case C-02 has no test: cases.txt has no line for it",
    ]);
  });

  test("reports a verified test whose title carries a case id", () => {
    const tests = [
      { file: SPEC, title: "C-01 a line below the minimum keeps the base price" },
      { file: SPEC, title: "a line at the minimum takes the tier price" },
    ];
    const cases = [
      "C-01 → C-01 a line below the minimum keeps the base price",
      "C-02 → a line at the minimum takes the tier price",
    ].join("\n");
    expect(implemented(cases, tests)).toEqual([
      'contract: test "C-01 a line below the minimum keeps the base price" carries a case id in its title: the case goes into cases.txt instead',
    ]);
  });
});

const NO_SPEC_FILE =
  "contract: ## Verification names no spec file: its run command names each spec file the contract adds or changes (a folder or a --grep does not count), so --implemented can find this contract's tests";

test.describe("contract check: the Verification run command", () => {
  const folder = CONTRACT.replace(`suite/${SPEC}`, "suite/tests/graphql/cart");

  test("that runs a folder is refused when the contract is written, not only once it is implemented", () => {
    expect(checkContract(folder)).toEqual([NO_SPEC_FILE]);
    expect(checkContract(folder, { requireImplemented: true, listedTests: TESTS, cases: "" })).toEqual([NO_SPEC_FILE]);
  });

  test("that names the spec file passes", () => {
    expect(checkContract(CONTRACT)).toEqual([]);
  });

  test("still holding the template's placeholder is reported for the placeholder alone", () => {
    const template = CONTRACT.replace(
      `- npm run test:vc -- --project=graphql --no-deps suite/${SPEC}`,
      "- <the commands that run the new specs>",
    );

    expect(checkContract(template)).toEqual([
      "contract: ## Verification still holds the template's <the commands that run the new specs>: write the command it stands for",
    ]);
  });
});
