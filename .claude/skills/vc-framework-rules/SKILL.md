---
name: vc-framework-rules
description: "The rules of the test framework itself, the same in every repository that uses it: spec structure, where a test goes and where it runs, arrange and cleanup, seeded data, waits, platform defects, cases not buildable yet, module gating, tests that target edge, isolated tests, working discipline and the order in which to read knowledge. Every agent reads this first"
---

## Framework Rules

These rules belong to the framework, not to a repository. They hold in every repository the agents work in: the
framework's own and any repository that builds its suite on `@virtocommerce/test-automation-framework`. What differs
between repositories comes from the project facts (skill `vc-project-facts`): the suite directory, the `layout` of
its files and the `testOptions` its tests set. Style and layout beyond the facts (naming, comments, wording,
formatting, where files go) come from the repository's own `CLAUDE.md` and README, its linter and formatter
configuration, and neighbouring files. The section "Example from the framework's own repository" at the end shows the
values of the repository the package is developed in; it is an example, never a rule, and never a source of paths or
names for yours.

**Precedence.** A framework rule beats a style rule. The repository's own style beats the framework repository's
default style. A repository's `CLAUDE.md` overrides a framework rule only where it names the section it overrides
(`overrides vc-framework-rules "Platform Defects"`), and only in that repository; a client rule that contradicts a
section it does not name is a conflict, not an override. When two rules seem to conflict, stop and ask; do not pick
one silently.

**The suite directory.** The suite the agents work on is `suiteDir` in the project facts. Spec paths are
repo-relative and every Playwright command on the suite is `<playwright> --no-deps <spec paths> --project=<name>`,
`<playwright>` being the facts' `playwright` (the suite's launcher and `--config=<suiteDir>`). `--no-deps` keeps a run
from seeding the stand again: seed once with `commands.seed` before the first run and after a change to the seed data.

## Working Discipline

- Think before testing. State what the behaviour is, how it can be observed and what would prove it wrong. If the
  request has two readings, ask, or name the reading you took.
- Write the simplest spec that proves the behaviour. No helper, parameter or abstraction nobody asked for.
- Change surgically. Touch only the lines the task needs, match the file around them, and mention unrelated
  problems instead of fixing them.
- Define success first, as something that can be checked: a command that passes, a count that matches, a record that
  is gone. Loop until the check passes; do not declare success from reading code.
- Root-cause every failure. No retries, no waits added until it passes, no case-specific workaround.
- Know whose stand it is. `node .claude/checks/stand.mts` prints `mode:`. On a `shared` stand (`STAND_MODE=shared` in
  the suite's `.env`: another team's environment) you only read: the schema, anonymous answers, `--list`, the unit
  tests, the browser. Never seed it, run a spec on it, `arrange` on it or send a request that writes; the hook refuses
  them for every caller. Seed and run on a `throwaway` stand, one the suite brings up and throws away.

## Reading Order for Knowledge

1. Read the knowledge snapshot first. Its directory is `knowledgeDir` in the project facts (skill `vc-project-facts`).
   Each entry carries its capture date.
2. Call the live service (tracker, documentation, platform, frontend) only when the snapshot cannot answer, or when
   the entry's date makes it unsafe to rely on.
3. After a live call, update the snapshot with what you learned and the capture date. Never copy credentials or
   masked values into it.

## Spec Structure

- `test` and `expect` come from the suite's fixtures entry (the module its existing specs import them from), never
  from `@playwright/test`, except in unit tests.
- One `test.describe("<topic> (<who>)")` per identity: `(<a role from roles>)`, `(anonymous)`, or the name the
  repository's existing specs use for another identity; when there is none, ask the person. The `"<topic> (<who>)"`
  describe format and the step wording below are structural formats that belong to the framework, so they are not the
  "naming and wording" style that the repository decides.
