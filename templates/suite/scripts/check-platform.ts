import { existsSync, readdirSync, readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs, parseEnv } from "node:util";

const SWAGGER_PATH = "/docs/PlatformUI/swagger.json";
const NOT_FOUND = "404";
const REQUEST_TIMEOUT_MS = 10_000;
const SUITE_DIR = new URL("../", import.meta.url);
const ENV_FILE = ".env";
const SELECTOR = "CONFIGURATION";

type Variables = Record<string, string | undefined>;

const CONFIGURATIONS_DIR = "configurations";
const CONFIGURATION_NAME = /^[a-z][a-z0-9_]*$/;

function stop(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

function readEnvFile(name: string): Variables {
  const file = new URL(name, SUITE_DIR);
  return existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {};
}

function setIn(variables: Variables): Variables {
  return Object.fromEntries(Object.entries(variables).filter(([, value]) => value !== undefined && value !== ""));
}

function knownNames(): string[] {
  const dir = new URL(`${CONFIGURATIONS_DIR}/`, SUITE_DIR);
  return existsSync(dir)
    ? readdirSync(dir)
        .filter((file) => file.endsWith(".json"))
        .map((file) => file.slice(0, -".json".length))
        .sort()
    : [];
}

function configurationValue(file: string, key: string, value: unknown): string {
  if (key === SELECTOR) {
    stop(`${file} must not set ${SELECTOR}: the file's name is the configuration's name.`);
  }
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (typeof value === "object" && value !== null) {
    return JSON.stringify(value);
  }
  return stop(`${file}: ${key} must not be null.`);
}

function readConfigurationFile(name: string): Variables {
  const file = `${CONFIGURATIONS_DIR}/${name}.json`;
  const url = new URL(file, SUITE_DIR);
  if (!existsSync(url)) {
    stop(
      `${SELECTOR} is "${name}", but ${file} does not exist; the configurations are: ${knownNames().join(", ") || "none"}.`,
    );
  }
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(url, "utf8"));
  } catch {
    stop(`${file} is not valid JSON.`);
  }
  if (typeof json !== "object" || json === null || Array.isArray(json)) {
    stop(`${file} must hold one object of variables.`);
  }
  return Object.fromEntries(Object.entries(json).map(([key, value]) => [key, configurationValue(file, key, value)]));
}

function secretsOf(name: string, dotEnv: Variables): Variables {
  const ownFile = `${ENV_FILE}.${name}`;
  if (!existsSync(new URL(ownFile, SUITE_DIR))) {
    return setIn(dotEnv)[SELECTOR] === name ? setIn(dotEnv) : {};
  }
  const secrets = setIn(readEnvFile(ownFile));
  const named = secrets[SELECTOR];
  if (named !== undefined && named !== name) {
    stop(`${ownFile} names the configuration "${named}", not "${name}".`);
  }
  return secrets;
}

const dotEnv = readEnvFile(ENV_FILE);
const configuration = process.env[SELECTOR] || setIn(dotEnv)[SELECTOR] || undefined;
if (configuration === undefined && knownNames().length > 0) {
  stop(`Name the configuration to run with ${SELECTOR}; the configurations are: ${knownNames().join(", ")}.`);
}
if (configuration !== undefined && !CONFIGURATION_NAME.test(configuration)) {
  stop(`${SELECTOR} "${configuration}" must be lower-case letters, digits and _, starting with a letter.`);
}
const source = configuration === undefined ? ENV_FILE : `${CONFIGURATIONS_DIR}/${configuration}.json`;
const variables =
  configuration === undefined
    ? dotEnv
    : { ...readConfigurationFile(configuration), ...secretsOf(configuration, dotEnv) };

for (const [name, value] of Object.entries(variables)) {
  if (value !== undefined && !process.env[name]) {
    process.env[name] = value;
  }
}

if (process.env["VERIFY_SSL"] === "false") {
  process.env["NODE_TLS_REJECT_UNAUTHORIZED"] = "0";
}

const { values } = parseArgs({
  options: { attempts: { type: "string", default: "4" }, "delay-ms": { type: "string", default: "5000" } },
});

function nonNegativeInteger(value: string, name: string): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) {
    process.stderr.write(`--${name} must be a non-negative integer, got "${value}".\n`);
    process.exit(1);
  }
  return parsed;
}

function describeFailure(error: unknown): string {
  if (error instanceof Error) {
    const cause = error.cause;
    if (cause instanceof Error && "code" in cause && typeof cause.code === "string") {
      return cause.code;
    }
    return error.name === "TimeoutError" ? "timeout" : error.message;
  }
  return String(error);
}

async function probe(url: URL): Promise<string | undefined> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    return response.ok ? undefined : String(response.status);
  } catch (error) {
    return describeFailure(error);
  }
}

const attempts = Math.max(1, nonNegativeInteger(values.attempts, "attempts"));
const delayMs = nonNegativeInteger(values["delay-ms"], "delay-ms");
const base = process.env["BACKEND_BASE_URL"];

if (!base) {
  process.stderr.write(`BACKEND_BASE_URL is not set. Set it in ${source}, then run npm run codegen again.\n`);
  process.exit(1);
}

const parsed = URL.parse(base);

if (!parsed || (parsed.protocol !== "http:" && parsed.protocol !== "https:")) {
  process.stderr.write(
    `BACKEND_BASE_URL "${base.replace(/^([A-Za-z][A-Za-z0-9+.-]*:\/\/)[^/?#\s]*@/, "$1***@")}" is not a valid http or https URL. Fix it in ${source}, then run npm run codegen again.
`,
  );
  process.exit(1);
}

const origin = parsed.origin;
const url = new URL(SWAGGER_PATH, origin);
let failure: string | undefined;

for (let attempt = 1; attempt <= attempts; attempt++) {
  failure = await probe(url);
  if (failure === undefined) {
    process.exit(0);
  }
  if (failure === NOT_FOUND) {
    process.stderr.write(
      `The platform at ${origin} serves no ${SWAGGER_PATH} (404): its schemas are switched off, as on a platform with the Production defaults. Set VirtoCommerce:Swagger:Enable=true and VirtoCommerce:GraphQLPlayground:Enable=true in the platform's settings, restart it, then run npm run codegen again.\n`,
    );
    process.exit(1);
  }
  if (attempt < attempts) {
    await sleep(delayMs);
  }
}

process.stderr.write(
  `The platform at ${origin} did not answer GET ${SWAGGER_PATH} (${failure}) after ${attempts} ${attempts === 1 ? "attempt" : "attempts"}. A platform that is still starting needs a minute: wait, then run npm run codegen again.\n`,
);
process.exit(1);
