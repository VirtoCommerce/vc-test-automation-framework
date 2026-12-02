# QA Coverage

Spawn the `vc-qa-coverage` agent once to list what the stand offers, what the tests cover, and rank the gaps. It is
read-only and writes only a local report under `.qa/reports/`.

`$ARGUMENTS` optionally limits the scope to a module, a page or an API area. No arguments: the whole stand.

First run `node .claude/checks/prune.mts` without flags: a dry run that removes and fetches nothing and lists what a
prune would remove (finished work under `.qa/`: a contract whose cases are all done on the default branch, with its
run record, verdict and observed report) and what it would ask about. Keep its last line (`prune: …`). Show its
removable and `ask` lines to the person as one list; only on their yes run `node .claude/checks/prune.mts --yes`,
adding `--include-stale` for the `ask` lines they accepted, and `--fetch` only when they ask for it. The coverage run does not wait for that answer, and a
`not reached` line or a failed check never stops it.

Dispatch the agent fresh with the scope and nothing else. Show the report path, the ranked gaps with their ids, and
the metrics. Do not plan anything; end with:
```
<the prune: line>
Report: .qa/reports/<file>
Next: /vc-qa-plan <gap id> to plan tests for a gap.
```