- Options are set only with `test.use` on the describe, and only the options of the facts' `testOptions`, each the
  way its `set` shows: who acts through the options of kind `identity`, what the test needs of the stand through those
  of kind `requirement`. Without `testOptions` in the file the suite has `modules` alone. No wrapper functions around
  `test.use`.
- A test title names the behaviour, never where it came from or how it is checked: no case id from a contract or plan
  (`C-01`, `[TC-3]`), no ticket key, no HTTP status code, no feature-flag or setting identifier, in the title, in a
  table row's title, or in a template that builds the title. The contract's case and its tests are linked in the
  run record's `cases.txt` (`vc-project-facts`), one `<case id> → <title>` line per test, which the implementer writes
  with the tests and `contract.mts check --implemented` reads.
- Every phase is a `test.step`: `"arrange: …"`, `"act: …"` or `"assert: …"`; `"act and assert: …"` for one call
  whose answer is the assertion. `cleanup:` steps are not written by hand: `arrange` adds them after the test.
- Setup happens in the test body through `arrange`. A `test.beforeEach` arranges only what every test of its describe
  shares.
- No conditional logic and no `as` casts in specs. Repeated cases are one table-driven test whose rows may hold small
  lambdas.
- A read that several tests of one spec repeat may be a `function` declaration at the end of the spec, such as
  `pricelistOf(api, id)`. A read that several specs need goes to the suite's shared code (the directory of its kind in
  `layout.layers`, else where neighbouring specs keep it); setup that several specs need becomes an `arrange` method.
- No raw selectors in specs. Add them to the page objects.
- A spec explains itself through its titles and steps. The context a comment would carry (where a case comes from,
  why a test is shaped the way it is, the full story of a blocker or an environment quirk) goes to the knowledge
  snapshot (`knowledgeDir`), in the same change. Which short comments a spec may keep is the repository's style.

## Where a Test Goes and Where It Runs

- A spec goes where the facts' `layout.specs` pattern for its kind puts it, named after the behaviour that owns it:
  the platform module or feature whose rule the test checks, not the noun in its title. One spec per owning behaviour;
  a new case of that behaviour joins its spec. A building block goes to the directory of its kind in
  `layout.layers`. Without `layout`, follow the repository's `CLAUDE.md`, README and neighbouring specs.
- Never place a test per configuration, tenant or stand: no directory, file, describe, project or tag named after
  one, and no copy of a spec for another. The suite runs once per configuration of the same solution, and one test
  serves every configuration that meets what it needs.
- A test declares what it needs of the stand (its stand profile) with the `requirement` options of `testOptions`, on
  its describe: a module, a feature flag in a state, data seeded for a configuration. The suite skips it, with the
  reason, wherever the stand does not meet them. Never a branch on the configuration inside a test, and never a
  `test.skip` on a stand value.
- A test whose subject is a switch (a feature flag, a setting, a module turned on or off) asserts the switch: it reads
  or sets the state it is about and fails when that state is wrong. It never declares that state as a requirement,
  which would make a flipped switch skip the test silently. A requirement is what a test needs, never what it tests.

## Layers and Imports

- Imports follow the layer configuration of the repository; the linter enforces it, do not work around it. The
  framework never imports suite code, and the suite imports the framework only by its package name,
  `@virtocommerce/test-automation-framework/<area>`.
- Generated code (GraphQL documents and types, REST types) is never edited by hand; regenerate it.

## Data, `arrange` and Cleanup

- Read seeded data from the dataset; a spec may name a dataset id as a constant. Create what the test changes with
  `arrange`, which removes it after the test, last first, so tests have no teardown code.
- A test that changes the acting customer's own state (cart, lists, addresses, locks) uses a customer created for the
  test, never a dataset user: an `identity` option or an `arrange` customer method that creates one, if the suite has
  them; where it has neither, add the `arrange` method that creates the customer (below); where there is no
  `arrange` layer, Shared Accounts applies.
