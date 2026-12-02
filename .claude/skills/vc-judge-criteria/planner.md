# Criteria: the planner's contract

Judged from the contract file and its source (the ticket card, the document or the area), never from the planner's
reasoning.

- `requirements-covered`: every acceptance criterion or documented rule of the source became a case row or an
  out-of-scope line with a reason. List each requirement with the row or line that holds it.
- `oracle-source-named`: every case's oracle names where its expected value comes from (`ticket`, `doc`, `schema` or
  `observed`), and the named source says what the case expects. An `observed` oracle is listed for confirmation and
  holds a value the report it names recorded.
- `preconditions-sourced`: every piece of data a case needs is a line of `## Preconditions` (or the section is `None`
  and the cases need no data), and each source follows the table of `vc-create-dataset` Step 1: `seeded` only for
  data nothing but the seed writes, `before the step` for state the stand can change on its own, `arrange` for data
  the test changes. Each `differs:` names two different values that a wrong implementation would confuse, one value
  alone or two equal values is a fail. A seeded line names the read that shows both values on the stand; a read the
  suite does not have is under `## Building blocks`, Add, or the criterion fails. Quote each doubtful line.
- `nothing-invented`: no case, rule or expected value is absent from the source, the schemas and what the explorer
  observed. Quote the source of any doubtful row.
