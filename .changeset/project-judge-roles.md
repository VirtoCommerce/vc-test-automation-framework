---
"@virtocommerce/test-automation-framework": patch
---

`judge-verdict.mts check` accepts the judge roles a project registers in `.qa/project.json` (`judgeRoles`: each role
with its criteria file) and checks their verdicts with the same shape rules against that file's criteria, read under
its `Criteria` heading when it has one. An unknown role is refused with the roles the check knows, and how to add one.