- REST administration tests run as `roleFor.admin`, the role the project facts name for administration; the facts may
  name none, and then who administers is a scope question for the person. A test that
  locks, deletes or changes the password of the acting user creates its own user through `arrange`.
- When the create is the action under test, register its removal with the `…Later` method of `arrange`: before the
  act when a builder gave the draft a client-side id the platform keeps, right after the act when the platform assigns
  the id, and always before the first assertion. `…Later` methods create nothing.
- Data `arrange` has no method for gets a new `arrange` method, never teardown code in the spec.
- **A client suite with no `arrange` layer** (the repository has none and the person did not ask for one) replaces
  the rules above that name `arrange` with this one: the test removes what it created in a `finally`, last created
  first, and never fails from inside the `finally`. A removal that throws is caught and reported with a `leaves data`
  annotation that names the record, so it cannot hide the test's own failure; data the test cannot remove is reported
  the same way.
- Seeded data is held to three rules, whoever writes it:
  - **Its shape is the real source's.** A record goes through the endpoint the real source of that data uses to
    fill the stands (an integration feed, an import), with the fields and values that source sends. The reference is
    a sample of that source or the feature's documentation; a field neither shows is left out, never invented. A value
    no real source carries makes a test prove behaviour that never happens.
  - **It tells right from wrong.** For every behaviour a test checks, a wrong implementation must make the test fail
    on this data. Seed the pair that differs (two records whose values must not be confused, a limit below the
    available quantity, a specific price different from the base one); equal values on both sides of a distinction
    under test are a data defect.
  - **A failing test may add a missing precondition, never change data to pass.** A test that fails because a record
    it needs is missing gets it added to the dataset. A test that fails on its assertion is a defect or a wrong
    expectation, never a reason to edit the seeded values until it passes; this is the data side of "Never change an
    expected value" (Assertions).
- Find records by search criteria, never by "is listed in the first N" windows. Assert on the test's own records,
  never on a whole shared list.
- Prove a deletion by reading the record by id (the read returns `undefined` or 404), not by a search.
- A test that leaves data it cannot remove says why in a `leaves data` annotation.
- Respect the stand profile's data modes and `owned` marks where the profile provides them: change only data the
  profile marks as owned. Where it does not yet, let `arrange` remove everything created and change nothing
  platform-wide outside the isolated tests.

## Shared Accounts

- Where a customer cannot be created for the test (a client suite with one shared dataset shopper), the cases that
  change state on that account (cart, lists, addresses, locks) run with `--workers=1`. The contract's `## Verification`
  command carries the flag, and so does every series. `test.describe.configure({ mode: "serial" })` is not enough: it
  orders one describe in one worker, while `--repeat-each` and other specs still use the account in parallel workers.
- The series also includes the neighbouring specs that use the same account, so a collision with them shows.

## Isolated Tests

- Tests that change platform-wide state (global settings, store access, the search index, a restart) are the only
  tests allowed to change state that other tests share. They live in the suite's isolated directory (its pattern in
  `layout.specs`, the project `isolated` with one worker), and their describe carries `{ tag: DESTRUCTIVE_TAG }` from
  `@virtocommerce/test-automation-framework/core`.
- They run only when `RUN_DESTRUCTIVE_TESTS` is on, in a run of their own (the facts' `commands.test["isolated"]`),
  never next to the other projects.
- They still change state only through `arrange` methods that restore it, and wait for the change to take effect.

## Layers of Testing

- A UI test checks the UI. Data rules (search semantics, prices, scopes, validation) are checked once through the API.

## Waiting

- Index-backed reads lag. Wait in `arrange` through its index-wait methods. In an assertion, use
  `expect.poll(…, { timeout })` or `expect(…).toPass({ timeout })`, with the suite's index-lag constant
  (`INDEX_LAG_TIMEOUT_MS`) if it has one, else one named constant that it declares once. Inside `arrange` and shared
  code, wait with the suite's `pollUntil(read, isDone, describe, timeoutMs)` if it has one, else with `expect.poll`
  there too, never a hand-written loop.
- Never `waitForTimeout`, `networkidle` or a sleep. A browser action waits for the state or the response it causes.

## Failing Loudly

- Missing data fails loudly, with the framework's helper for it (`requireFields(value, [...], label)`,
  `requireDefined(list, label)`) or, where it has none, a check that throws with a label; never `?? ""`, `?? []` or
  `?? 0`.
