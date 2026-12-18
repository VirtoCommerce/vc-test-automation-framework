# Contract: <ticket key, or area name> <short title>

<!-- Save as .qa/contracts/<ticket-key-or-slug>.md. The check ignores comments; leave them out of the file you write. -->

## Source

ticket: <key>

<!-- The first line is one of: `ticket: <key>`, `doc: <link or page>`, `area: <name>`, `gap: <gap id from the coverage report>`. Extra lines: the card path, the documentation pages, the explorer report. A line that names a file under `.qa/reports/` or `.qa/kb/` ends with the day you read it, `(<yyyy-mm-dd>)`, as in `explorer report: .qa/reports/explore-cart.md (2026-11-20)`; the check refuses one with no date, or one whose file changed after it. Read these files again before you ask for approval. -->

## Scope

- <behaviour under test, one line each, in the words of the criterion or the documented rule>

## Out of scope

- <what is not tested and why: another ticket, covered by an existing spec, needs a module the stand lacks>

## Existing coverage

- Covered: <criterion> by <spec file>
- Reusable building blocks: <names>
- Gaps: <what is missing>

<!-- What the repository's specs already cover and the building blocks that exist, found by searching them (`vc-plan-test-strategy` Step 2). A criterion already covered is listed here, not planned again. When the search finds nothing, say `None found` and what you searched. -->

## Cases

| Case | Technique | Project | Data role | Critical flow | Parameters | Oracle |
|---|---|---|---|---|---|---|
| <id> <what it shows> | <equivalence partitioning, boundary value analysis, decision table, state transition, pairwise, error guessing, negative, regression> | <a key of commands.test in the facts> | <a role from the facts> | <a flow of critical in the facts, or no> | <the request parameters that change the answer, with the values the case sends, or none> | ticket: <criterion> |

<!-- Critical flow names the flow of `critical` in the facts that the case belongs to, or `no`. Parameters states every request parameter whose value changes the answer (a quantity, a page size, a filter, a sort, a culture, a currency, a store) with the value this case sends; `none` only when the answer depends on none. A case that must be run on its own (state changes on an account the other cases share) says so here. A case without an account says `none` in Data role; several roles are separated by commas. Every Oracle cell starts with the source of the expected value: `ticket:`, `doc:`, `schema:` or `observed:`. Several sources are separated by `;`, each starting with its own prefix. An `observed:` part holds the value the explorer recorded and the report it is in, `observed: <value> (.qa/reports/explore-<slug>-observed.md)`, the value written as the report's line `- <case id>: <value> (` has it, except that a value holding `;` is put in double quotes and a `|` is written `\|` (the report keeps the raw value, never quoted or escaped); until it is recorded, write `observed: pending <what to observe>` with no report, which the check refuses. A case the explorer could not reach, which the person chose to observe at the expert's first run, says `observed: at first run <what to observe>`; the check accepts it only once the contract has its approval line, and the expert's amendment `A-n first-run values: <case id> = <value> (<report>)` must be approved before that value counts. A JSON string value is written without its JSON quotes. One row per case. -->

## Observed only

- <id> <what it shows>: characterization

<!-- List every case whose oracle is only `observed:`. Mark each `confirmed by <who>` (a person confirmed at approval that the observed behaviour is intended) or `characterization` (the test is written and named as a characterization test). Leave the section out when no case is observed-only. -->

## Stand needs

- Profile: <stand profile>
- Modules: <required modules, with the minimum version the cases rely on>
- Requirements: <per case, the other requirement options of the facts' testOptions it declares, with their values, or none>
- Data roles: <roles from the facts>

## Preconditions

- <case ids>: <what the cases need of the stand's data>; source: <seeded <collection>/<file> | seeded new <collection> | arrange | before the step | by the act>; differs: <the values that tell right from wrong, A ≠ B>

<!-- One line per precondition, or the single line `None`. Case ids are separated by commas. The source is where the data comes from (`vc-create-dataset`, Step 1): `seeded <collection>/<file>` reuses a dataset record, `seeded new <collection>` adds one, `arrange` creates it for the test, `before the step` sets state the stand can change on its own right before the step that needs it, `by the act` is what the code under test creates (removed with `…Later`). A seeded source needs `differs:`, the pair of values a wrong implementation would confuse. -->

## Building blocks

- Reuse: <existing documents, generated types, page objects, arrange methods, builders, dataset records>
- Add: <what must be created, in dependency order>

## Platform defects

- <case id>: <the defect, in one line>; <tracker link, or no ticket yet>

<!-- One line per case whose correct behaviour the platform is known to break, or the single line `None`. The test
asserts the correct behaviour and is marked as a known issue (`vc-framework-rules`, Platform Defects); a tracker link
becomes its `issue` annotation. Never a skip or a workaround. -->

## Not buildable yet

- <case id>: <why it cannot be built yet: the endpoint that does not exist, the live integration the stand lacks, the data the stand cannot hold>

<!-- Optional: leave the section out when every case can be built. Only a case the person agreed cannot be built yet
goes here, never one the planner decided alone; the contract's approval approves it. Its test is written and marked
`test.fixme(true, "<this reason>")` in its own untitled describe (`vc-framework-rules`, Failing Loudly), and the
judge counts it as approved-unbuildable, never as a failure. A case found unbuildable during implementation comes
through an amendment with a `Not buildable: <case id>: <reason>` line, which counts once that amendment is approved;
that line alone adds it, and no `#### Not buildable yet` restatement lists it too. A later approved amendment's
`Buildable again: <case id>` line makes such a case buildable again. A case is not buildable or a platform defect,
never both. -->

## Verification

- <the typecheck, lint (when the facts have one) and test commands from the facts, then the commands that run the new specs>

<!-- The run command names each spec file the contract adds or changes, never only its folder or a `--grep`: the check
refuses a Verification that names no spec file, because `--implemented` finds the contract's tests in those files. -->

<!-- Cases that change state on an account other specs of the suite also use run with `--workers=1`, in a series that includes those neighbouring specs: write the flag in the command here (`vc-framework-rules`, Shared Accounts). `reconcile-run` compares the run with the flags written here. -->

<!-- ## Approval
Left out until a person approves. Written only by that person, or by the session they answered, quoting their reply word
for word; never by an agent. One line, the bracket only when relayed:

Approved: <who>, <YYYY-MM-DD> (relayed: "<the person's exact words, several lines joined with / >")
-->

<!-- ## Amendments
Written only by the implementer when the contract turns out to be wrong. It stops and waits; a person approves, and the
approval line is written as under Approval.

### A-1 <what changes>

Cases: <the case ids it touches>
Changes: <the assertion, oracle or building block that changes, from and to>
Drops: <case ids no test will cover, only when it drops a case>

<why>

#### <the section it changes, only when it changes a section's text: Verification, Platform defects, Stand needs, Cases, ...>

<that section's whole new text, as it reads once the amendment is approved; a Verification keeps every spec file of
the one before it and adds the amendment's own series, and the check refuses one that leaves a spec out>

Approved: <who>, <YYYY-MM-DD>
-->
