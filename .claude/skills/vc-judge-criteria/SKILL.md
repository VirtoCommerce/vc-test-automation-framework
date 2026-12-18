---
name: vc-judge-criteria
description: "The criteria the judge answers pass or fail on, one file per role (planner, expert, explorer, healer, coverage), and the shape of the verdict file it writes"
---

## Judge Criteria

One file per role holds that role's criteria and nothing else is a source for them: `planner.md`, `expert.md`,
`explorer.md`, `healer.md`, `coverage.md`. In a flow the judge reads `expert.md` only; the other files serve the
evaluation suite.

## Step 1: Read Your Role's File

Read the one file for the role you were given. Every `- \`name\`` line is a criterion; answer each, by that exact
name, and answer no other.

## Step 2: Answer Each Criterion From Evidence

- `pass` is true only when you have shown the criterion holds, from the output under judgement and what the
  repository, the stand's read-only records or a command's output tell you. Say where: file and line, command and
  its line of output.
- Never use the agent's own summary or reasoning as evidence. If you were handed one, ignore it.
- When the evidence is missing, thin or points both ways, `pass` is false and the evidence says what is missing.

## Step 3: Write the Verdict File

Write `.qa/judge/<contract-name>/judge-<role>.json` (`<contract-name>`: `vc-project-facts`, "Hand-off Paths"; in the
evaluation suite, the directory the brief names), nowhere else:

```json
{
  "role": "expert",
  "subject": "<the contract path, or the files judged>",
  "criteria": [{ "name": "<criterion>", "pass": false, "evidence": "<what you saw, where>" }],
  "proofs": { "mechanical": 0, "reasoned": 0, "notRun": 0, "explanation": "<only when mechanical is 0: why no case could be proved>" },
  "approvedUnbuildable": ["<case id>"],
  "parkedDefects": ["<case id>"],
  "verdict": "fail"
}
```

`proofs` is for the expert's verdict only: the number of cases proved with `prove-fails` (`mechanical`), judged from an
assertion the script refuses to change (`reasoned`), and whose proof the script could not run at all (`notRun`), at
least one case in all unless every case is approved-unbuildable or a parked defect. A case in `notRun` is unproven: the
check refuses a verdict that passes `fails-when-behaviour-breaks` while `notRun` is above 0. `approvedUnbuildable`, also
the expert's only, lists the cases the contract (the `subject`) approves as not buildable yet and whose test is marked
as the framework rules allow. `parkedDefects`, the expert's only, lists the cases under the contract's effective
`## Platform defects` whose test is parked with `test.fixme` as `expert.md` (`skip-has-reason`) accepts. Both are
counted apart, never as a failure and never as a proof, and the check refuses an id the contract does not name in
that section. Leave a field out when there is none. `verdict` is `pass` only when every criterion
passes, and `fail` otherwise. Then run
`node .claude/checks/judge-verdict.mts check <file>`; it must print `ok`. Fix the file, not the criteria, until it does.

## A Project's Own Roles

A project that adds a judge of its own, such as a wave judge of a migration, registers its role in `.qa/project.json`:
`"judgeRoles": { "<role>": "<criteria file>" }` (`vc-project-facts`). The check then accepts a verdict with that
`role` and holds it to the same shape: every criterion of the file answered once, by name, with `pass` and evidence,
and no other, and `verdict` `pass` exactly when each passes. Every other field is the project role's own, for its
criteria to define and check, such as `proofs`, `approvedUnbuildable`, `notes` or a progress record: the check reads
those against a contract only for the expert, and a project role's subject (a wave, say) need not be a contract. The
kit's other roles still may not hold `approvedUnbuildable` or `parkedDefects`. The criteria are the file's
`- \`name\`` lines, in the section under its heading that starts with `Criteria` when it has one (`## Criteria` of a
project skill), else the whole file. A role that is neither the kit's nor registered is refused with the roles the
check knows, and with the reason when `.qa/project.json` cannot be read.
