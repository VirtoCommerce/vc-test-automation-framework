# QA Implement

**Stage 2 of 3** in the QA workflow: Plan → Implement → Review

You are orchestrating the implementation stage. Spawn the `vc-qa-automation-expert` agent to implement one approved
contract. The agent receives the contract path and nothing else.

## Input

`$ARGUMENTS` is the path of a contract: `.qa/contracts/<ticket-key-or-slug>.md`, written by `/vc-qa-plan`.

- No path: ask the person for it, or tell them to run `/vc-qa-plan` first. Do not look for a plan in the conversation
  and do not take a task description in place of a contract.
- A path that is not a file: say so and stop.

## Steps

### 1. Check the Contract

Run `node .claude/checks/contract.mts check --approved <path>`. It prints `ok <path>` or one line per problem; with
`--approved` it also requires the contract's `## Approval` line.

When it does not print `ok`, show its lines, say the contract is not ready, and stop. Do not repair the contract
and do not start the expert on it; the planner fixes it, or a person approves an amendment.

Confirm with the person that this contract is the approved one. Never approve it for them.

### 2. Implement

First move an earlier run's judge verdict out of the way, so it cannot steer this run:
`mv -f .qa/judge/<contract-name>/judge-expert.json .qa/judge/<contract-name>/judge-expert.previous.json` when the
first file exists (`<contract-name>` and the other hand-off paths: the skill `vc-project-facts`, "Hand-off Paths").

Spawn the `vc-qa-automation-expert` agent with the contract path only: no plan, no summary of the conversation, no
extra instructions. It reads `vc-framework-rules` and `vc-project-facts`, implements the cases, runs the definition of done
and leaves its run record under `.qa/runs/<contract-name>/` (`report.<project>.json` and `list.<project>.json` for
each project; `report.<project>.<configuration>.json` and `list.<project>.<configuration>.json` for each run of a
project the Verification runs on more than one configuration).

If it stops with an amendment request, show the amendment to the person. Only the person writes its `Approved:`
line, or you write `Approved: <who>, <date> (relayed: "<their reply, word for word>")` quoting them (several lines
joined with " / "); never without their words. After it is written, run the check again and, when it prints `ok`,
spawn the expert again with the same path.

### 3. Output

Present the expert's report:
- Files created or modified
- Tests added (titles)
- Run record path and the passed, skipped and failed counts per project, with every skip's reason and every
  failure of a case under `## Platform defects`, with its case and tracker link
- Amendments awaiting approval, and findings

When the stand was not reachable, say that the run was not done.

When an amendment awaits approval, end by naming it and say that implementation is paused. When the run was not
done, end by saying so. Only when nothing awaits approval and the run was done, end with the contract's own path in
place of `<contract path>`:
```
Implementation complete. Run /vc-qa-review <contract path> to review the code.
```
