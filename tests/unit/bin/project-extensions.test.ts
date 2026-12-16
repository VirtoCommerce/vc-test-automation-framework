import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, test } from "@playwright/test";

import { projectExtensionLines } from "../../../bin/lib/project-extensions.mjs";

const KIT_SKILLS = new Set(["vc-plan-implementation"]);

test.describe("the note on a repository's own skills after an update", () => {
  let dir = "";

  function file(path: string, text = ""): void {
    mkdirSync(join(dir, path, ".."), { recursive: true });
    writeFileSync(join(dir, path), text);
  }

  function facts(extra: Record<string, unknown> = {}): void {
    file(".qa/project.json", JSON.stringify({ suiteDir: ".", ...extra }));
  }

  test.beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "vc-project-extensions-"));
    file(".claude/skills/vc-plan-implementation/SKILL.md");
    file(".claude/skills/vc-plan-implementation/scripts/kit.mjs");
  });

  test.afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  test("names the scripts and asks for readOnlyScripts and plannerPaths when the facts set neither", () => {
    facts();
    file(".claude/skills/migrate/SKILL.md");
    file(".claude/skills/migrate/scripts/inventory.mjs");
    file(".claude/skills/migrate/scripts/lib/ledger.ts");
    file(".claude/skills/migrate/scripts/README.md");

    const lines = projectExtensionLines(dir, KIT_SKILLS);

    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain(
      "Your skills have Node scripts (.claude/skills/migrate/scripts/inventory.mjs, .claude/skills/migrate/scripts/lib/ledger.ts)",
    );
    expect(lines[0]).toContain("has no readOnlyScripts");
    expect(lines[0]).not.toContain("kit.mjs");
    expect(lines[1]).toContain("Your skills (migrate)");
    expect(lines[1]).toContain("has no plannerPaths");
    expect(lines[1]).toContain("a pattern such as docs/*-notes.md");
  });

  test("asks only for plannerPaths when the repository's skills have no scripts", () => {
    facts({ readOnlyScripts: [] });
    file(".claude/skills/migrate/SKILL.md");

    expect(projectExtensionLines(dir, KIT_SKILLS)).toEqual([expect.stringContaining("has no plannerPaths")]);
  });

  test("says nothing once the facts set both fields, even to an empty list", () => {
    facts({ readOnlyScripts: [], plannerPaths: [] });
    file(".claude/skills/migrate/scripts/inventory.mjs");

    expect(projectExtensionLines(dir, KIT_SKILLS)).toEqual([]);
  });

  test("says nothing with no skills of the repository's own, or facts it cannot read", () => {
    facts();
    expect(projectExtensionLines(dir, KIT_SKILLS)).toEqual([]);

    file(".claude/skills/migrate/scripts/inventory.mjs");
    file(".qa/project.json", "{");
    expect(projectExtensionLines(dir, KIT_SKILLS)).toEqual([]);
  });
});
