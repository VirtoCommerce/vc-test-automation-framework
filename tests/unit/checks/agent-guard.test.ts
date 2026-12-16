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

test.describe("the agents' browser in a suite with configurations", () => {
  const SECRET = "Very-Secret-Value-1";
  let top = "";

  test.beforeEach(() => {
    top = realpathSync(mkdtempSync(join(tmpdir(), "vc-agent-guard-stands-")));
    project(top, "throwaway", ["paste"]);
    writeFileSync(join(top, ".env"), `CONFIGURATION=us\nADMIN_PASSWORD=${SECRET}\n`);
    writeFileSync(join(top, ".env.eu"), `ADMIN_PASSWORD=${SECRET}\n`);
    mkdirSync(join(top, "configurations"));
    const stand = (frontend: number, backend: number) =>
      JSON.stringify({
        FRONTEND_BASE_URL: `https://localhost:${frontend}`,
        BACKEND_BASE_URL: `http://localhost:${backend}`,
      });
    writeFileSync(join(top, "configurations", "us.json"), stand(3000, 8080));
    writeFileSync(join(top, "configurations", "eu.json"), stand(3200, 8280));
    writeFileSync(join(top, "configurations", "broken.json"), "{}");
  });

  test.afterEach(() => {
    rmSync(top, { recursive: true, force: true });
  });

  function navigate(url: string): string | undefined {
    return hookBlockReason(call("vc-qa-planner", "mcp__playwright__browser_navigate", { url }), top);
  }

  test("opens the stand of the configuration the session runs with and of every other configuration of the suite", () => {
    expect(navigate("https://localhost:3000/sign-in")).toBeUndefined();
    expect(navigate("https://localhost:3200/sign-in")).toBeUndefined();
    expect(navigate("http://localhost:8280/docs")).toBeUndefined();
  });

  test("opens nothing outside the suite's stands, and names them without a secret", () => {
    const reason = navigate("https://example.com/");

    expect(reason).toContain("https://localhost:3200");
    expect(reason).toContain("not https://example.com; blocked");
    expect(reason).not.toContain(SECRET);
  });
});

function withFacts(top: string, extra: Record<string, unknown>): void {
  const factsFile = join(top, ".qa", "project.json");
  writeFileSync(factsFile, JSON.stringify({ ...JSON.parse(readFileSync(factsFile, "utf8")), ...extra }));
}

