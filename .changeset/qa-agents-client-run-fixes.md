---
"@virtocommerce/test-automation-framework": patch
---

Fixes from a client run of the QA agents with the suite in a subdirectory and several configurations.

`npx vc-qa-agents --help` (also `-h`, `help`, and `--help` after a command) prints the usage and changes nothing. Every
command but the usage refuses a directory below one that already holds the agents (`.claude/.vc-qa-agents.json`) or
their facts (`.qa/project.json`), and a subdirectory of a git repository: the agents live at the repository root, and
`npx vc-qa-agents init <suite directory>` writes a suite into a subdirectory. A directory with its own `.git` (a
repository or a worktree nested in another) is a root, and a git repository at the home directory does not count.
`uninstall` and `doctor` still run in a directory that holds the agents, so an install in a subdirectory can be
removed.

`reconcile-run` reads only commands from the contract's Verification: a fragment that starts with an option, such as
"No `--workers=1`: every case creates its own customer", names a flag in the prose and is no longer read as a flag the
series must pass, and a line without code spans is a command only when it starts with a test runner. A flag in its own
code span after a command on the same line joins that command unless the prose before it negates it.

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
A command is also judged in the repository of the npm `--workspace` or Playwright `--config` it names, and after a
change of directory the guard cannot follow (`popd`, `Pop-Location`, `cd -`, `cd` alone) in every directory the chain
has been in, refused when any of them is on a shared stand. The facts' unit tests are also known by their npm script
run alone in the package directory of the facts' command (`npm run test:unit` in the suite's directory).

`prove-fails` proves an assertion that lives in a helper the test calls, such as a service class method, with
`--in=<file>`: it changes that file's `expect(...)` on the line given and runs the test from the spec, and prints the
changed `file`. A test that never reaches the helper's assertion still passes (`failed: false`). In the spec and in a
helper alike, a change that fails the test inside an `arrange:` step is refused, read from the steps of the run, and a
helper's change must fail the test inside an `assert:` or `act and assert:` step, not in a hook or a fixture. The
hook lets the judge pass one `--in` with a repository path that is no `.env` file and not under `.qa/`, and the judge
follows the case's `assert:` step into its helper instead of reasoning.

The checks read the effective contract: the base with each approved amendment applied in the order written. An
amendment that changes a section's text restates the whole section under a `#### <section>` subheading (the Verification
command, the platform defects, the stand needs, the case rows, the building blocks and the other sections an amendment
may change), and the later of two wins; an amendment without its `Approved:` line changes nothing. `contract.mts`
checks the restated sections, `--implemented` finds the tests through the restated Verification, `reconcile-run`
compares the series with it, and `prune` and `judge-verdict` read the restated cases. An amendment that restates
`## Source`, `## Approval` or a section a contract does not have is a problem. The template, the planning skill, the
expert, the judge, the reviewer and their criteria describe the restatement.
