---
"@virtocommerce/test-automation-framework": patch
---

A project declares its own read-only scripts in `.qa/project.json` (`readOnlyScripts`), and every QA agent the hook
restricts may run them as `node <path> <words>`: a project skill that has the planner run an inventory script no longer
meets a refusal. The reader checks that each is a Node script of the repository, outside the kit's checks and hooks.
The planner's refusal now says that a probe, like any test run, belongs to the explorer: what only a run can tell is an
`assumed:` line or an `observed: pending` oracle.
