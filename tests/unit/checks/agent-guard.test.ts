import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, test } from "@playwright/test";

import { hookBlockReason } from "../../../.claude/checks/readonly-shell.mts";

const TEMPLATE_FACTS = fileURLToPath(new URL("../../../templates/suite/.qa/project.json", import.meta.url));

function project(top: string, standMode: string, routes: readonly string[]): string {
  const facts = {
    ...JSON.parse(readFileSync(TEMPLATE_FACTS, "utf8")),
    tracker: { kind: "jira", keyPattern: "^ABC-\\d+$", routes },
  };
  mkdirSync(join(top, ".qa"), { recursive: true });
  writeFileSync(join(top, ".qa", "project.json"), JSON.stringify(facts));
  writeFileSync(join(top, ".env"), `STAND_MODE=${standMode}\n`);
  return top;
}

function call(agent: string, tool: string, toolInput: unknown): unknown {
  return { agent_type: agent, tool_name: tool, tool_input: toolInput };
}

test.describe("the agents' guard", () => {
  let top = "";

  test.beforeEach(() => {
    top = realpathSync(mkdtempSync(join(tmpdir(), "vc-agent-guard-")));
  });

  test.afterEach(() => {
    rmSync(top, { recursive: true, force: true });
  });

  test("lets the planner read a ticket with the tracker's MCP tools when the facts allow the mcp route", () => {
    const dir = project(top, "throwaway", ["mcp", "paste"]);

    expect(
      hookBlockReason(call("vc-qa-planner", "mcp__atlassian__getJiraIssue", { issueIdOrKey: "ABC-1" }), dir),
    ).toBeUndefined();
    expect(hookBlockReason(call("vc-qa-planner", "mcp__github__search_issues", { q: "x" }), dir)).toBeUndefined();
  });

  test("blocks the planner's MCP tools that change a ticket, and every MCP read without the mcp route", () => {
    const withMcp = project(top, "throwaway", ["mcp"]);

    expect(hookBlockReason(call("vc-qa-planner", "mcp__atlassian__addCommentToJiraIssue", {}), withMcp)).toContain(
      "may not use mcp__atlassian__addCommentToJiraIssue",
    );
    expect(hookBlockReason(call("vc-qa-planner", "mcp__github__update_issue", {}), withMcp)).toContain("blocked");

    const withoutMcp = project(top, "throwaway", ["cli", "paste"]);

    expect(hookBlockReason(call("vc-qa-planner", "mcp__atlassian__getJiraIssue", {}), withoutMcp)).toContain("blocked");
  });

  test("blocks every Playwright command of the healer on a shared stand, --list included", () => {
    const dir = project(top, "shared", ["paste"]);

    expect(
      hookBlockReason(
        call("vc-qa-healer", "Bash", { command: "npx --no playwright test --list tests/a.spec.ts" }),
        dir,
      ),
    ).toContain("runs no Playwright command here, not even --list");
  });

  test("lets the healer list the tests on a throwaway stack", () => {
    const dir = project(top, "throwaway", ["paste"]);

    expect(
      hookBlockReason(
        call("vc-qa-healer", "Bash", { command: "npx --no playwright test --list tests/a.spec.ts" }),
        dir,
      ),
    ).toBeUndefined();
  });
});

