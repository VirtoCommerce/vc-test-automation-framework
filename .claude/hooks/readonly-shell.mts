import type { hookBlockReason, sharedStandBlockReason } from "../checks/readonly-shell.mts";

import { readFileSync } from "node:fs";
import { basename } from "node:path";

type HookBlockReason = typeof hookBlockReason;
type SharedStandBlockReason = typeof sharedStandBlockReason;

const CLI_FILE_NAME = "readonly-shell.mts";
const MODULE = "../checks/readonly-shell.mts";
const GUARDED_AGENTS = [
  "vc-qa-reviewer",
  "vc-qa-explorer",
  "vc-qa-coverage",
  "vc-qa-judge",
  "vc-qa-healer",
  "vc-qa-planner",
];
const STDIN = 0;
const BLOCK_EXIT_CODE = 2;

function readStdin(): string {
  try {
    return readFileSync(STDIN, "utf8");
  } catch {
    return "";
  }
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function guardedAgentOf(input: unknown): string | undefined {
  if (typeof input !== "object" || input === null || !("agent_type" in input)) {
    return undefined;
  }
  const agent = input.agent_type;
  if (typeof agent !== "string") {
    return undefined;
  }
  return GUARDED_AGENTS.includes(agent.split(":").pop() ?? "") ? agent : undefined;
}

function block(reason: string): void {
  process.stderr.write(`${reason}\n`);
  process.exitCode = BLOCK_EXIT_CODE;
}

function isShellCall(input: unknown): boolean {
  if (typeof input !== "object" || input === null || !("tool_name" in input)) {
    return false;
  }
  return input.tool_name === "Bash" || input.tool_name === "PowerShell";
}

async function main(): Promise<void> {
  const input = parse(readStdin());
  const agent = guardedAgentOf(input);
  const projectDir = process.env["CLAUDE_PROJECT_DIR"] ?? process.cwd();
  if (agent === undefined) {
    // Every caller, the main session included: on a shared stand a seed, a test run or a writing request is refused.
    // A check that cannot run lets the call pass here; the restricted agents below fail closed.
    if (isShellCall(input)) {
      try {
        const shell: { sharedStandBlockReason: SharedStandBlockReason } = await import(MODULE);
        const reason = shell.sharedStandBlockReason(input, projectDir);
        if (reason !== undefined) {
          block(reason);
        }
      } catch {
        // nothing to block on
      }
    }
    return;
  }
  try {
    const shell: { hookBlockReason: HookBlockReason; sharedStandBlockReason: SharedStandBlockReason } = await import(
      MODULE
    );
    const reason = shell.sharedStandBlockReason(input, projectDir) ?? shell.hookBlockReason(input, projectDir);
    if (reason !== undefined) {
      block(reason);
    }
  } catch {
    block(`${agent} is restricted and its check could not run; blocked`);
  }
}

if (basename(process.argv[1] ?? "") === CLI_FILE_NAME) {
  await main();
}
