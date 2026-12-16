import type { SuiteWorld } from "../../../.claude/checks/facts-consistency.mts";

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "@playwright/test";

import { crossCheck } from "../../../.claude/checks/facts-consistency.mts";
import { parseProjectFacts } from "../../../.claude/checks/project-facts.mts";

const TEMPLATE = JSON.parse(
  readFileSync(join(import.meta.dirname, "..", "..", "..", "templates", "suite", ".qa", "project.json"), "utf8"),
);

function facts(extra: Record<string, unknown>): unknown {
  return { ...TEMPLATE, ...extra };
}

function problemsWith(
  extra: Record<string, unknown>,
  files: readonly string[],
  dirs: readonly string[] = [],
): string[] {
  const world: SuiteWorld = {
    packageDir: ".",
    scripts: () => new Set(["typecheck", "check", "seed", "test", "test:unit"]),
    projects: undefined,
    projectsNote: "not read in this test",
    hasConfig: true,
    isDirectory: (path) =>
      dirs.includes(path) ||
      TEMPLATE.healerPaths.includes(path) ||
      Object.values(TEMPLATE.layout.layers).includes(path),
    isFile: (path) => files.includes(path),
  };
  return crossCheck(parseProjectFacts(facts(extra)), world).problems;
}

test.describe("the project's read-only scripts in the facts", () => {
  test("reads them, and leaves the field out when the facts do not have it", () => {
    const scripts = [".claude/skills/migrate/scripts/inventory.mjs", "scripts/list-scenarios.ts"];

    expect(parseProjectFacts(facts({ readOnlyScripts: scripts })).readOnlyScripts).toEqual(scripts);
    expect(parseProjectFacts(facts({})).readOnlyScripts).toBeUndefined();
  });

  for (const script of [
    ".claude/checks/contract.mts",
    ".claude/hooks/readonly-shell.mts",
    "../other-repo/run.mjs",
    "scripts/run.sh",
    "scripts/.env.mjs",
    "PROGRA~1/run.mjs",
  ]) {
    test(`refuses a script that is not a plain Node script of the project: ${script}`, () => {
      expect(() => parseProjectFacts(facts({ readOnlyScripts: [script] }))).toThrow(
        "readOnlyScripts[0] must be a Node script",
      );
    });
  }

  test("names a listed script that the repository does not have", () => {
    expect(
      problemsWith({ readOnlyScripts: ["scripts/inventory.mjs", "scripts/missing.mjs"] }, ["scripts/inventory.mjs"]),
    ).toEqual([
      'readOnlyScripts[1] "scripts/missing.mjs" is not a file of the repository: fix the path or remove the entry',
    ]);
  });
});