test.describe("the agents' guard in a suite with configurations", () => {
  let top = "";

  test.beforeEach(() => {
    top = realpathSync(mkdtempSync(join(tmpdir(), "vc-agent-guard-configurations-")));
    project(top, "throwaway", ["paste"]);
    mkdirSync(join(top, "configurations"));
    writeFileSync(join(top, "configurations", "local.json"), "{}\n");
  });

  test.afterEach(() => {
    rmSync(top, { recursive: true, force: true });
  });

  for (const command of [
    "CONFIGURATION=local node .claude/checks/contract.mts check --approved --implemented .qa/contracts/core-sign-in.md",
    "CONFIGURATION=local npx --no playwright test --list --reporter=json tests/a.spec.ts",
    "CONFIGURATION=local node .claude/checks/prove-fails.mts tests/a.spec.ts 12 signs in --project=api",
  ]) {
    test(`lets the judge name a configuration of the suite: ${command}`, () => {
      expect(hookBlockReason(call("vc-qa-judge", "Bash", { command }), top)).toBeUndefined();
    });
  }

  test("lets the reviewer and the healer name a configuration after the output file of a listing", () => {
    expect(
      hookBlockReason(
        call("vc-qa-reviewer", "Bash", {
          command:
            "PLAYWRIGHT_JSON_OUTPUT_FILE=.qa/runs/core-sign-in/review-list.api.json CONFIGURATION=local npx --no playwright test --list --reporter=json",
        }),
        top,
      ),
    ).toBeUndefined();
    expect(
      hookBlockReason(
        call("vc-qa-healer", "Bash", {
          command: "CONFIGURATION=local npx --no playwright test --list tests/a.spec.ts",
        }),
        top,
      ),
    ).toBeUndefined();
  });

  test("lets the reviewer name its listing after the project and the configuration the listing uses", () => {
    for (const command of [
      "PLAYWRIGHT_JSON_OUTPUT_FILE=.qa/runs/core-sign-in/review-list.ui.local.json CONFIGURATION=local npx --no playwright test --list --reporter=json --project=ui tests/a.spec.ts",
      "CONFIGURATION=local PLAYWRIGHT_JSON_OUTPUT_FILE=.qa/runs/core-sign-in/review-list.ui.local.json npx --no playwright test --list --reporter=json --project=ui tests/a.spec.ts",
    ]) {
      expect(hookBlockReason(call("vc-qa-reviewer", "Bash", { command }), top), command).toBeUndefined();
    }
  });

  for (const command of [
    "PLAYWRIGHT_JSON_OUTPUT_FILE=.qa/runs/core-sign-in/review-list.ui.local.json npx --no playwright test --list --reporter=json --project=ui tests/a.spec.ts",
    "PLAYWRIGHT_JSON_OUTPUT_FILE=.qa/runs/core-sign-in/review-list.ui.pa.json CONFIGURATION=local npx --no playwright test --list --reporter=json --project=ui tests/a.spec.ts",
    "PLAYWRIGHT_JSON_OUTPUT_FILE=.qa/runs/core-sign-in/review-list.ui.local.extra.json CONFIGURATION=local npx --no playwright test --list --reporter=json --project=ui tests/a.spec.ts",
  ]) {
    test(`blocks a reviewer's listing named after a configuration the command does not use: ${command}`, () => {
      expect(hookBlockReason(call("vc-qa-reviewer", "Bash", { command }), top)).toContain("blocked");
    });
  }

  for (const command of [
    "CONFIGURATION=pa node .claude/checks/contract.mts check .qa/contracts/core-sign-in.md",
    "CONFIGURATION=local CONFIGURATION=local node .claude/checks/contract.mts check .qa/contracts/core-sign-in.md",
    "CONFIGURATION=local rm -rf tests",
    "STAND_MODE=throwaway node .claude/checks/contract.mts check .qa/contracts/core-sign-in.md",
  ]) {
    test(`blocks another variable, an unknown configuration and what the command would block anyway: ${command}`, () => {
      expect(hookBlockReason(call("vc-qa-judge", "Bash", { command }), top)).toContain("blocked");
    });
  }
});

test.describe("the judge's prove-fails call", () => {
  let top = "";

  test.beforeEach(() => {
    top = project(realpathSync(mkdtempSync(join(tmpdir(), "vc-agent-guard-prove-"))), "throwaway", ["paste"]);
  });

  test.afterEach(() => {
    rmSync(top, { recursive: true, force: true });
  });

  test("may name the helper file that holds the assertion", () => {
    const command =
      "node .claude/checks/prove-fails.mts tests/api/auth/sign-in.spec.ts 129 refused --project=api --in=services/auth.ts";

    expect(hookBlockReason(call("vc-qa-judge", "Bash", { command }), top)).toBeUndefined();
  });

  for (const file of ["../other/helper.ts", "/etc/helper.ts", ".env", "services/.env.local", ".qa/runs/x.ts"]) {
    test(`may not name a helper outside the repository, a .env file or one under .qa: ${file}`, () => {
      const command = `node .claude/checks/prove-fails.mts tests/a.spec.ts 12 refused --in=${file}`;

      expect(hookBlockReason(call("vc-qa-judge", "Bash", { command }), top)).toContain("blocked");
    });
  }

  test("may name one helper file only", () => {
    const command = "node .claude/checks/prove-fails.mts tests/a.spec.ts 12 refused --in=a.ts --in=b.ts";

    expect(hookBlockReason(call("vc-qa-judge", "Bash", { command }), top)).toContain("blocked");
  });
});
