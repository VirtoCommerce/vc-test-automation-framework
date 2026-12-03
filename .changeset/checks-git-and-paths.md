---
"@virtocommerce/test-automation-framework": patch
---

`prove-fails` runs git without the repository's hooks and fsmonitor, so neither runs while it builds and removes its
worktree. `prove-fails` and `prune` no longer count a file whose name starts with two dots, such as `..notes.md`, as
outside its directory.