test.describe("the code host and tracker reads the facts declare", () => {
  let top = "";

  test.beforeEach(() => {
    top = project(realpathSync(mkdtempSync(join(tmpdir(), "vc-agent-guard-hosts-"))), "throwaway", ["paste"]);
  });

  test.afterEach(() => {
    rmSync(top, { recursive: true, force: true });
  });

  function planner(command: string): string | undefined {
    return hookBlockReason(call("vc-qa-planner", "Bash", { command }), top);
  }

  test("lets the planner read pull requests with gh when the code host is GitHub over the cli route", () => {
    withFacts(top, { codeHost: { kind: "github", routes: ["cli", "paste"] } });

    expect(planner("gh pr view 264 --json number,title,state,baseRefName,headRefName,files,url")).toBeUndefined();
    expect(planner("gh pr diff 264")).toBeUndefined();
    expect(planner("gh pr list --state open")).toBeUndefined();
    expect(planner("az repos pr show --id 264")).toContain("gh pr view|diff|list");
    expect(planner("az devops invoke --area wit --resource workitems --route-parameters id=1")).toContain("blocked");
  });

  for (const command of [
    "gh pr merge 264",
    "gh pr comment 264 --body done",
    "gh pr view 264 --web",
    "gh pr view 264 -w",
    "gh pr view 264; gh pr merge 264",
    "gh pr diff $(cat .env)",
    "gh api repos/o/r/pulls/264",
  ]) {
    test(`blocks a GitHub command that writes, opens a browser or chains another: ${command}`, () => {
      withFacts(top, { codeHost: { kind: "github", routes: ["cli"] } });

      expect(planner(command)).toContain("blocked");
    });
  }

  test("lets the planner read Azure Repos and Azure Boards when the facts declare them over the cli route", () => {
    withFacts(top, {
      codeHost: { kind: "azure-repos", routes: ["cli"] },
      tracker: { kind: "azure-boards", keyPattern: "^\\d+$", routes: ["cli"] },
    });

    expect(planner("az repos pr show --id 264")).toBeUndefined();
    expect(planner("az repos show --repository suite")).toBeUndefined();
    expect(planner("az boards work-item show --id 42")).toBeUndefined();
    expect(
      planner("az devops invoke --area wiki --resource pages --route-parameters wikiIdentifier=docs"),
    ).toBeUndefined();
    expect(
      planner("az devops invoke --area wit --resource workitems --http-method PATCH --in-file body.json"),
    ).toContain("blocked");
    expect(planner("gh pr view 264")).toContain("blocked");
  });

  test("allows no code host command to a project whose facts declare no code host, naming why", () => {
    const reason = planner("az repos list");

    expect(reason).toContain("no code host or tracker command");
    expect(planner("gh pr view 264")).toContain("blocked");
  });

  test("allows no command of a code host read over other routes only", () => {
    withFacts(top, { codeHost: { kind: "github", routes: ["mcp", "paste"] } });

    expect(planner("gh pr view 264")).toContain("blocked");
    expect(
      hookBlockReason(call("vc-qa-planner", "mcp__github__get_pull_request", { pullNumber: 264 }), top),
    ).toBeUndefined();
    expect(
      hookBlockReason(call("vc-qa-planner", "mcp__github__merge_pull_request", { pullNumber: 264 }), top),
    ).toContain("blocked");
  });
});

test.describe("the project's read-only scripts the facts list", () => {
  const SCRIPT = ".claude/skills/migrate/scripts/inventory.mjs";
  let top = "";

  test.beforeEach(() => {
    top = project(realpathSync(mkdtempSync(join(tmpdir(), "vc-agent-guard-scripts-"))), "throwaway", ["paste"]);
    withFacts(top, { readOnlyScripts: [SCRIPT] });
    mkdirSync(join(top, ".claude", "skills", "migrate", "scripts"), { recursive: true });
    writeFileSync(join(top, SCRIPT), "");
  });

  test.afterEach(() => {
    rmSync(top, { recursive: true, force: true });
  });

  function bash(agent: string, command: string): string | undefined {
    return hookBlockReason(call(agent, "Bash", { command }), top);
  }

  test("lets every guarded agent run a read-only script the facts list, with plain words", () => {
    expect(bash("vc-qa-planner", `node ${SCRIPT} ../checkout --scenario PlacingAnOrder`)).toBeUndefined();
    expect(bash("vc-qa-reviewer", `node ${SCRIPT} ../checkout --json`)).toBeUndefined();
    expect(bash("vc-qa-healer", `node ${SCRIPT} ../checkout`)).toBeUndefined();
    expect(bash("vc-qa-judge", `node ${SCRIPT} ../checkout`)).toBeUndefined();
  });

  for (const command of [
    "node .claude/skills/migrate/scripts/other.mjs ../checkout",
    `node ${SCRIPT} .env`,
    `node ${SCRIPT} ../checkout; rm -rf docs`,
    `node ${SCRIPT} "$(cat .env)"`,
    `node --eval x ${SCRIPT}`,
  ]) {
    test(`blocks a script the facts do not list, and a listed one with a .env file or shell syntax: ${command}`, () => {
      expect(bash("vc-qa-planner", command)).toContain("blocked");
    });
  }

  test("names the facts' scripts and why a probe is not the planner's when it blocks", () => {
    const reason = bash("vc-qa-planner", "npx --no playwright test .qa/probes/menu.spec.ts");

    expect(reason).toContain(`node ${SCRIPT} <words>`);
    expect(reason).toContain("observed: pending oracle for the explorer");
  });
});

