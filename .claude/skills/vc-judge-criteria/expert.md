# Criteria: the expert's tests

Judged from the effective contract (the base with each approved amendment applied in the order written, a
`#### <section>` restatement replacing that section), the diff and the files it touches, never from the expert's
reasoning or summary. The
judge proves a test fails with `node .claude/checks/prove-fails.mts`; the model does not run the test on a broken
copy itself.

- `case-has-test`: every case row of the contract has a test, or a written reason why it has none (an approved
  amendment, a requirement the stand cannot meet). A case under `## Platform defects` has a test like any other. A
  case approved as not buildable yet (`## Not buildable yet`, or an approved amendment's `Not buildable:` line, less a
  case a later approved amendment's `Buildable again:` line lifts: that case's test runs like any other) has a
  test marked `test.fixme` with its reason: it is approved-unbuildable, listed in the verdict's `approvedUnbuildable`
  and never a fail. A case under the effective `## Platform defects` whose test is parked (`test.fixme`, in a form
  `skip-has-reason` accepts) is a parked defect, listed in the verdict's `parkedDefects` and never a fail. List each
  case with its test or its reason.
- `checks-claimed-behaviour`: each test asserts the behaviour its case claims, on the data role and project the
  case names, against the expected value of the case's oracle. A test that asserts something easier or different is
  a fail. A test of a platform-defect case asserts the correct behaviour, not what the build does.
- `fails-when-behaviour-breaks`: each test fails when that behaviour breaks. Prove it where the script can change the
  assertion, in the spec or, with `--in=<file>`, in a helper the case's step calls, the spec's own functions too
  (evidence: the `prove-fails` output with `failed: true`, the file and the line it changed); where the script refuses
  the assertion's shape, say why and reason from the assertion. An expected value that starts on a later line than its
  `expect(...)` is proved on the line where the value starts: a refusal that names that line is no refusal of the
  shape, so run the script again with that line before reasoning. Where the script cannot run at all (the stand is not
  reachable, Playwright, the worktree or the facts fail), the case is unproven, never reasoned instead: count it in
  `proofs.notRun`, quote the error, and the criterion fails. A proof on an arrange guard, an assertion inside an `arrange:` step, is never credited,
  by the script or by reasoning: the case's own `assert:` step is what must fail. A `.not` assertion the script proved
  by removing its `.not` shows only that the line is evaluated: also reason that the value it excludes is the broken
  behaviour. A bound (`toBeGreaterThan`, `toBeLessThan` and their `OrEqual` forms) and a line with more than one
  assertion are never proved by the script: reason from the assertion, and pass a bound only when its limit is the
  oracle's and the tightest the case allows. Record in the verdict's `proofs` how many cases were proved with the script
  (`mechanical`) and how many from the assertion (`reasoned`); with no mechanical proof the criterion fails unless
  `proofs.explanation` says why none could be made. A test of a case under
  `## Platform defects` already fails on the defect: its failure line, showing the oracle's value against the
  build's, is the evidence. An assertion that cannot fail (a tautology, a check on a value the test set itself, a
  missing await, an assertion on something that is always present) is a fail. An approved-unbuildable case is not
  judged on this criterion or the one before: it never runs, so nothing can be proved. A parked defect is not judged on
  this criterion either: it never runs, so it goes in `parkedDefects`, never in `proofs` (not in `notRun`), and the
  evidence names its defect as the contract gives it. It is still judged on the criterion before: its body asserts the
  correct behaviour. A parked test whose case the effective `## Platform defects` does not list is no parked defect:
  it is unproven and counts in `notRun`.
- `seeded-data-tells`: for every `seeded` line of `## Preconditions`, the dataset in the diff (or the record the line
  names, when it is reused as it is) holds the pair its `differs:` names with different values, and the test reads
  both from the dataset instead of copying them. Its assertion is on the field a wrong implementation changes: the
  stand's answer for the two sides of the pair differs in that field (quote the expert's run or report, or reason from
  the oracle). Before the act, the test checks on the stand that both sides of the pair are there, the side its case
  does not expect too (quote the lines). An assertion on a field both sides share, a value the test copied into the
  spec, or a check of one side only, is a fail. With no `seeded` line, say so and pass.
- `skip-has-reason`: every skip carries a reason a reader can act on: a `requirement` option of the facts'
  `testOptions` (`modules` by default: the missing or older module) or a stand-profile condition. A
  `test.fixme(true, "<reason>")` is a reason only for an approved-unbuildable case, as the first line of an untitled
  describe that holds that case's test alone, the reason the contract's word for word (the implementation report links
  the test to its case); or for a test a tracked deadlock hit, `test.fixme(true, "<ticket URL>")` first in its body
  (`vc-framework-rules`, Platform Defects); or for a case under the effective `## Platform defects` that the
  repository's `CLAUDE.md` parks in its own form where it names the section it overrides
  (`overrides vc-framework-rules "Platform Defects"`), such as a known bug that fails on some runs only. A silent skip, a `test.skip`, any other
  `test.fixme` (an unapproved case, a defect the contract does not list, a test that merely fails), a gate on the very
  switch a test is about, and a `test.fail` on a case that is not under `## Platform defects`, is a fail.
