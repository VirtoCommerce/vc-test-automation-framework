import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const SKILLS_DIR = join(".claude", "skills");
const FACTS_FILE = ".qa/project.json";
const SCRIPT_FILE = /\.(mjs|cjs|js|mts|cts|ts)$/;
const SHOWN = 3;

function factsOf(target) {
  try {
    const facts = JSON.parse(readFileSync(join(target, FACTS_FILE), "utf8"));
    return facts !== null && typeof facts === "object" && !Array.isArray(facts) ? facts : undefined;
  } catch {
    return undefined;
  }
}

function scriptsUnder(dir, shown) {
  if (!existsSync(dir)) {
    return [];
  }
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = `${shown}/${entry.name}`;
    if (entry.isDirectory()) {
      return scriptsUnder(join(dir, entry.name), path);
    }
    return SCRIPT_FILE.test(entry.name) ? [path] : [];
  });
}

function listed(items) {
  const more = items.length > SHOWN ? `, and ${items.length - SHOWN} more` : "";
  return `${items.slice(0, SHOWN).join(", ")}${more}`;
}

/**
 * The lines that name what the read-only hook now refuses a repository's own skills: their Node scripts under
 * `.claude/skills/<skill>/scripts/`, when the facts have no `readOnlyScripts`, and any file such a skill has the planner
 * write, when the facts have no `plannerPaths`. Says nothing when the facts set the field, when there are no project
 * skills, or when `.qa/project.json` cannot be read (its own check reports that).
 *
 * @param target - The repository root.
 * @param kitSkills - The names of the skill directories that are the package's, not the repository's.
 */
export function projectExtensionLines(target, kitSkills) {
  const facts = factsOf(target);
  const skillsDir = join(target, SKILLS_DIR);
  if (facts === undefined || !existsSync(skillsDir)) {
    return [];
  }
  const skills = readdirSync(skillsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !kitSkills.has(entry.name))
    .map((entry) => entry.name)
    .sort();
  const lines = [];
  const scripts = skills.flatMap((skill) =>
    scriptsUnder(join(skillsDir, skill, "scripts"), `.claude/skills/${skill}/scripts`),
  );
  if (scripts.length > 0 && facts.readOnlyScripts === undefined) {
    lines.push(
      `Your skills have Node scripts (${listed(scripts)}) and ${FACTS_FILE} has no readOnlyScripts: the read-only ` +
        "hook refuses every one of them to the planner and the read-only agents. List those that only read in " +
        "readOnlyScripts; an empty list says none does (QA agents guide, Describe your repository).",
    );
  }
  if (skills.length > 0 && facts.plannerPaths === undefined) {
    lines.push(
      `Your skills (${listed(skills)}) may have the planner write a file besides its contract, such as a ledger, and ` +
        `${FACTS_FILE} has no plannerPaths: the read-only hook refuses the planner any such write. List those files ` +
        "or directories in plannerPaths (a file may be new, or a pattern such as docs/*-notes.md); an empty list says none.",
    );
  }
  return lines;
}
