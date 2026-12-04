import type { output, ZodObject } from "zod";

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { parseEnv as parseEnvText } from "node:util";

import { parseEnv } from "./parse-env.ts";
import { Secret } from "./secret.ts";
import { configurationName } from "./string-schemas.ts";

const ENV_FILE = ".env";
const CONFIGURATIONS_DIR = "configurations";
const JSON_EXTENSION = ".json";
const SELECTOR = "CONFIGURATION";

type Variables = Readonly<Record<string, string | undefined>>;

/** The variables of a run before validation, and where they come from. */
export interface ConfigurationVariables {
  /** The name of the configuration, or `undefined` in a suite that keeps everything in `.env`. */
  readonly name: string | undefined;
  /** The variables of the run: the configuration file's, under the secrets file's, under the shell's. */
  readonly variables: Variables;
  /** The names of the variables that the configuration file sets. */
  readonly configured: readonly string[];
}

function readEnvFile(file: URL): Variables {
  return existsSync(file) ? parseEnvText(readFileSync(file, "utf8")) : {};
}

function setIn(variables: Variables): Variables {
  return Object.fromEntries(Object.entries(variables).filter(([, value]) => value !== undefined && value !== ""));
}

function knownNames(dir: URL): string[] {
  const configurations = new URL(`${CONFIGURATIONS_DIR}/`, dir);
  if (!existsSync(configurations)) {
    return [];
  }
  return readdirSync(configurations)
    .filter((file: string) => file.endsWith(JSON_EXTENSION))
    .map((file: string) => file.slice(0, -JSON_EXTENSION.length))
    .sort();
}

function configurationValue(file: string, key: string, value: unknown): string {
  if (key === SELECTOR) {
    throw new Error(`${file} must not set ${SELECTOR}: the file's name is the configuration's name`);
  }
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (typeof value === "object" && value !== null) {
    return JSON.stringify(value);
  }
  throw new Error(`${file}: ${key} must not be null`);
}

function readConfigurationFile(dir: URL, name: string): Variables {
  const file = `${CONFIGURATIONS_DIR}/${name}${JSON_EXTENSION}`;
  const url = new URL(file, dir);
  if (!existsSync(url)) {
    const known = knownNames(dir);
    throw new Error(
      `Configuration "${name}" has no ${file}; the configurations are: ${known.length > 0 ? known.join(", ") : "none"}`,
    );
  }
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(url, "utf8"));
  } catch (error) {
    throw new Error(`${file} is not valid JSON`, { cause: error });
  }
  if (typeof json !== "object" || json === null || Array.isArray(json)) {
    throw new Error(`${file} must hold one object of variables`);
  }
  return Object.fromEntries(Object.entries(json).map(([key, value]) => [key, configurationValue(file, key, value)]));
}

function secretsOf(dir: URL, name: string, dotEnv: Variables): Variables {
  const file = `${ENV_FILE}.${name}`;
  const url = new URL(file, dir);
  if (!existsSync(url)) {
    return setIn(dotEnv)[SELECTOR] === name ? setIn(dotEnv) : {};
  }
  const secrets = setIn(readEnvFile(url));
  const named = secrets[SELECTOR];
  if (named !== undefined && named !== name) {
    throw new Error(`${file} names the configuration "${named}", not "${name}"`);
  }
  return secrets;
}

/**
 * Reads the variables of a run from a suite directory, without validating them.
 *
 * @remarks
 * A suite either keeps everything in `.env`, or has configurations: `configurations/<name>.json` with the variables
 * that are not secrets and `.env.<name>` with the secrets.
 * - The configuration is the shell's `CONFIGURATION`, else the one that `<dir>/.env` names; in CI the workflow writes
 *   the configuration's secret to `.env`.
 * - Without a configuration, the run reads `<dir>/.env` alone. A suite that has configurations must name one.
 * - With a configuration `<name>`, `<dir>/configurations/<name>.json` must exist and hold one object of variables.
 *   Strings, numbers and booleans become strings; objects and arrays become their JSON text, which a schema such as
 *   `jsonString` parses. The secrets file is `<dir>/.env.<name>` when it exists, else `<dir>/.env` when that
 *   names `<name>`, else none.
 * - A variable of the secrets file wins over the configuration file's, and one set in the shell wins over both.
 *
 * @param dir - The suite directory, ending with `/`, such as `new URL(".", import.meta.url)`.
 * @param shell - The variables of the shell. The default is `process.env`.
 * @returns The name of the configuration, the variables and the names that the configuration file sets.
 * @throws {Error} The suite has configurations and the run names none; the name is not a configuration name; the
 * configuration file is missing or invalid; or the secrets file names another configuration. No message contains a
 * value.
 */
export function configurationVariables(dir: URL, shell: Variables = process.env): ConfigurationVariables {
  const dotEnv = readEnvFile(new URL(ENV_FILE, dir));
  const name = setIn(shell)[SELECTOR] ?? setIn(dotEnv)[SELECTOR];
  if (name === undefined) {
    const known = knownNames(dir);
    if (known.length > 0) {
      throw new Error(`Name the configuration to run with ${SELECTOR}; the configurations are: ${known.join(", ")}`);
    }
    return { name: undefined, variables: { ...dotEnv, ...setIn(shell) }, configured: [] };
  }
  if (!configurationName.safeParse(name).success) {
    throw new Error(`${SELECTOR} "${name}" must be lower-case letters, digits and _, starting with a letter`);
  }
  const configured = readConfigurationFile(dir, name);
  return {
    name,
    variables: { ...configured, ...secretsOf(dir, name, dotEnv), ...setIn(shell), [SELECTOR]: name },
    configured: Object.keys(configured),
  };
}

/**
 * Reads the variables of a run with {@link configurationVariables} and parses them with a schema, as {@link parseEnv}
 * does.
 *
 * @example
 * export const env = parseConfiguration(suiteEnvSchema, new URL(".", import.meta.url));
 *
 * @param schema - The schema of the variables, such as the suite's extension of `envSchema`.
 * @param dir - The suite directory, ending with `/`.
 * @param shell - The variables of the shell. The default is `process.env`.
 * @returns The parsed variables; `CONFIGURATION` holds the name of the configuration, if any.
 * @throws {Error} As {@link configurationVariables} does; the configuration file sets a variable that the schema does
 * not declare, or a secret, which belongs in the secrets file; or a variable is invalid. No message contains a value.
 */
export function parseConfiguration<S extends ZodObject>(
  schema: S,
  dir: URL,
  shell: Variables = process.env,
): output<S> {
  const { name, variables, configured } = configurationVariables(dir, shell);
  const file = `${CONFIGURATIONS_DIR}/${name}${JSON_EXTENSION}`;
  const undeclared = configured.filter((key: string) => !Object.hasOwn(schema.shape, key));
  if (undeclared.length > 0) {
    throw new Error(`${file} sets ${undeclared.join(", ")}, which the schema does not declare`);
  }
  const env = parseEnv(schema, variables);
  const parsed: Readonly<Record<string, unknown>> = env;
  const secrets = configured.filter((key: string) => parsed[key] instanceof Secret);
  if (secrets.length > 0) {
    throw new Error(`${file} sets the secrets ${secrets.join(", ")}; they belong in ${ENV_FILE}.${name}`);
  }
  return env;
}
