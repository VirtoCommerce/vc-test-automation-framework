---
name: vc-plan-implementation
description: "Write the contract: the file at .qa/contracts/<key-or-slug>.md that holds the source, scope, case matrix, stand needs, building blocks, platform defects and verification, checked by a script and approved by a person before anything is implemented"
argument-hint: "<ticket-key | spec-link | area | gap-id>"
---

## Writing the Contract

The contract is the only hand-off from the planner to the implementer: the implementer receives its path and nothing
else, and the reviewer receives it with the diff. Read `vc-framework-rules` and `vc-project-facts` first.

## Step 1: Start from the Matrix

Take the case matrix from `vc-plan-test-strategy`. If it does not exist yet, run that skill first.

## Step 2: Fill the Template

Copy `contract-template.md` (next to this file) to `.qa/contracts/<ticket-key-or-slug>.md`, which is git-ignored, and
fill every section:

- **Source**: first line `ticket: <key>`, `doc: <link>`, `area: <name>` or `gap: <id>`. A line that names a file under
  `.qa/reports/` or `.qa/kb/` (the explorer report, the card) ends with the day you read it, `(<yyyy-mm-dd>)`. The check
  refuses a missing date and a file that changed after it; read these files again before you ask for approval, never
  rely on what an earlier step told you about them.
- **Scope** and **Out of scope**: what is tested, and what is not and why.
- **Existing coverage**: the specs that already cover a criterion and the building blocks that exist (`vc-plan-test-strategy`
  Step 2), or `None found` and what you searched.
- **Cases**: the matrix. `Critical flow` is a flow of `critical` in the facts, or `no`. `Parameters` states every request
  parameter whose value changes the answer (a quantity, a page size, a filter, a sort, a culture, a currency, a store)
  with the value the case sends, or `none`. Every oracle starts with `ticket:`, `doc:`, `schema:` or `observed:`; every data role is a
  role from the facts or `none`. An `observed:` part holds a value the explorer recorded and its report,
  `observed: <value> (.qa/reports/explore-<slug>-observed.md)`, the value exactly as the report's line
  `- <case id>: <value> (` has it (in double quotes when it holds `;`, a `|` written `\|`). The check refuses one
  without a report (`observed: pending <what>` included), and one whose report does not exist or does not hold that
  line. `observed: at first run <what>` (the person chose to observe at the expert's first run) passes only with the
  `## Approval` line, and never with `--implemented`. The expert pins the value it saw and stops with an amendment
  `A-n first-run values: <case id> = <value> (<report>)`; a `(first run)` value passes only once that entry is
  approved.
- **Observed only**: every case whose oracle is only `observed:`, marked `characterization` or `confirmed by <who>`.
- **Stand needs**: profile, required modules (with the minimum version the suite relies on) and data roles, and what
  each case requires of the stand through the facts' `testOptions` of kind `requirement` (modules, a feature flag in a
  state, data seeded for a configuration): the stand profile a test declares, never a configuration, tenant or stand
  it is written for (`vc-framework-rules`, "Where a Test Goes and Where It Runs").
- **Preconditions**: the data each case needs and its source, decided here and approved with the contract
  (`vc-create-dataset`, Step 1): `seeded <collection>/<file>`, `seeded new <collection>`, `arrange`, `before the step`
  (state the stand can change on its own) or `by the act`; a seeded source names in `differs:` the values that tell
  right from wrong, and the read that shows both on the stand; a read the suite does not have yet is a building
  block to add. `None` when the cases need no data.
- **Building blocks**: what to reuse and what to add, in dependency order, naming the existing file each addition
  follows and the skill to use. Never propose a new file when an existing one can be extended. Never ask for case
  ids in test titles (`vc-framework-rules`, Spec Structure).
- **Platform defects**: each case whose correct behaviour the platform is known to break, with the defect and its
  tracker link, or `no ticket yet`; `None` when there is none. Its test asserts the correct behaviour and stays
  failing, with the link as an `issue` annotation.
- **Not buildable yet** (optional): a case that cannot be built yet (an endpoint that does not exist, a live
  integration the stand lacks, data the stand cannot hold), as `- <case id>: <reason>`. Only a case the person agreed
  to: ask, never decide alone; without an answer the case stays a case and the question goes into the approval
  question. The contract's approval approves the section. Its test is written and marked `test.fixme`
  (`vc-framework-rules`, Failing Loudly); the judge counts it as approved-unbuildable. A case is not buildable or a
  platform defect, never both.
- **Verification**: the typecheck, lint (when the facts have one) and test commands from the facts, then the commands
  that run the new specs. The run command names each spec file the contract adds or changes
  (`tests/ui/orders/order-history.spec.ts`), never only a folder or a `--grep`: `--implemented` finds the contract's
  tests in those files, and the check refuses a Verification that names none.

## Step 3: Order the Building Blocks

