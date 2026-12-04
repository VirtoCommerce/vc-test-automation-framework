import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, test } from "@playwright/test";

import { findProjectDir } from "../../../.claude/checks/project-facts.mts";

const NODE_MODULES = fileURLToPath(new URL("../../../node_modules", import.meta.url));
const PROVE_FAILS = fileURLToPath(new URL("../../../.claude/checks/prove-fails.mts", import.meta.url));
const TEMPLATE_FACTS = fileURLToPath(new URL("../../../templates/suite/.qa/project.json", import.meta.url));
const PROJECT_DIR = "suite";
const SPEC = "tests/sum.spec.ts";
const ASSERTION_LINE = 4;

function git(cwd: string, ...args: string[]): void {
  execFileSync("git", ["-c", "user.name=test", "-c", "user.email=test@example.com", ...args], { cwd, stdio: "pipe" });
}

/** A git repository whose agents, facts and suite live in its subdirectory `suite/`, as one commit. */
function repositoryWithSuiteInSubdirectory(top: string): string {
  const project = join(top, PROJECT_DIR);
  mkdirSync(join(project, ".qa"), { recursive: true });
  mkdirSync(join(project, "tests"), { recursive: true });
  copyFileSync(TEMPLATE_FACTS, join(project, ".qa", "project.json"));
  writeFileSync(
    join(project, "playwright.config.ts"),
    'export default { projects: [{ name: "unit", testDir: "tests" }] };\n',
  );
  writeFileSync(
    join(project, SPEC),
    [
      'import { expect, test } from "@playwright/test";',
      "",
      'test("adds two numbers", () => {',
      "  expect(1 + 1).toBe(2);",
      "});",
      "",
    ].join("\n"),
  );
  writeFileSync(join(top, ".gitignore"), "node_modules\n");
  git(top, "init", "-q");
  git(top, "add", "-A");
  git(top, "commit", "-q", "-m", "suite in a subdirectory");
  symlinkSync(NODE_MODULES, join(project, "node_modules"), "junction");
  return project;
}

test.describe("checks in a project in a subdirectory of the repository", () => {
  let top = "";

  test.beforeEach(() => {
    top = realpathSync(mkdtempSync(join(tmpdir(), "vc-project-dir-")));
  });

  test.afterEach(() => {
    rmSync(top, { recursive: true, force: true });
  });

  test("find the facts in the nearest directory at or above the current one", () => {
    const project = repositoryWithSuiteInSubdirectory(top);

    expect(findProjectDir(join(project, "tests"))).toBe(project);
    expect(findProjectDir(project)).toBe(project);
    expect(findProjectDir(top)).toBe(top);
  });

  test("prove-fails proves a test of a suite whose facts are not at the repository's top level", () => {
    const project = repositoryWithSuiteInSubdirectory(top);

    const result = spawnSync(
      process.execPath,
      [PROVE_FAILS, SPEC, String(ASSERTION_LINE), "adds", "two", "numbers", "--project=unit"],
      { cwd: project, encoding: "utf8", timeout: 120_000 },
    );

    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({ failed: true });
  });
});
