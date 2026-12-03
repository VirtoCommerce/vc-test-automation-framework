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

The shared-stand guard judges each command of a chain in the repository it runs in, found from the shell's directory
and moved by `cd`, `pushd`, `Set-Location` and npm's or pnpm's `--prefix`, `--dir` or `-C` (Git Bash's `/c/...` paths
included), instead of the repository the session was opened in. A session in one repository no longer gets another
repository's `STAND_MODE` for `cd <other repository>/suite && npm run test:unit`, and a command that moves onto a shared
stand from a throwaway one is now refused. A directory outside every repository with facts keeps the session's stand.
The facts' unit tests are also known by their npm script run alone (`npm run test:unit` in the suite's directory).

`prove-fails` proves an assertion that lives in a helper the test calls, such as a service class method, with
`--in=<file>`: it changes that file's `expect(...)` on the line given and runs the test from the spec, and prints the
changed `file`. A test that never reaches the helper's assertion still passes (`failed: false`). In the spec and in a
helper alike, a change that fails the test inside an `arrange:` step is refused, read from the steps of the run. The
hook lets the judge pass one `--in` with a repository path that is no `.env` file and not under `.qa/`, and the judge
follows the case's `assert:` step into its helper instead of reasoning.
