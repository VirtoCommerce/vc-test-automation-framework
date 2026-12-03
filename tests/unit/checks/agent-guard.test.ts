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
