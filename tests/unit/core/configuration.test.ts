import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

import { expect, test } from "@playwright/test";
import { array, boolean, object } from "zod";

import {
  configurationVariables,
  jsonString,
  nonBlankString,
  parseConfiguration,
  positiveInt,
  secretString,
} from "@/core";

const SCHEMA = object({
  CONFIGURATION: nonBlankString.optional(),
  STORE_ID: nonBlankString,
  API_WORKERS: positiveInt.default(4),
  ADMIN_PASSWORD: secretString,
});

const PASSWORD = "configuration-admin-password-12345";

let root = "";

test.beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "configuration-"));
});

test.afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function suiteDir(files: Readonly<Record<string, string>>): URL {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return pathToFileURL(`${root}/`);
}

test.describe("configurationVariables", () => {
  test("reads .env alone in a suite without configurations", () => {
    const dir = suiteDir({ ".env": "STORE_ID=B2B-store\n" });

    expect(configurationVariables(dir, { STORE_ID: "" })).toEqual({
      name: undefined,
      variables: { STORE_ID: "B2B-store" },
      configured: [],
    });
  });

  test("reads only the shell in a suite without .env", () => {
    const dir = suiteDir({});

    expect(configurationVariables(dir, { STORE_ID: "from-shell" }).variables).toEqual({ STORE_ID: "from-shell" });
  });

  test("asks for a configuration in a suite that has configurations", () => {
    const dir = suiteDir({ ".env": "STORE_ID=B2B-store\n", "configurations/acme.json": "{}" });

    expect(() => configurationVariables(dir, {})).toThrow(
      "Name the configuration to run with CONFIGURATION; the configurations are: acme",
    );
  });

  test("takes the configuration that the shell names, with its own secrets file", () => {
    const dir = suiteDir({
      "configurations/hnk_panama.json": '{"STORE_ID":"panama","API_WORKERS":2}',
      ".env.hnk_panama": `ADMIN_PASSWORD=${PASSWORD}\n`,
    });

    const { name, variables, configured } = configurationVariables(dir, { CONFIGURATION: "hnk_panama" });

    expect(name).toBe("hnk_panama");
    expect(variables).toEqual({
      CONFIGURATION: "hnk_panama",
      STORE_ID: "panama",
      API_WORKERS: "2",
      ADMIN_PASSWORD: PASSWORD,
    });
    expect(configured).toEqual(["STORE_ID", "API_WORKERS"]);
  });

  test("takes the configuration that .env names, as the CI workflow writes it", () => {
    const dir = suiteDir({
      "configurations/virtocommerce.json": '{"STORE_ID":"B2B-store"}',
      ".env": `CONFIGURATION=virtocommerce\nADMIN_PASSWORD=${PASSWORD}\n`,
    });

    expect(configurationVariables(dir, {}).variables).toEqual({
      CONFIGURATION: "virtocommerce",
      STORE_ID: "B2B-store",
      ADMIN_PASSWORD: PASSWORD,
    });
  });

  test("prefers the configuration's own secrets file to a .env that names it", () => {
    const dir = suiteDir({
      "configurations/acme.json": "{}",
      ".env": "CONFIGURATION=acme\nSTORE_ID=from-env\n",
      ".env.acme": "STORE_ID=from-env-acme\n",
    });

    expect(configurationVariables(dir, {}).variables["STORE_ID"]).toBe("from-env-acme");
  });

  test("reads no secrets file when .env names another configuration", () => {
    const dir = suiteDir({
      "configurations/acme.json": '{"STORE_ID":"acme"}',
      ".env": `CONFIGURATION=other\nADMIN_PASSWORD=${PASSWORD}\n`,
    });

    expect(configurationVariables(dir, { CONFIGURATION: "acme" }).variables).toEqual({
      CONFIGURATION: "acme",
      STORE_ID: "acme",
    });
  });

  test("lets the secrets file win over the configuration file and the shell win over both", () => {
    const dir = suiteDir({
      "configurations/acme.json": '{"STORE_ID":"from-json","API_WORKERS":2}',
      ".env.acme": "STORE_ID=from-secrets\n",
    });

    const { variables } = configurationVariables(dir, { CONFIGURATION: "acme", API_WORKERS: "8", STORE_ID: "" });

    expect(variables["STORE_ID"]).toBe("from-secrets");
    expect(variables["API_WORKERS"]).toBe("8");
  });

  test("names the configurations there are when the named one has no file", () => {
    const dir = suiteDir({ "configurations/acme.json": "{}", "configurations/hnk_panama.json": "{}" });

    expect(() => configurationVariables(dir, { CONFIGURATION: "nl" })).toThrow(
      'Configuration "nl" has no configurations/nl.json; the configurations are: acme, hnk_panama',
    );
  });

  test("refuses a name that is not a configuration name", () => {
    const dir = suiteDir({});

    expect(() => configurationVariables(dir, { CONFIGURATION: "hnk-panama" })).toThrow(
      'CONFIGURATION "hnk-panama" must be lower-case letters, digits and _',
    );
  });

  test("refuses a secrets file that names another configuration", () => {
    const dir = suiteDir({ "configurations/acme.json": "{}", ".env.acme": "CONFIGURATION=other\n" });

    expect(() => configurationVariables(dir, { CONFIGURATION: "acme" })).toThrow(
      '.env.acme names the configuration "other", not "acme"',
    );
  });

  test("refuses a configuration file that sets the configuration's name", () => {
    const dir = suiteDir({ "configurations/acme.json": '{"CONFIGURATION":"acme"}' });

    expect(() => configurationVariables(dir, { CONFIGURATION: "acme" })).toThrow("must not set CONFIGURATION");
  });

  test("passes objects and arrays of a configuration file on as JSON text", () => {
    const dir = suiteDir({
      "configurations/acme.json": '{"FEATURE_FLAGS":[{"name":"quotes","isActive":true}],"LIMITS":{"cart":5}}',
    });

    expect(configurationVariables(dir, { CONFIGURATION: "acme" }).variables).toMatchObject({
      FEATURE_FLAGS: '[{"name":"quotes","isActive":true}]',
      LIMITS: '{"cart":5}',
    });
  });

  test("refuses a configuration file whose value is null", () => {
    const dir = suiteDir({ "configurations/acme.json": '{"STORE_ID":null}' });

    expect(() => configurationVariables(dir, { CONFIGURATION: "acme" })).toThrow(
      "configurations/acme.json: STORE_ID must not be null",
    );
  });

  test("refuses a configuration file that is not one object", () => {
    const dir = suiteDir({ "configurations/acme.json": "[]" });

    expect(() => configurationVariables(dir, { CONFIGURATION: "acme" })).toThrow(
      "configurations/acme.json must hold one object of variables",
    );
  });

  test("refuses a configuration file that is not valid JSON", () => {
    const dir = suiteDir({ "configurations/acme.json": "{" });

    expect(() => configurationVariables(dir, { CONFIGURATION: "acme" })).toThrow(
      "configurations/acme.json is not valid JSON",
    );
  });
});

