import { expect, test } from "@playwright/test";

import { argvDifferences } from "../../../.claude/checks/run-record.mts";

const SERIES =
  "npm exec --prefix suite --no -- playwright test --config=suite --project=api --no-deps suite/tests/api/auth/sign-in.spec.ts --repeat-each=3 --retries=0 --reporter=list,json";

function contractWith(...verification: string[]): string {
  return ["# Contract", "", "## Verification", "", ...verification, "", "## Approval", ""].join("\n");
}

function reportOf(command: string): unknown {
  return { config: { argv: ["node", "playwright", ...command.split(" ").slice(6)] }, suites: [] };
}

test.describe("argvDifferences", () => {
  test("reads a flag the Verification names only to rule it out as no part of the series", () => {
    const contract = contractWith(
      `- \`CONFIGURATION=local ${SERIES}\``,
      "- No `--workers=1`: every customer case creates its own customer, and the seeded outlet is only read.",
    );

    expect(argvDifferences(reportOf(SERIES), contract)).toEqual([]);
  });

  test("still compares a flag written inside the series' command", () => {
    const contract = contractWith(`- \`${SERIES} --workers=1\``);

    expect(argvDifferences(reportOf(SERIES), contract)).toEqual([
      "--workers=1 in the contract's Verification, not given in the series",
    ]);
  });

  test("still compares the flags of a command that sets variables before it", () => {
    const contract = contractWith(
      `- \`PLAYWRIGHT_JSON_OUTPUT_FILE=out.json CONFIGURATION=local ${SERIES} --workers=2\``,
    );

    expect(argvDifferences(reportOf(SERIES), contract)).toEqual([
      "--workers=2 in the contract's Verification, not given in the series",
    ]);
  });

  test("still compares a flag written in its own code span after the command on the same line", () => {
    const contract = contractWith(`- \`${SERIES}\` with \`--workers=2\``);

    expect(argvDifferences(reportOf(SERIES), contract)).toEqual([
      "--workers=2 in the contract's Verification, not given in the series",
    ]);
  });

  test("reads no flag that the prose rules out, in a code span or in a line without one", () => {
    const contract = contractWith(
      `- \`${SERIES}\`, without \`--workers=1\``,
      "- No --workers=1: every customer case creates its own customer.",
    );

    expect(argvDifferences(reportOf(SERIES), contract)).toEqual([]);
  });

  test("reads a flag after a clause the negation does not reach, and none joined to a negated one", () => {
    expect(argvDifferences(reportOf(SERIES), contractWith(`- \`${SERIES}\`, not flaky: \`--workers=2\``))).toEqual([
      "--workers=2 in the contract's Verification, not given in the series",
    ]);
    expect(
      argvDifferences(reportOf(SERIES), contractWith(`- \`${SERIES}\` without \`--workers=1\` or \`--repeat-each=5\``)),
    ).toEqual([]);
  });

  test("reads a line without code spans from its first test runner on", () => {
    for (const line of [`- Run: ${SERIES} --workers=2`, `- cross-env CONFIGURATION=local ${SERIES} --workers=2`]) {
      expect(argvDifferences(reportOf(SERIES), contractWith(line)), line).toEqual([
        "--workers=2 in the contract's Verification, not given in the series",
      ]);
    }
    expect(argvDifferences(reportOf(SERIES), contractWith(`- Do not run ${SERIES} --workers=2`))).toEqual([]);
  });
});
