---
"@virtocommerce/test-automation-framework": minor
---

The QA agents get a skill for test data, `vc-create-dataset`. The planner decides where each precondition of the
cases comes from in a new required contract section, `## Preconditions`: one line per precondition,
`- <case ids>: <what is needed>; source: <source>; differs: <A ≠ B>`, or the single line `None`. The source is a
dataset record to reuse (`seeded <collection>/<file>`), one to add (`seeded new <collection>`), `arrange`,
`before the step` (state the stand can change on its own, set and checked right before the step) or `by the act`;
a seeded source names the values that tell a right implementation from a wrong one. `contract.mts` checks the
section. The implementer builds it with the skill: reuse a record that already holds the precondition, add the
collection, its seed settings and records in the real source's shape, without identifiers the platform assigns,
place them in the shared layer or a configuration's layer where the repository's `CLAUDE.md` splits the dataset into
layers, then seed twice, run the repository's steps after a seed and let each test check the precondition it relies on.
That check covers both sides of the pair, the side a case does not expect too, so a case that expects the base value
cannot pass while the overriding record is missing; a read the suite does not have yet is a building block to add.
The asserted field must be one a wrong implementation changes, found by reading the stand's answer for both sides of
the pair. `contract.mts check` also fails on a `<…>` placeholder of the template left in `## Verification`.

The data is reviewed like the tests. The judge answers two new criteria, checked by `judge-verdict.mts` like the
others: `preconditions-sourced` for the planner (each precondition's source follows the skill's table, each
`differs:` names two different values and the read that shows them) and `seeded-data-tells` for the expert (the
seeded pair is in the dataset with different values, the test checks both on the stand, reads them from the dataset
and asserts the field a wrong implementation changes). The reviewer's
checklist gets a Dataset item: the record answers a precondition, has the real source's shape with its reference in
the knowledge snapshot, no platform-assigned identifier or expiring date, changes nothing another test reads, seeds
twice without duplicates and sits in the right layer.

`node .claude/checks/introspect.mts rest` now ends each operation line of `schema-rest.txt` with the operation's
request body type and adds one `type <name> | <field>:<type>[,required] …` line per schema type (`allOf`, `oneOf` and
`anyOf` resolved), so the skill takes a collection's endpoint and body from the stand's own schema; the schema says
what an endpoint accepts, while the real source's sample still decides which fields a record holds.