test.describe("parseConfiguration", () => {
  test("returns the parsed variables of the configuration", () => {
    const dir = suiteDir({
      "configurations/acme.json": '{"STORE_ID":"acme","API_WORKERS":2}',
      ".env.acme": `ADMIN_PASSWORD=${PASSWORD}\n`,
    });

    const env = parseConfiguration(SCHEMA, dir, { CONFIGURATION: "acme" });

    expect(env.CONFIGURATION).toBe("acme");
    expect(env.STORE_ID).toBe("acme");
    expect(env.API_WORKERS).toBe(2);
    expect(env.ADMIN_PASSWORD.reveal()).toBe(PASSWORD);
  });

  test("returns the parsed variables of .env in a suite without configurations", () => {
    const dir = suiteDir({ ".env": `STORE_ID=B2B-store\nADMIN_PASSWORD=${PASSWORD}\n` });

    const env = parseConfiguration(SCHEMA, dir, {});

    expect(env.CONFIGURATION).toBeUndefined();
    expect(env.STORE_ID).toBe("B2B-store");
  });

  test("parses the feature flags of a configuration file", () => {
    const dir = suiteDir({
      "configurations/acme.json": '{"STORE_ID":"acme","FEATURE_FLAGS":[{"name":"quotes","isActive":false}]}',
      ".env.acme": `ADMIN_PASSWORD=${PASSWORD}
`,
    });
    const schema = SCHEMA.extend({
      FEATURE_FLAGS: jsonString(array(object({ name: nonBlankString, isActive: boolean() }))),
    });

    expect(parseConfiguration(schema, dir, { CONFIGURATION: "acme" }).FEATURE_FLAGS).toEqual([
      { name: "quotes", isActive: false },
    ]);
  });

  test("refuses a secret in the configuration file without printing it", () => {
    const dir = suiteDir({ "configurations/acme.json": `{"STORE_ID":"acme","ADMIN_PASSWORD":"${PASSWORD}"}` });

    const action = () => parseConfiguration(SCHEMA, dir, { CONFIGURATION: "acme" });

    expect(action).toThrow("configurations/acme.json sets the secrets ADMIN_PASSWORD; they belong in .env.acme");
    expect(action).not.toThrow(PASSWORD);
  });

  test("refuses a variable that the schema does not declare", () => {
    const dir = suiteDir({ "configurations/acme.json": '{"STORE_ID":"acme","STORE_DI":"typo"}' });

    expect(() => parseConfiguration(SCHEMA, dir, { CONFIGURATION: "acme" })).toThrow(
      "configurations/acme.json sets STORE_DI, which the schema does not declare",
    );
  });
});
