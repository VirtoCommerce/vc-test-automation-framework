import { expect, test } from "@playwright/test";

import { checkContract, contractReferences } from "../../../.claude/checks/contract.mts";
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
    const twoWorkers = amendment(
      "A-2 the tests run on two workers",
      [
        "Cases: C-01, C-02",
        "Changes: ## Verification runs two workers",
        "",
        "#### Verification",
        "",
        `- \`npx playwright test --project=graphql --workers=2 suite/${SPEC}\``,
      ].join("\n"),
    );

    expect(workersOf(amended(PARALLEL_VERIFICATION, twoWorkers))).toEqual(["2"]);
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

const NOT_BUILDABLE_LINE = [
  "Cases: C-02",
  "Changes: C-02 is not buildable yet",
  "Not buildable: C-02: the stand has no minimum quantity",
  "",
  "The person agreed the stand cannot hold it.",
].join("\n");

test.describe("a case an amendment adds as not buildable yet", () => {
  test("is added by the amendment's Not buildable: line alone", () => {
    const contract = amended(amendment("A-1 at the minimum is not buildable yet", NOT_BUILDABLE_LINE));

    expect(checkContract(contract, { requireApproval: true })).toEqual([]);
    expect(contractReferences(contract).notBuildable).toEqual(["C-01", "C-02"]);
  });

  test("is never also listed in a restated Not buildable yet: the check says which form to keep", () => {
    const both = amendment(
      "A-1 at the minimum is not buildable yet",
      [
        NOT_BUILDABLE_LINE,
        "",
        "#### Not buildable yet",
        "",
        "- C-01: the stand has no tier prices",
        "- C-02: the stand has no minimum quantity",
      ].join("\n"),
    );

    expect(checkContract(amended(both), { requireApproval: true })).toEqual([
      'contract: amendment "A-1 at the minimum is not buildable yet" adds C-02 with its Not buildable: line, and ## Not buildable yet already lists it: an amendment adds a case with that line alone and never lists it in a #### Not buildable yet restatement',
    ]);
  });
});

const ORDERS = "tests/graphql/orders/orders.spec.ts";
const LISTS = "tests/graphql/lists/lists.spec.ts";

function run(specs: readonly string[], configuration = "lc", note = ""): string {
  const files = specs.map((spec) => `suite/${spec}`).join(" ");
  return `- \`CONFIGURATION=${configuration} npx playwright test --project=graphql ${files}\`${note}`;
}

const SERIES = run([SPEC, ORDERS, LISTS]);
const OTHER_STACKS = [run([LISTS], "eg"), run([LISTS], "et")];
const THREE_SPECS = BASE.replace(
  `- \`npx playwright test --project=graphql --workers=1 suite/${SPEC}\``,
  [SERIES, ...OTHER_STACKS].join("\n"),
);

function withAmendments(...entries: string[]): string {
  return `${THREE_SPECS}\n## Amendments\n\n${entries.join("\n")}`;
}

function verification(title: string, lines: readonly string[], approval: string | undefined = APPROVED): string {
  return amendment(
    title,
    ["Cases: C-01, C-02", "Changes: ## Verification", "", "#### Verification", "", ...lines].join("\n"),
    approval,
  );
}

function leftOut(title: string, specs: readonly string[]): string {
  return `contract: amendment "${title}" restates ## Verification without ${specs.map((spec) => `suite/${spec}`).join(", ")}, which the Verification before it runs: a restatement holds the whole section, so it keeps every spec file of the contract's tests (only a spec file that no longer exists may go) and adds the amendment's own series`;
}

const OWN_SPEC_ONLY = "A-3 the order's notification is found by its status";
const CATCH_UP = "A-4 the Verification covers every spec of the cases again";

test.describe("an amendment that restates the Verification keeps every spec file of the one before it", () => {
  test("a contract whose Verification no amendment restates passes", () => {
    expect(checkContract(THREE_SPECS, { requireApproval: true })).toEqual([]);
  });

  test("a restatement that names only the spec its amendment changes is refused, naming the specs it left out", () => {
    const contract = withAmendments(verification(OWN_SPEC_ONLY, [run([ORDERS], "kh")]));

    expect(checkContract(contract, { requireApproval: true })).toEqual([leftOut(OWN_SPEC_ONLY, [SPEC, LISTS])]);
  });

  test("a later restatement that names those specs again keeps the contract valid", () => {
    const contract = withAmendments(
      verification(OWN_SPEC_ONLY, [run([ORDERS], "kh")]),
      verification(CATCH_UP, [run([SPEC, ORDERS, LISTS], "kh"), ...OTHER_STACKS]),
    );

    expect(checkContract(contract, { requireApproval: true })).toEqual([]);
  });

  test("a pending restatement is refused on the planner's check, before the person approves it", () => {
    const pending = verification("A-8 a test of its own for the other answer", [run([SPEC])], undefined);

    expect(checkContract(withAmendments(pending))).toContain(
      leftOut("A-8 a test of its own for the other answer", [ORDERS, LISTS]),
    );
  });

  test("each restatement is compared with the one before it, and a command that names no spec file keeps none", () => {
    const narrow = verification("A-8 a test of its own for the other answer", [run([SPEC])]);
    const twoSpecs = verification("A-10 the search drops another order", [
      run([ORDERS, LISTS]),
      "- `CONFIGURATION=lc npx playwright test --project=graphql` (the whole leg once)",
    ]);
    const restored = verification("A-11 the Verification covers every spec again", [
      SERIES,
      "- `CONFIGURATION=lc npx playwright test --project=graphql` (the whole leg once)",
      ...OTHER_STACKS,
    ]);

    expect(checkContract(withAmendments(narrow, twoSpecs), { requireApproval: true })).toEqual([
      leftOut("A-10 the search drops another order", [SPEC]),
    ]);
    expect(checkContract(withAmendments(narrow, twoSpecs, restored), { requireApproval: true })).toEqual([]);
  });

  test("a restatement that moves a spec to other stacks, or names it by a shorter path, keeps it", () => {
    const moved = verification("A-1 the other stacks take it in the pipeline run", [
      SERIES,
      run([LISTS], "et"),
      "- the `eg` leg of the wave's pipeline run passes on `lists/lists.spec.ts`",
    ]);
    const shorter = verification("A-2 the series names the specs by their folder", [
      "- `CONFIGURATION=lc npx playwright test --project=graphql cart/cart-prices.spec.ts orders/orders.spec.ts lists/lists.spec.ts`",
    ]);

    expect(checkContract(withAmendments(moved, shorter), { requireApproval: true })).toEqual([]);
  });

  test("a spec file that no longer exists may leave the Verification", () => {
    const contract = withAmendments(verification(OWN_SPEC_ONLY, [run([ORDERS], "kh")]));
    const gone = `suite/${LISTS}`;

    expect(checkContract(contract, { requireApproval: true, specExists: (spec) => spec !== gone })).toEqual([
      leftOut(OWN_SPEC_ONLY, [SPEC]),
    ]);
  });
});