- A test checks the state it relies on instead of assuming it: the stored value its assertions build on, the format
  of the answer, the length of a window it reasons about. A value read at run time gets a sanity check before an
  assertion is built on it. Seeded or configured data can be overwritten by an integration, a job or a migration; the
  failure this guards against is a test that stays green after it stopped testing.
- A skipped test without a reason is a failure. A test skips only through a `requirement` option of `testOptions`
  (`modules`: a required module is missing or outside its versions) or the stand profile; never `test.skip`.
  `test.fail` marks only a known platform defect (Platform Defects).
- `test.fixme` marks only a case the approved contract lists as not buildable yet (`## Not buildable yet`, or an
  approved amendment's `Not buildable:` line, unless a later approved amendment's `Buildable again:` line lifts it,
  and then its test runs): `test.fixme(true, "<the contract's reason>")` as the first line of an
  untitled describe that holds that case's test alone, so it marks that test and nothing else, and no fixture of it
  runs. The reason is the contract's, word for word, with no case id, like the title. The test is still written, its
  title naming the behaviour, its body as far as it can be written and type-checked, and the implementation report
  links it to its case like any other. Never `test.fixme` inside a test body, for a case a person did not approve,
  for a platform defect or for a test that merely fails; the one exception is a test a tracked deadlock hit
  (Platform Defects).

  ```ts
  test.describe(() => {
    test.fixme(true, "<the reason the contract gives>");

    test("<the behaviour the case shows>", async ({ api }) => {
      …
    });
  });
  ```

## Assertions

- Expected HTTP errors: the client never throws on a status, so check it:
  `expect(response.status).toBe(400)` and `expect(response.text).toContain(reason)`, or `response.errorJson<T>()` to
  read the error body. Success bodies go through `expectOk().json<T>()`, which fails on any other status.
- Expected GraphQL errors: `execute` throws a `GraphqlError` whose message lists each error as `[CODE] message`, so
  `rejects.toThrow("[CODE]")`; `executeRaw` returns `data` and `errors` for partial data or several errors.
- Never change an expected value or assertion to make a test pass against the build.

## Platform Defects

- A test asserts the correct behaviour. When the platform gets it wrong, the expectation stays as it is: no edited
  expectation, no retry, no `test.fixme` (but for a tracked deadlock, below), no skip and no symptom workaround.
- A new defect stays failing until a person confirms it: listed under `## Platform defects` of an approved contract,
  or confirmed in the review.
- A confirmed defect that fails every time becomes a known issue: the test gets `PLATFORM_DEFECT_TAG`, the ticket as
  an `issue` annotation when one exists, and `test.fail(true, "<ticket>: <defect>")` as the first line of its body.
  The test keeps running; it passes while the defect is there and fails as soon as the platform is fixed, which is the
  signal to remove the mark.

  ```ts
  test("anonymous visitors cannot list the coupons", {
    tag: PLATFORM_DEFECT_TAG,
    annotation: { type: "issue", description: "<tracker URL of the ticket>" },
  }, async ({ shopper }) => {
    test.fail(true, "<ticket>: anonymous visitors can list the coupons");
    …
  });
  ```

- A defect that hits whichever test runs at the moment, such as a database deadlock, cannot be marked by its
  signature. A test it hit, once a person confirms the defect and its ticket, gets `test.fixme(true, "<ticket URL>")`
  as the first line of its body, so the run stays green and the report names the ticket. The mark comes off when the
  ticket is fixed; a test it hits later gets the same mark, again on a person's word.

  ```ts
  test("create a category", async ({ api, arrange }) => {
    test.fixme(true, "<tracker URL of the ticket>");
    …
  });
  ```
