---
"@virtocommerce/test-automation-framework": patch
---

Three fixes for a project that extends the QA agents with skills of its own.

- `judge-verdict.mts check` holds a project's judge role (`judgeRoles` of `.qa/project.json`) to the shape every
  verdict shares and to its own criteria file, and leaves its other fields to those criteria: `approvedUnbuildable`,
  `proofs`, `notes` or a progress record no longer fail a project role's verdict as "belongs only to the expert's".
  When `.qa/project.json` cannot be read, a project role is refused with the reason, not only as unknown.
- `plannerPaths` may list a file the planner is to create, such as the next wave's preconditions file, when its
  directory exists: the facts check accepts it and the hook lets the planner write it. A listed directory (ending in
  `/`) must still exist, and a spec, a test file, a `.env` file or a path outside the repository is still refused. An
  entry may also be a file pattern with one `*` in its name (`docs/*-preconditions.md`), whose directory must exist:
  one entry then serves every wave, with no facts edit per wave.
- The update (`npx vc-qa-agents`) and `npx vc-qa-agents doctor` say what the hook now refuses a project's own skills:
  their Node scripts under `.claude/skills/<skill>/scripts/` while the facts have no `readOnlyScripts`, and any file
  they have the planner write while the facts have no `plannerPaths`. `readOnlyScripts` lists the project's scripts
  that only read, which every guarded agent may run as `node <path> <words>`; `plannerPaths` lists the files and
  directories the planner may write besides its contract. An empty list says the project has none and ends the note.
