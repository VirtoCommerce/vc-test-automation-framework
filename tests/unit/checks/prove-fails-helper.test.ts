import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, test } from "@playwright/test";

const PROVE_FAILS = fileURLToPath(new URL("../../../.claude/checks/prove-fails.mts", import.meta.url));
const NODE_MODULES = fileURLToPath(new URL("../../../node_modules", import.meta.url));
const TEMPLATE_FACTS = fileURLToPath(new URL("../../../templates/suite/.qa/project.json", import.meta.url));
const HELPER = "support/greetings.ts";
const HELPER_ASSERTION_LINE = "4";

const FILES: Readonly<Record<string, string>> = {
  ".gitignore": "node_modules\ntest-results\n",
  "playwright.config.ts": [
    'import { defineConfig } from "@playwright/test";',
    "",
    'export default defineConfig({ projects: [{ name: "api", testMatch: "*.spec.ts" }] });',
    "",
  ].join("\n"),
  [HELPER]: [
    'import { expect } from "@playwright/test";',
    "",
    "export function expectGreeting(text: string, expected: string): void {",
    '  expect(text, "the greeting").toBe(expected);',
    "}",
    "",
  ].join("\n"),
  "greet.spec.ts": [
    'import { expect, test } from "@playwright/test";',
    "",
    'import { expectGreeting } from "./support/greetings";',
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
    'test("A visitor counts to one", async () => {',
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

/** A repository whose spec keeps its assertion in a helper, as a suite with service classes does. */
function fixtureRepository(top: string): void {
  mkdirSync(join(top, ".qa"), { recursive: true });
  writeFileSync(join(top, ".qa", "project.json"), readFileSync(TEMPLATE_FACTS, "utf8"));
  for (const [path, text] of Object.entries(FILES)) {
    mkdirSync(join(top, path, ".."), { recursive: true });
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

function proveFails(cwd: string, title: string): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(
    process.execPath,
    [PROVE_FAILS, "greet.spec.ts", HELPER_ASSERTION_LINE, ...title.split(" "), `--in=${HELPER}`, "--project=api"],
    { cwd, encoding: "utf8", env: { ...process.env, STAND_MODE: "throwaway" } },
  );
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

test.describe("prove-fails with the assertion in a helper", () => {
  test.describe.configure({ timeout: 180_000 });

  let top = "";

  test.beforeEach(() => {
    top = realpathSync(mkdtempSync(join(tmpdir(), "vc-prove-fails-")));
    fixtureRepository(top);
  });

  test.afterEach(() => {
    rmSync(join(top, "node_modules"), { force: true });
    rmSync(top, { recursive: true, force: true });
  });

  test("proves a test fails when the helper's assertion it calls is changed", () => {
    const result = proveFails(top, "A visitor is greeted");

    expect(result.stderr).toBe("");
    expect(JSON.parse(result.stdout)).toMatchObject({
      failed: true,
      file: HELPER,
      mutated: '  expect(text, "the greeting").toBe([expected]);',
    });
  });

  test("refuses a proof that fails the test in an arrange step", () => {
    const result = proveFails(top, "A greeting is ready before the visit");

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('the change failed the test in the step "arrange: the greeting is there"');
  });

  test("refuses a proof that fails the test in a hook", () => {
    const result = proveFails(top, "A greeted visitor counts to one");

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('failed the test outside every "assert:" or "act and assert:" step');
  });

  test("names the test by a line of it in the spec instead of its title", () => {
    const result = spawnSync(
      process.execPath,
      [PROVE_FAILS, "greet.spec.ts", HELPER_ASSERTION_LINE, `--in=${HELPER}`, "--test-line=6", "--project=api"],
      { cwd: top, encoding: "utf8", env: { ...process.env, STAND_MODE: "throwaway" } },
    );

    expect(result.stderr).toBe("");
    expect(JSON.parse(result.stdout)).toMatchObject({ failed: true, file: HELPER });
  });

  test("asks how to name the test of a helper's assertion when neither title nor test line is given", () => {
    const result = spawnSync(
      process.execPath,
      [PROVE_FAILS, "greet.spec.ts", HELPER_ASSERTION_LINE, `--in=${HELPER}`, "--project=api"],
      { cwd: top, encoding: "utf8", env: { ...process.env, STAND_MODE: "throwaway" } },
    );

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("name the test with its title words or --test-line=");
  });

  test("reports a test that never reaches the helper's assertion as not failing", () => {
    const result = proveFails(top, "A visitor counts to one");

    expect(result.stderr).toBe("");
    expect(JSON.parse(result.stdout)).toMatchObject({ failed: false, file: HELPER });
  });
});