Build in dependency order: generated or declared interfaces first (operations, generated types), then page objects,
then data (records, builders, `arrange` methods), then specs. Every record a test creates comes from `arrange`, which
removes it after the test; data the code under test creates has its `...Later` removal in the plan, registered right
after the act.

## Step 4: Check

Run `node .claude/checks/contract.mts check .qa/contracts/<file>.md`. It prints `ok <file>` or one line per problem.
Fix the contract until it passes; never edit the facts to make it pass.

## Step 5: Amendments

When implementation shows the contract is wrong, the implementer stops the cases concerned and adds an `## Amendments`
entry: a `Cases:` line with the case ids it touches, a `Changes:` line with the assertion, oracle or building block
that changes (from and to), a `Drops:` line with the cases no test will cover when it drops one, a
`Not buildable: <case id>: <reason>` line for a case that cannot be built yet, and the reason. An amendment that
changes the text of a section (`## Verification`, `## Platform defects`, `## Stand needs`, `## Cases`,
`## Building blocks`, `## Preconditions`, `## Not buildable yet`, `## Observed only`, the scope sections) restates the
whole section after the reason, under a `#### <section>` subheading, up to the next subheading or the approval line;
`## Source`, `## Approval` and the amendments themselves are never restated. A `#### Verification` restatement keeps
every spec file the Verification before it runs and adds the amendment's own series. It keeps them even when the
amendment changes one spec, because the other specs may import the code it changes. Only a spec file that no longer
exists may go: the check refuses a restatement that leaves out any other. A case that cannot be built yet is added
by the `Not buildable:` line alone: a `#### Not buildable yet` restatement changes only the entries the section already
lists, and never names a case a `Not buildable:` line adds (the check fails a case counted twice). A case becomes
buildable again by a later amendment's `Buildable again: <case id>` line, one case per line, once that amendment is
approved: it lifts a case of `## Not buildable yet` or of an earlier approved amendment's `Not buildable:` line (the
check refuses a line that lifts a case not buildable at that point), its test loses its `test.fixme` and runs, and an
amendment after it may make the case not buildable again with a new `Not buildable:` line. Every check, the
judge and the reviewer read the effective contract: the base with each approved amendment's restatements applied in
the order written, the later of two winning; its cases not buildable yet are the effective `## Not buildable yet`
entries and the approved amendments' `Not buildable:` lines, less those a later `Buildable again:` line lifts. It
counts only with an `Approved: <who>, <date>` line; an unapproved amendment, or one without `Cases:` and `Changes:`,
fails the check. The base contract's approval is
one such line under `## Approval`. Either line may end `(relayed: "<the person's words>")`. Only a person writes it,
or a session quoting the person's words verbatim (several lines joined with " / "); the planner and the implementer
never write it.

## Example from the framework's own repository

The suite of the repository the package is developed in, as an example and not a rule; your repository's values come
from its facts, its `CLAUDE.md` and README, and its files.

All paths are in the suite directory `virtocommerce/`.

| Artifact | Location | Pattern reference |
|---|---|---|
| GraphQL operation | `graphql/operations/<area>/<name>.graphql` | `graphql/operations/cart/add-item.graphql` |
| REST types | `rest/generated/platform.ts`, generated, never edited | `tests/restapi/security/api-keys.spec.ts` uses them |
| Frontend page | `pages/frontend/pages/<area>/<name>-page.ts` and a `Frontend` factory method | `pages/frontend/pages/cart/cart-page.ts` |
| Builder | `builders/<domain>.ts` | `builders/pricing.ts` |
| Arrange method | `arrange/<domain>.ts` | `arrange/pricing.ts` |
| Seed record (`/vc-create-dataset`) | `dataset/data/<collection>/*.json` | neighbouring files |
| Optional module | `modules.ts` (`MODULES`) | existing entries |
| REST spec | `tests/restapi/<platform-module>/<topic>.spec.ts` | `tests/restapi/pricing/pricelists.spec.ts` |
| GraphQL spec | `tests/graphql/<area>/<topic>.spec.ts` | `tests/graphql/cart/cart-items.spec.ts` |
| Frontend e2e spec | `tests/e2e/frontend/<area>/<topic>.spec.ts` | `tests/e2e/frontend/cart/cart.spec.ts` |

- Order: `.graphql` documents then `npm run codegen:vc`, page objects, dataset records then `npm run seed:vc` and a
  reindex, builders, `arrange` methods, specs.
- Skills for the implementer: `/vc-create-dataset`, `/vc-create-graphql-layer`, `/vc-create-ui-layer`, `/vc-write-graphql-test`,
  `/vc-write-rest-api-test`, `/vc-write-security-test` (no session, wrong role, another customer's object, headers, input
  validation), `/vc-write-e2e-test`. REST calls use the generated types directly; there is no REST client layer.
