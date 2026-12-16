---
"@virtocommerce/test-automation-framework": patch
---

Two fixes a client migration turned up.

- The stand guard of the hook no longer blocks an npm script that only starts Node's own test runner, such as a
  `test:scripts` of `node --test scripts/*.test.mjs`. It reads the script's body from the `package.json` of the
  directory the command runs in; a body that runs anything more (a chain, a pipe, `playwright`, an option with a
  separate value), a script it cannot read, or a script with arguments after it is judged as before. Without `.env`
  the guard still counts the stand as shared, so such a script was blocked in every fresh checkout.
- `prove-fails.mts` takes the test from the assertion's line: the title words are optional, and a title with an
  apostrophe, which a judge cannot pass unquoted, no longer needs to be given. For an assertion in a helper,
  `--test-line=<a line of the test in the spec>` names the test instead of its title. Title words, when given, only
  pick among the tests around that line, so words cut short at an apostrophe no longer match several tests.
