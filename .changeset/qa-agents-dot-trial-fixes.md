---
"@virtocommerce/test-automation-framework": patch
---

Fixes from a client run of the QA agents with the suite in a subdirectory and several configurations.

`npx vc-qa-agents --help` (also `-h`, `help`, and `--help` after a command) prints the usage and changes nothing. Every
command but the usage refuses a directory below one that already holds the agents (`.claude/.vc-qa-agents.json`) or
their facts (`.qa/project.json`), and a subdirectory of a git repository: the agents live at the repository root, and
`npx vc-qa-agents init <suite directory>` writes a suite into a subdirectory.

`reconcile-run` reads only commands from the contract's Verification: a fragment that starts with an option, such as
"No `--workers=1`: every case creates its own customer", names a flag in the prose and is no longer read as a flag the
series must pass. A flag the contract requires is written inside its command, as the contract template says.

`introspect.mts graphql` says when the stand answers an empty schema, as a platform without xAPI does, and points at
the platform's installed modules, instead of failing with "unknown type: Query"; a schema it cannot build names the
reason.