- A parked test never runs, so its case cannot be proved to fail. The judge counts it as a parked defect, apart from
  the proofs, only when the case is under `## Platform defects` of the effective contract (an approved amendment may
  restate that section). The same holds for a test parked in a repository's own form where its `CLAUDE.md` overrides
  this section. A parked test whose case the contract does not list there is unproven.
- `test.fail` is never used for anything else, and only the expert adds it, for a confirmed defect; the healer never
  does.

- Other annotations explain facts the test cannot avoid, such as `leaves data` or `database difference`; they never
  excuse a failure.

## Optional Modules

- A test that needs an optional module, or a module version, declares it on its describe with the `modules` option, such as
  `test.use({ modules: { pickup: MODULES.pickup } })` (`MODULES` is the suite's own list of modules and versions,
  where it has one). The test is skipped where the module is missing or outside its
  range (`minVersion` inclusive, `beforeVersion` exclusive), and the skip reason names the module. The seed manifest
  uses the same `MODULES` entries, so a collection the seed skips and the tests that read it skip for the same reason.
- An inner `test.use` replaces the outer `modules`; spread them to keep both. The same holds for every requirement
  option whose value is a record.
- Keep that module's GraphQL fields out of shared fragments.
- A frontend test of a feature that only newer frontends have declares it with the `frontendFeatures` option, as
  `modules` is declared, such as
  `test.use({ frontendFeatures: { organizationSwitcher: FRONTEND.organizationSwitcher } })` (`FRONTEND` sits next to
  `MODULES`, where the suite has it). The test is skipped where the frontend is older or
  serves no version, and the skip reason names the feature.

## Tests Target Edge

- Tests are written for the edge versions of the platform and its modules. Never adapt a test or an expectation to an
  older (stable) platform. When a test relies on a newer fix or feature, raise that module's `minVersion` so older
  platforms skip it.

## Example from the framework's own repository

The suite of the repository the package is developed in (`virtocommerce/`), as an example and not a rule; your
repository's values come from its facts, its `CLAUDE.md` and README, and its files.

- `suiteDir` is `virtocommerce`; fixtures entry `virtocommerce/fixtures/index.ts` (`@fixtures`); `testOptions` `user`,
  `shopperAs`, `modules`; module constants `MODULES` in `virtocommerce/modules.ts` (`@modules`), each `minVersion` the
  release of the newest feature the suite uses from that module; no `minVersion` where any version works.
- Describe identities: `(anonymous)`, `(store administrator)` (its `roleFor.admin`, `user: STORE_ADMINISTRATOR`),
  `(customer of their own)` for `shopperAs: "customer"` or `arrange.customers.customer()`, `(signed-in customer)`
  for a dataset shopper, and `(platform admin)` for the admin UI signed in as `ADMINISTRATOR`.
- `arrange` domains: `customers`, `carts`, `orders`, `catalog`, `pickup`, `content`, `platform`, `mailbox`,
  `security`, `pricing`, `marketing` (`virtocommerce/arrange/`). Index-wait methods:
  `arrange.customers.searchableMemberships`, `arrange.customers.lockMemberships`, `arrange.pickup.pickupLocations`,
  `cartPickupLocations`, `productPickupLocations`.
- `requireFields`, `requireDefined`, `uniqueId` (the framework's `core`), `pollUntil`, `INDEX_LAG_TIMEOUT_MS`
  (`@support/poll.ts`); `expect(cart).toHaveConsistentTotals()` from `@fixtures`.
- Shared code in `support/`; isolated specs in `tests/isolated/{restapi,graphql}/`, run by `npm run test:vc:isolated`.
- Place by module: users and accounts are `security`, not `customer`.
- Layers: `.biome/layers.json`; the tables are in its `CLAUDE.md` "Layers".
