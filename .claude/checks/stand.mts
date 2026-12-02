import { basename } from "node:path";

import { runVariables, signInStatus } from "./browser-secrets.mts";
import { findProjectDir } from "./project-facts.mts";

const CLI_FILE_NAME = "stand.mts";
const ORIGINS = [
  ["frontend", "FRONTEND_BASE_URL"],
  ["backend", "BACKEND_BASE_URL"],
] as const;

export type StandOrigins = Record<(typeof ORIGINS)[number][0], string>;

/**
 * The origins of the stand the tests run against, from `FRONTEND_BASE_URL` and `BACKEND_BASE_URL` in the run's
 * variables (`runVariables`: the shell over the suite's `.env`). Only the origin of each is returned (scheme, host and
 * port), never a path, a query or user info, so the read-only agents learn where the stand is without reading `.env`.
 * This is the one exception to "never print `.env`": the origins and nothing else.
 *
 * @throws Error naming the variable that is unset or not an http or https address.
 */
export function standOrigins(vars: Readonly<Record<string, string | undefined>>): StandOrigins {
  const origins: Partial<StandOrigins> = {};
  for (const [name, variable] of ORIGINS) {
    const value = vars[variable] ?? "";
    const url = URL.parse(value);
    if (url === null || (url.protocol !== "http:" && url.protocol !== "https:")) {
      throw new Error(`stand: ${variable} is ${value === "" ? "not set" : "not an http or https address"}`);
    }
    origins[name] = url.origin;
  }
  return origins as StandOrigins;
}

export const STAND_MODES = ["throwaway", "shared"] as const;

export type StandMode = (typeof STAND_MODES)[number];

/**
 * Whether the stand may be written to, from `STAND_MODE` in the run's variables. `throwaway` (the default) is a stand the
 * suite brings up and throws away, where agents seed, run tests and write; `shared` belongs to another team and is
 * read-only: no seed, no test run but `--list`, no `arrange`, no request that writes. A value that is neither counts as
 * `shared`, so a typo never opens a shared stand.
 */
export function standMode(vars: Readonly<Record<string, string | undefined>>): StandMode {
  const value = vars["STAND_MODE"]?.trim().toLowerCase();
  return value === undefined || value === "" || value === "throwaway" ? "throwaway" : "shared";
}

if (basename(process.argv[1] ?? "") === CLI_FILE_NAME) {
  try {
    const projectDir = findProjectDir();
    const vars = runVariables(projectDir);
    const origins = standOrigins(vars);
    process.stdout.write(
      `frontend: ${origins.frontend}\nbackend: ${origins.backend}\nmode: ${standMode(vars)}\nsign-in: ${signInStatus(projectDir)}\n`,
    );
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
