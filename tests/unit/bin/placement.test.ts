import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, test } from "@playwright/test";

const BIN = fileURLToPath(new URL("../../../bin/vc-qa-agents.mjs", import.meta.url));

function runBin(cwd: string, ...args: string[]): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(process.execPath, [BIN, ...args], { cwd, encoding: "utf8" });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

test.describe("vc-qa-agents placement", () => {
  let top = "";

  test.beforeEach(() => {
    top = realpathSync(mkdtempSync(join(tmpdir(), "vc-placement-")));
  });

  test.afterEach(() => {
    rmSync(top, { recursive: true, force: true });
  });

  for (const args of [["--help"], ["-h"], ["help"], ["init", "--help"]]) {
    test(`prints the usage and writes nothing: ${args.join(" ")}`, () => {
      const result = runBin(top, ...args);

      expect(result.status).toBe(0);
      expect(result.stdout).toContain("Usage:");
      expect(readdirSync(top)).toEqual([]);
    });
  }

  test("refuses to install in a subdirectory of a git repository", () => {
    mkdirSync(join(top, ".git"));
    const suite = join(top, "suite");
    mkdirSync(suite);

    const result = runBin(suite);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`not its root: run vc-qa-agents from ${top}`);
    expect(readdirSync(suite)).toEqual([]);
  });

  test("refuses to install below a directory that already holds the agents' facts", () => {
    mkdirSync(join(top, ".qa"));
    writeFileSync(join(top, ".qa", "project.json"), "{}\n");
    const suite = join(top, "suite");
    mkdirSync(suite);

    for (const args of [[], ["init"], ["uninstall"], ["doctor"]]) {
      const result = runBin(suite, ...args);

      expect(result.status, args.join(" ")).toBe(1);
      expect(result.stderr, args.join(" ")).toContain(`the QA agents are already set up in ${top}`);
    }
    expect(readdirSync(suite)).toEqual([]);
  });

  test("takes a worktree nested below the agents as a repository root of its own", () => {
    mkdirSync(join(top, ".git"));
    mkdirSync(join(top, ".qa"));
    writeFileSync(join(top, ".qa", "project.json"), "{}\n");
    const worktree = join(top, ".claude", "worktrees", "feature");
    mkdirSync(worktree, { recursive: true });
    writeFileSync(join(worktree, ".git"), `gitdir: ${join(top, ".git", "worktrees", "feature")}\n`);

    const result = runBin(worktree, "uninstall");

    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
  });

  test("uninstalls the agents already installed in a subdirectory of a git repository", () => {
    mkdirSync(join(top, ".git"));
    const suite = join(top, "suite");
    mkdirSync(join(suite, ".claude"), { recursive: true });
    writeFileSync(join(suite, ".claude", ".vc-qa-agents.json"), JSON.stringify({ files: {} }));

    const result = runBin(suite, "uninstall");

    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(readdirSync(join(suite, ".claude"))).toEqual([]);
  });
});
