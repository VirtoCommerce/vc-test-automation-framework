import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, test } from "@playwright/test";

const PROVE_FAILS = fileURLToPath(new URL("../../../.claude/checks/prove-fails.mts", import.meta.url));
const NODE_MODULES = fileURLToPath(new URL("../../../node_modules", import.meta.url));
const TEMPLATE_FACTS = fileURLToPath(new URL("../../../templates/suite/.qa/project.json", import.meta.url));
const SPEC = "greet.spec.ts";
const HELPER_ASSERTION_LINE = "4";
const GREETED_TEST_LINE = "8";

const FILES: Readonly<Record<string, string>> = {
  ".gitignore": "node_modules\ntest-results\n",
  "playwright.config.ts": [
    'import { defineConfig } from "@playwright/test";',
    "",
    'export default defineConfig({ projects: [{ name: "api", testMatch: "*.spec.ts" }] });',
    "",
  ].join("\n"),
  [SPEC]: [
    'import { expect, test } from "@playwright/test";',
    "",
    "function expectGreeting(text: string, expected: string): void {",
    '  expect(text, "the greeting").toBe(expected);',
    "}",
    "",
    'test("A visitor is greeted", async () => {',
    '  await test.step("assert: the greeting", () => expectGreeting("hello", "hello"));',
    "});",
    "",
    'test("A greeting is ready before the visit", async () => {',
    '  await test.step("arrange: the greeting is there", () => expectGreeting("hello", "hello"));',
    '  await test.step("assert: one is one", () => expect(1).toBe(1));',
    "});",
    "",
    'test.describe("A visit with a greeting checked first", () => {',
    '  test.beforeEach(() => expectGreeting("hello", "hello"));',
    "",
    '  test("A greeted visitor counts to one", async () => {',
    '    await test.step("assert: one is one", () => expect(1).toBe(1));',
    "  });",
    "});",
    "",
  ].join("\n"),
};

/** A repository whose spec keeps its assertion in a function of its own that its tests call. */
function fixtureRepository(top: string): void {
  mkdirSync(join(top, ".qa"), { recursive: true });
  writeFileSync(join(top, ".qa", "project.json"), readFileSync(TEMPLATE_FACTS, "utf8"));
  for (const [path, text] of Object.entries(FILES)) {
    writeFileSync(join(top, path), text);
  }
  symlinkSync(NODE_MODULES, join(top, "node_modules"), "junction");
  function git(...args: string[]): void {
    execFileSync("git", ["-c", "user.name=qa", "-c", "user.email=qa@example.com", ...args], { cwd: top });
  }
  git("init", "-q");
  git("add", ".");
  git("commit", "-q", "-m", "fixture");
}

function proveFails(cwd: string, ...args: string[]): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(process.execPath, [PROVE_FAILS, SPEC, HELPER_ASSERTION_LINE, ...args, "--project=api"], {
    cwd,
    encoding: "utf8",
    env: { ...process.env, STAND_MODE: "throwaway" },
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

test.describe("prove-fails with the assertion in a helper of the spec itself", () => {
  test.describe.configure({ timeout: 180_000 });

  let top = "";

  test.beforeEach(() => {
    top = realpathSync(mkdtempSync(join(tmpdir(), "vc-prove-fails-spec-helper-")));
    fixtureRepository(top);
  });

  test.afterEach(() => {
    rmSync(join(top, "node_modules"), { force: true });
    rmSync(top, { recursive: true, force: true });
  });

  test("proves the test a line of the spec names, with --in naming the spec", () => {
    const result = proveFails(top, `--in=${SPEC}`, `--test-line=${GREETED_TEST_LINE}`);

    expect(result.stderr).toBe("");
    expect(JSON.parse(result.stdout)).toMatchObject({
      failed: true,
      file: SPEC,
      mutated: '  expect(text, "the greeting").toBe([expected]);',
    });
  });

  test("proves the test its title words name", () => {
    const result = proveFails(top, "A", "visitor", "is", "greeted");

    expect(result.stderr).toBe("");
    expect(JSON.parse(result.stdout)).toMatchObject({ failed: true, file: SPEC });
  });

  test("asks how to name the test when neither title nor test line is given", () => {
    const result = proveFails(top);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      `line ${HELPER_ASSERTION_LINE} is in no test of ${SPEC}: for a helper of the spec, name the test that calls it with its title words or --in=${SPEC} --test-line=`,
    );
  });

  test("refuses a proof that fails the test in an arrange step", () => {
    const result = proveFails(top, "A", "greeting", "is", "ready");

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('the change failed the test in the step "arrange: the greeting is there"');
  });

  test("refuses a proof that fails the test in a hook", () => {
    const result = proveFails(top, "A", "greeted", "visitor");

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      `the change in a helper of ${SPEC} failed the test outside every "assert:" or "act and assert:" step`,
    );
  });
});
