---
"@virtocommerce/test-automation-framework": minor
---

The QA agents can work against a stand another team owns. `STAND_MODE=shared` in the suite's `.env` marks it:
`node .claude/checks/stand.mts` prints `mode: shared`, and the hook refuses, for every caller including the person's own
session, the seed (`commands.seed`, the `seed` project), a test run other than `--list` and `commands.test.unit`, and a
web request with a writing method or a body, checking each command of a chain on its own, also when npm options come
before the subcommand (`npm --prefix <suite> test`, as a suite with a `suiteDir` runs it, a quoted path with spaces,
`npm --loglevel warn test`), with npm's aliases (`tst`, `run-script`, `rum`, `urn`) in any letter case; a run counts as
the unit tests only when every `--project` it names is `unit`. Without the variable, or with
`STAND_MODE=throwaway`, nothing is refused; any other value counts as `shared`. The hook is a net under the rules, not a
sandbox.

The planner is now held by the hook: it writes only `.qa/contracts/<ticket-key-or-slug>.md` and runs only the read-only
commands, plus `az devops invoke` (GET, no `--in-file` or `--out-file`) and `az repos list|show` for sources in Azure
DevOps. It gives each precondition its source with `vc-create-dataset` Step 1.

`/vc-qa`, `/vc-qa-plan` and `/vc-qa-coverage` start `prune.mts` with a dry run and ask before removing anything;
`--fetch` runs only when the person asks. `CREDENTIAL_SHAPE` matches credential values (a JWT, a `Bearer` token, a
`password` or token field with a value) instead of field names, so a report on an auth area may name the fields it saw.
`contract.mts` takes a collection only as its dataset directory in kebab case (`seeded organization-memberships/<file>`), never as
its manifest key. `vc-framework-rules` says a repository's `CLAUDE.md` overrides a framework rule only where it names
the section, `vc-create-dataset` loads the rules when a session runs it outside an agent, and the explorer runs one
command per call.
