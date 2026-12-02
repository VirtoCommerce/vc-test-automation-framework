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
The asserted field must be one a wrong implementation changes, found by reading the stand's answer for both sides of
the pair.

`node .claude/checks/introspect.mts rest` now ends each operation line of `schema-rest.txt` with the operation's
request body type and adds one `type <name> | <field>:<type>[,required] …` line per schema type (`allOf`, `oneOf` and
`anyOf` resolved), so the skill takes a collection's endpoint and body from the stand's own schema; the schema says
what an endpoint accepts, while the real source's sample still decides which fields a record holds.
