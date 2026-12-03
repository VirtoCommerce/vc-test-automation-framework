---
"@virtocommerce/test-automation-framework": patch
---

Fixes from a client run of the QA agents with the suite in a subdirectory and several configurations.

`npx vc-qa-agents --help` (also `-h`, `help`, and `--help` after a command) prints the usage and changes nothing. Every
command but the usage refuses a directory below one that already holds the agents (`.claude/.vc-qa-agents.json`) or
their facts (`.qa/project.json`), and a subdirectory of a git repository: the agents live at the repository root, and
`npx vc-qa-agents init <suite directory>` writes a suite into a subdirectory.
