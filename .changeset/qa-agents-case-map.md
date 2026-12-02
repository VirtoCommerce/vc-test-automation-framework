---
"@virtocommerce/test-automation-framework": minor
---

A contract's cases are linked to their tests by the run record's `cases.txt` instead of case ids in test titles. The
framework rules already kept case ids out of titles at hand-over, while `contract.mts check --implemented`, run by the
judge and the reviewer, and `prune.mts` still found a case's tests by its id in a title, so a clean hand-over always
failed the check. The implementer now writes `.qa/runs/<contract-name>/cases.txt`, one `<case id> → <title>` line per
test and per row of a table-driven test. `check --implemented` requires a line for every case that is not dropped,
each title the own title of a test in a spec file of `## Verification`, and reports a title there that carries a case
id; `prune.mts` counts a contract finished when every case's mapped title is on the default branch. The write skills,
the expert, `vc-project-facts` and the guide say the same.