test.describe("the planner's paths the facts list", () => {
  let top = "";

  test.beforeEach(() => {
    top = project(realpathSync(mkdtempSync(join(tmpdir(), "vc-agent-guard-planner-"))), "throwaway", ["paste"]);
    withFacts(top, { plannerPaths: ["docs/migration/ledger.json", "docs/decisions/"] });
    mkdirSync(join(top, "docs", "migration"), { recursive: true });
    mkdirSync(join(top, "docs", "decisions"), { recursive: true });
    writeFileSync(join(top, "docs", "migration", "ledger.json"), "[]");
  });

  test.afterEach(() => {
    rmSync(top, { recursive: true, force: true });
  });

  function write(file: string): string | undefined {
    return hookBlockReason(call("vc-qa-planner", "Write", { file_path: join(top, file), content: "{}" }), top);
  }

  test("lets the planner write a file or inside a directory the facts list, besides its contract", () => {
    expect(write(".qa/contracts/ABC-1.md")).toBeUndefined();
    expect(write("docs/migration/ledger.json")).toBeUndefined();
    expect(write("docs/decisions/ABC-1.md")).toBeUndefined();
  });

  test("blocks the planner's other writes and names the paths it may write", () => {
    const reason = write("docs/migration/waves.json");

    expect(reason).toContain("docs/migration/ledger.json");
    expect(reason).toContain("docs/decisions/");
    expect(reason).toContain("blocked");
    expect(write("docs/decisions/.env")).toContain("blocked");
    expect(write("tests/a.spec.ts")).toContain("blocked");
  });

  test("blocks a spec or test file inside a directory the facts list", () => {
    expect(write("docs/decisions/cart.spec.ts")).toContain("blocked");
    expect(write("docs/decisions/nested/cart.test.mts")).toContain("blocked");
    expect(write("docs/decisions/Cart.Spec.TS")).toContain("blocked");
    expect(write("docs/decisions/spec-notes.md")).toBeUndefined();
  });

  test("lets the planner create a listed file that does not exist yet, in a directory that does", () => {
    withFacts(top, { plannerPaths: ["docs/nz-preconditions.md", "notes/kh-preconditions.md", "docs/waves/"] });

    expect(write("docs/nz-preconditions.md")).toBeUndefined();
    expect(write("docs/other-preconditions.md")).toContain("blocked");
    expect(write("notes/kh-preconditions.md")).toContain(
      "notes/kh-preconditions.md (once its directory notes/ exists)",
    );
    expect(write("docs/waves/wave-1.md")).toContain("docs/waves/ (once it exists)");
  });

  test("lets the planner write each file a listed pattern matches, directly in its directory", () => {
    withFacts(top, { plannerPaths: ["docs/*-preconditions.md", "notes/*-preconditions.md", "docs/*-helper.ts"] });

    expect(write("docs/nz-preconditions.md")).toBeUndefined();
    expect(write("docs/kh-preconditions.md")).toBeUndefined();
    expect(write("docs/-preconditions.md")).toContain("blocked");
    expect(write("docs/nz-preconditions.md.bak")).toContain("blocked");
    expect(write("docs/migration/nz-preconditions.md")).toContain("blocked");
    expect(write("docs/cart.spec.ts")).toContain("blocked");
    expect(write("docs/cart-helper.ts")).toBeUndefined();
    expect(write("notes/kh-preconditions.md")).toContain("notes/*-preconditions.md (once its directory notes/ exists)");
  });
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

  test("may leave out the title words, as prove-fails takes the test from the line", () => {
    for (const command of [
      "node .claude/checks/prove-fails.mts tests/a.spec.ts 12",
      "node .claude/checks/prove-fails.mts tests/a.spec.ts 12 --project=api",
    ]) {
      expect(hookBlockReason(call("vc-qa-judge", "Bash", { command }), top), command).toBeUndefined();
    }
  });

  test("may name the test with its title words", () => {
    const command = "node .claude/checks/prove-fails.mts tests/a.spec.ts 12 signs in with a password --project=api";

    expect(hookBlockReason(call("vc-qa-judge", "Bash", { command }), top)).toBeUndefined();
  });

  test("may name a line of the test with --test-line when the assertion is in the --in helper", () => {
    for (const command of [
      "node .claude/checks/prove-fails.mts tests/api/cart/cart.spec.ts 40 --in=services/cart.ts --test-line=18",
      "node .claude/checks/prove-fails.mts tests/api/cart/cart.spec.ts 40 --project=api --in=services/cart.ts --test-line=18",
      "node .claude/checks/prove-fails.mts tests/api/cart/cart.spec.ts 40 adds a line --test-line=18 --in=services/cart.ts",
    ]) {
      expect(hookBlockReason(call("vc-qa-judge", "Bash", { command }), top), command).toBeUndefined();
    }
  });

  test("may put the flags anywhere and start a title word with one -, as prove-fails reads them", () => {
    for (const command of [
      "node .claude/checks/prove-fails.mts tests/cart.spec.ts 40 rejects a quantity of -1 --project=api",
      "node .claude/checks/prove-fails.mts --project=api tests/a.spec.ts 12",
      "node .claude/checks/prove-fails.mts --in=services/cart.ts --test-line=18 tests/cart.spec.ts 40",
    ]) {
      expect(hookBlockReason(call("vc-qa-judge", "Bash", { command }), top), command).toBeUndefined();
    }
  });

  test("names the prove-fails shape when it refuses a call", () => {
    const command = "node .claude/checks/prove-fails.mts tests/a.spec.ts 12 --test-line=5";

    expect(hookBlockReason(call("vc-qa-judge", "Bash", { command }), top)).toContain(
      "<spec> <line> [<title words>] [--project=<name>] [--in=<file> [--test-line=<line>]]",
    );
  });

  for (const command of [
    "node .claude/checks/prove-fails.mts tests/a.spec.ts 12 --test-line=5",
    "node .claude/checks/prove-fails.mts tests/a.spec.ts 12 --project=api --test-line=5",
    "node .claude/checks/prove-fails.mts tests/a.spec.ts 12 --in=a.ts --test-line=5 --test-line=6",
    "node .claude/checks/prove-fails.mts tests/a.spec.ts 12 --in=a.ts --test-line=five",
    "node .claude/checks/prove-fails.mts tests/a.spec.ts 12 --in=a.ts --test-line",
    "node .claude/checks/prove-fails.mts tests/a.spec.ts 12 --in=a.ts --grep=x",
  ]) {
    test(`may not give --test-line without --in, twice, without a number, or another flag: ${command}`, () => {
      expect(hookBlockReason(call("vc-qa-judge", "Bash", { command }), top)).toContain("blocked");
    });
  }

  for (const command of [
    "node .claude/checks/prove-fails.mts .qa/runs/a.spec.ts 12",
    "node .claude/checks/prove-fails.mts tests/.qa/a.spec.ts 12 refused",
    "node .claude/checks/prove-fails.mts .env 12",
    "node .claude/checks/prove-fails.mts tests/.env.local 12 refused",
    "node .claude/checks/prove-fails.mts tests/a.spec.ts 12 .env",
    "node .claude/checks/prove-fails.mts tests/a.spec.ts 12 reads .qa/project.json",
    "node .claude/checks/prove-fails.mts tests/a.spec.ts 12 --in=.qa/a.ts --test-line=5",
    "node .claude/checks/prove-fails.mts tests/a.spec.ts 12 --in=.env --test-line=5",
  ]) {
    test(`may not name a path or word under .qa or naming a .env file: ${command}`, () => {
      expect(hookBlockReason(call("vc-qa-judge", "Bash", { command }), top)).toContain("blocked");
    });
  }
});
