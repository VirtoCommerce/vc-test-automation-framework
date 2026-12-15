---
"@virtocommerce/test-automation-framework": patch
---

A project lists in `.qa/project.json` (`plannerPaths`) the files and directories the QA planner may write besides its
contract, such as a ledger a project skill has it keep. The hook allows exactly those, the reader refuses a spec, a test
file, a `.env` file or the kit's directories and checks that each exists, and a project skill that hands the planner
another file now meets a refusal that names the paths it may write.