test.describe("the planner's paths in the facts", () => {
  test("reads files and directories, and leaves the field out when the facts do not have it", () => {
    const paths = ["docs/migration/ledger.json", "docs/decisions/"];

    expect(parseProjectFacts(facts({ plannerPaths: paths })).plannerPaths).toEqual(paths);
    expect(parseProjectFacts(facts({})).plannerPaths).toBeUndefined();
  });

  test("reads a file pattern with one `*` in its name", () => {
    const paths = ["docs/*-preconditions.md", "docs/waves/wave-*.json", "docs/*.md"];

    expect(parseProjectFacts(facts({ plannerPaths: paths })).plannerPaths).toEqual(paths);
  });

  for (const [path, message] of [
    ["tests/cart/cart.spec.ts", "plannerPaths[0] must not be a spec"],
    ["docs/.env.local", "plannerPaths[0] must not be a spec, a test file or a .env file"],
    [".qa/runs/", "plannerPaths[0] must be a plain directory"],
    ["tests/*.spec.ts", "plannerPaths[0] must not be a spec"],
    ["docs/.env*", "plannerPaths[0] must not be a spec, a test file or a .env file"],
    ["tests/*.ts", "plannerPaths[0] must not be a spec"],
    ["tests/cart-*", "plannerPaths[0] must not be a spec"],
    ["docs/*env", "plannerPaths[0] must not be a spec, a test file or a .env file"],
    ["docs/*/notes.md", "plannerPaths[0] may hold a `*` only in its file name"],
    ["docs/*", "plannerPaths[0] a pattern is a file name with one `*` and fixed text beside it"],
    ["docs/*-*.md", "plannerPaths[0] a pattern is a file name with one `*`"],
    ["*-preconditions.md", "plannerPaths[0] a pattern is a file name with one `*`"],
    [".qa/*-notes.md", "plannerPaths[0] must be a plain directory"],
  ] as const) {
    test(`refuses a spec, a .env file and the kit's own directories: ${path}`, () => {
      expect(() => parseProjectFacts(facts({ plannerPaths: [path] }))).toThrow(message);
    });
  }

  test("accepts a file the planner is to create in a directory that exists", () => {
    expect(
      problemsWith(
        { plannerPaths: ["docs/ledger.json", "docs/decisions/", "docs/nz-preconditions.md"] },
        ["docs/ledger.json"],
        ["docs", "docs/decisions"],
      ),
    ).toEqual([]);
  });

  test("accepts a file pattern whose directory exists, and names one whose directory does not", () => {
    expect(
      problemsWith({ plannerPaths: ["docs/*-preconditions.md", "notes/*-preconditions.md"] }, [], ["docs"]),
    ).toEqual([
      'plannerPaths[1] "notes/*-preconditions.md" names files in notes/, which the repository does not have: create the directory or fix the entry',
    ]);
  });

  test("names a listed directory, or the directory of a listed file, that the repository does not have", () => {
    expect(problemsWith({ plannerPaths: ["docs/decisions/", "notes/nz-preconditions.md"] }, [], ["docs"])).toEqual([
      'plannerPaths[0] "docs/decisions/" is not a directory of the repository: create it or remove the entry',
      'plannerPaths[1] "notes/nz-preconditions.md" is no file of the repository, and its directory notes/ does not exist for the planner to create it in: create the directory or fix the entry',
    ]);
  });
});

test.describe("the project's judge roles in the facts", () => {
  test("reads each role with its criteria file, and leaves the field out when the facts do not have it", () => {
    const roles = { "migration-wave": ".claude/skills/migration-judge/SKILL.md" };

    expect(parseProjectFacts(facts({ judgeRoles: roles })).judgeRoles).toEqual(roles);
    expect(parseProjectFacts(facts({})).judgeRoles).toBeUndefined();
  });

  for (const [roles, message] of [
    [{ expert: "docs/expert.md" }, 'judgeRoles["expert"] must be named'],
    [{ "Wave Judge": "docs/wave.md" }, 'judgeRoles["Wave Judge"] must be named'],
    [{ wave: "docs/wave.txt" }, 'judgeRoles["wave"] must be a Markdown file'],
  ] as const) {
    test(`refuses a role of the kit, a role name that is not plain and a criteria file that is not Markdown: ${JSON.stringify(roles)}`, () => {
      expect(() => parseProjectFacts(facts({ judgeRoles: roles }))).toThrow(message);
    });
  }

  test("names a criteria file that the repository does not have", () => {
    expect(
      problemsWith({ judgeRoles: { wave: "docs/wave-criteria.md", other: "docs/missing.md" } }, [
        "docs/wave-criteria.md",
      ]),
    ).toEqual([
      'judgeRoles["other"] "docs/missing.md" is not a file of the repository: fix the path or remove the role',
    ]);
  });
});

test.describe("the code host in the facts", () => {
  test("reads its kind and routes, with paste when the routes are left out", () => {
    expect(parseProjectFacts(facts({ codeHost: { kind: "github", routes: ["cli", "mcp"] } })).codeHost).toEqual({
      kind: "github",
      routes: ["cli", "mcp"],
    });
    expect(parseProjectFacts(facts({ codeHost: { kind: "azure-repos" } })).codeHost).toEqual({
      kind: "azure-repos",
      routes: ["paste"],
    });
    expect(parseProjectFacts(facts({})).codeHost).toBeUndefined();
  });

  test("refuses a code host without a kind, with no routes or with a route the kit does not know", () => {
    expect(() => parseProjectFacts(facts({ codeHost: { routes: ["cli"] } }))).toThrow("codeHost.kind");
    expect(() => parseProjectFacts(facts({ codeHost: { kind: "github", routes: [] } }))).toThrow(
      "codeHost.routes is empty",
    );
    expect(() => parseProjectFacts(facts({ codeHost: { kind: "github", routes: ["ssh"] } }))).toThrow(
      "codeHost.routes[0] is not a route",
    );
  });
});
