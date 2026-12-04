import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, test } from "@playwright/test";

import { refusal } from "../../../.claude/checks/prune.mts";

const KNOWLEDGE_DIR = ".qa/knowledge";

test.describe("refusal", () => {
  let root = "";

  test.beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), "vc-prune-")));
    mkdirSync(join(root, KNOWLEDGE_DIR), { recursive: true });
    writeFileSync(join(root, ".qa", "..notes.md"), "");
    writeFileSync(join(root, "outside.md"), "");
  });

  test.afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  test("lets a file under .qa/ whose name starts with two dots be removed", () => {
    expect(refusal(root, ".qa/..notes.md", KNOWLEDGE_DIR)).toBeUndefined();
  });

  test("refuses a path that leaves .qa/", () => {
    expect(refusal(root, ".qa/../outside.md", KNOWLEDGE_DIR)).toBe("not under .qa/");
    expect(refusal(root, "outside.md", KNOWLEDGE_DIR)).toBe("not under .qa/");
  });

  test("refuses the knowledge directory", () => {
    expect(refusal(root, KNOWLEDGE_DIR, KNOWLEDGE_DIR)).toBe(`inside the knowledge directory ${KNOWLEDGE_DIR}`);
  });
});
