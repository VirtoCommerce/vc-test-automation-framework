---
"@virtocommerce/test-automation-framework": patch
---

The read-only hook lets the judge run `prove-fails.mts` in every shape the script accepts. Since the script takes the
test from the assertion's line, the hook still required title words and refused `--test-line`, so a judge was blocked
on every call without a title and on every assertion in a helper (`--in=<helper> --test-line=<a line of the test>`),
and could prove nothing. The hook now takes `<spec> <line> [<title words>] [--project=<name>] [--in=<file>
[--test-line=<line>]]`: the title words are optional and may start with one `-`, the flags may stand anywhere,
`--test-line` comes only with `--in`, each flag at most once and no other flag. A refused call now names that shape. A
spec or helper that names a `.env` file or anything under `.qa/` is still refused, and a title word that does so is now
refused too.
