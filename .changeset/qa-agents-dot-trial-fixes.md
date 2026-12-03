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

The suite that `vc-qa-agents init` writes splits `npm run codegen` into `codegen:rest` (the platform check and the REST
types) and `codegen:graphql`, and runs REST first: on a platform without xAPI the REST types are written before the
GraphQL step fails, and `npm run codegen:rest` leaves that step out. A suite written before keeps its own `codegen`
script and gets the two new ones on the next `init`.

The hook lets the read-only agents and the healer lead an allowed command with `CONFIGURATION=<name>`, or put it
after the output file of a listing, when `<name>` is a configuration of the suite (`<suiteDir>/configurations/<name>.json`),
so the judge can run `contract.mts check --implemented` and `prove-fails` in a suite with configurations. Another name,
a second assignment or any other variable is still refused. The facts need no new field: the configurations are the
suite's own files.
