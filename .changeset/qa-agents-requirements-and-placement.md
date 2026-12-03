---
"@virtocommerce/test-automation-framework": minor
---

The QA agents place tests by what they need, not by where they run. `.qa/project.json` takes two optional fields,
checked by `node .claude/checks/project-facts.mts`: `layout`, where specs go (repository-relative patterns with a
`<name>` placeholder, one spec per owning behaviour) and the directory of each layer, and `testOptions`, the `test.use`
options the suite declares, each with its kind (`identity`, `requirement`, `setting`), what it requires and how a test
sets it; without it the agents set only `modules`. The example facts and the suite template declare both, and
`npx vc-qa-agents init <dir>` points the layout at the suite directory. The framework rules take the options from the
facts, place a spec where the layout puts its owning behaviour and never per configuration, tenant or stand, let a
test declare what it needs of the stand with the requirement options, and make a test whose subject is a switch assert
it instead of being skipped by it. The framework repository's own paths and names are now only in sections headed
"Example from the framework's own repository"; outside them the prompts point to the facts and to the repository's
`CLAUDE.md` and README, and `scan-prompts.mts` reports a path that starts with the facts' `suiteDir`.

A case a person approves as not buildable yet (an endpoint that does not exist, a live integration the stand lacks,
data the stand cannot hold) has its place in the contract: the optional section `## Not buildable yet`, or a
`Not buildable: <case id>: <reason>` line of an approved amendment, which `contract.mts` checks. The planner asks
before it marks a case. Its test is marked `test.fixme(true, "<the contract's reason>")` in its own untitled describe, and
the judge lists it under `approvedUnbuildable` in its verdict, counted apart and never as a failure; any other
`test.fixme` is still a failure, and `judge-verdict.mts` refuses an id the contract does not approve. When
`prove-fails` cannot run, the judge counts the case in `proofs.notRun` as unproven, and the verdict check refuses a
passing "fails when the behaviour breaks" criterion while any case is.

The framework rules also hold seeded data to the real source's shape (no invented fields), to values that tell a right
implementation from a wrong one, and to "a failing test may add a missing precondition, never change data to pass";
make a test check the state it relies on and sanity-check values read at run time; keep HTTP status codes and flag
identifiers out of test titles; and send the context a spec comment would carry to the knowledge snapshot.

The checks find `.qa/project.json` in the nearest directory at or above the one they run in, so the agents and the
suite may sit in a subdirectory of the git repository: `prove-fails.mts` no longer reads the facts at the repository's
top level, and the healer's expectation guard compares the healer paths of that directory.
