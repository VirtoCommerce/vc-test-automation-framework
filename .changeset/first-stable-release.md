---
"@virtocommerce/test-automation-framework": major
---

The first stable release. The public API is what the entry points export (`core`, `http`, `auth`, `graphql`,
`modules`, `dataset`, `fixtures` and the `biome` presets), the `vc-qa-agents` command and the files it installs; from
this version on, a change that makes a test suite change comes only in a major version, with a migration note.

Migration: a suite on a `0.x` or pre-release version updates to this one with
`npm install --save-dev --save-exact @virtocommerce/test-automation-framework@latest` and the notes below; a suite
created with `npx vc-qa-agents init` then runs `npx vc-qa-agents` to update the QA agents.
