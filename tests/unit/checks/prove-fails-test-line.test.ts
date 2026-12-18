import { expect, test } from "@playwright/test";

import { parseArguments, resolveTest, testLinesAround } from "../../../.claude/checks/prove-fails.mts";

const SPEC = [
  'import { expect, test } from "@playwright/test";',
  "",
  'test("The shopper\'s cart shows the total", async () => {',
  '  await test.step("assert: the total", () => expect(1).toBe(1));',
  "});",
  "",
  'test("The shopper\'s cart shows the count", async () => {',
  '  await test.step("assert: the count", () => expect(2).toBe(2));',
  "});",
  "",
  "for (const size of [1, 2]) {",
  '  test("A cart of " + size + " shows it", async () => {',
  "    expect(size).toBeGreaterThan(0);",
  "  });",
  "}",
  "",
].join("\n");

type Listed = { title: string; line: number; projects?: string[] };

/** A `--list` JSON report of `cart.spec.ts` as Playwright writes it. */
function report(tests: readonly Listed[]): unknown {
  return {
    suites: [
      {
        specs: tests.map(({ title, line, projects = ["api"] }) => ({
          file: "cart.spec.ts",
          line,
          title,
          tests: projects.map((projectName) => ({ projectName, expectedStatus: "passed" })),
        })),
      },
    ],
  };
}

const LISTED = report([
  { title: "The shopper's cart shows the total", line: 3 },
  { title: "The shopper's cart shows the count", line: 7 },
  { title: "A cart of 1 shows it", line: 12 },
  { title: "A cart of 2 shows it", line: 12 },
]);

test.describe("prove-fails finds the test from the assertion's line", () => {
  test("names the line each test around a line starts on, and none outside every test", () => {
    expect(testLinesAround(SPEC, 4)).toEqual([3]);
    expect(testLinesAround(SPEC, 8)).toEqual([7]);
    expect(testLinesAround(SPEC, 13)).toEqual([12]);
    expect(testLinesAround(SPEC, 1)).toEqual([]);
  });

  test("takes the test around the line without a title, whatever its title holds", () => {
    const target = resolveTest(LISTED, "cart.spec.ts", "cart.spec.ts", undefined, undefined, [3]);

    expect(target).toMatchObject({ title: "The shopper's cart shows the total", line: 3, project: "api" });
  });

  test("lets title words cut short at an apostrophe pick the test the line is in, not every test they match", () => {
    expect(() => resolveTest(LISTED, "cart.spec.ts", "cart.spec.ts", "cart shows the", undefined)).toThrow(
      "matches more than one test",
    );
    expect(resolveTest(LISTED, "cart.spec.ts", "cart.spec.ts", "cart shows the", undefined, [7]).title).toBe(
      "The shopper's cart shows the count",
    );
  });

  test("asks for title words when the line is in more than one listed test", () => {
    expect(() => resolveTest(LISTED, "cart.spec.ts", "cart.spec.ts", undefined, undefined, [12])).toThrow(
      'the line is inside more than one test: "A cart of 1 shows it", "A cart of 2 shows it"; add title words that pick one',
    );
    expect(resolveTest(LISTED, "cart.spec.ts", "cart.spec.ts", "A cart of 2", undefined, [12]).title).toBe(
      "A cart of 2 shows it",
    );
  });

  test("refuses title words of another test than the one around the line", () => {
    expect(() => resolveTest(LISTED, "cart.spec.ts", "cart.spec.ts", "the count", undefined, [3])).toThrow(
      '"the count" is not the title of the test around the line, "The shopper\'s cart shows the total": leave the title words out',
    );
    expect(() => resolveTest(LISTED, "cart.spec.ts", "cart.spec.ts", undefined, undefined, [])).toThrow(
      "the line is in no test that Playwright lists in cart.spec.ts",
    );
  });

  test("still asks for the project of a test listed in more than one", () => {
    const twice = report([{ title: "The shopper's cart shows the total", line: 3, projects: ["api", "ui"] }]);

    expect(() => resolveTest(twice, "cart.spec.ts", "cart.spec.ts", undefined, undefined, [3])).toThrow(
      "is in projects api, ui; pass the project",
    );
  });

  test("reads the title words as optional and --test-line only with --in", () => {
    expect(parseArguments(["cart.spec.ts", "4", "--project=api"])).toEqual({
      spec: "cart.spec.ts",
      line: 4,
      project: "api",
    });
    expect(parseArguments(["cart.spec.ts", "4", "the", "total"])).toMatchObject({ title: "the total" });
    expect(parseArguments(["cart.spec.ts", "4", "--in=support/cart.ts", "--test-line=3"])).toEqual({
      spec: "cart.spec.ts",
      line: 4,
      file: "support/cart.ts",
      testLine: 3,
    });
    expect(() => parseArguments(["cart.spec.ts", "4", "--test-line=3"])).toThrow("usage is");
    expect(() => parseArguments(["cart.spec.ts"])).toThrow("usage is");
  });
});
