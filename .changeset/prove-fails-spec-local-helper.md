---
"@virtocommerce/test-automation-framework": patch
---

`prove-fails.mts` proves an assertion in a function of the spec itself, as it does one in a helper file. An assertion
line of the spec outside every test was taken as the test's line, so the script answered that the line is in no test
Playwright lists, even with `--in=<spec> --test-line=<a line of the test>`, and a case whose check lives in such a
function could not be proved. Now that line is changed like a helper's: the test is the one `--test-line` or the title
words name, and the change must fail it inside an `assert:` or `act and assert:` step. Without either, the script names
the call to make. The judge's instructions and the expert criteria name a function of the spec as a helper.
