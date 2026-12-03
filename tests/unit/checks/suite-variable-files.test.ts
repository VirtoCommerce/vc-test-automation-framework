import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { expect, test } from "@playwright/test";

import { tolerantRunVariables } from "../../../.claude/checks/browser-secrets.mts";
import { suiteVariableFiles } from "../../../.claude/checks/project-facts.mts";

const SUITE_DIR = "suite";

let root = "";

test.beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "suite-variables-"));
});

test.afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function project(files: Readonly<Record<string, string>>): string {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, SUITE_DIR, path)), { recursive: true });
    writeFileSync(join(root, SUITE_DIR, path), text);
  }
  return root;
}

test.describe("suiteVariableFiles", () => {
  test("is .env alone in a suite without configurations", () => {
    expect(suiteVariableFiles(project({ ".env": "" }), SUITE_DIR, {})).toEqual({
      configurationPath: undefined,
      secretsPath: "suite/.env",
    });
  });

  test("is .env of a suite at the root", () => {
    expect(suiteVariableFiles(project({}), ".", {}).secretsPath).toBe(".env");
  });

  test("is the configuration file and its own secrets file when the shell names it", () => {
    const dir = project({ "configurations/acme.json": "{}", ".env.acme": "" });

    expect(suiteVariableFiles(dir, SUITE_DIR, { CONFIGURATION: "acme" })).toEqual({
      configurationPath: "suite/configurations/acme.json",
      secretsPath: "suite/.env.acme",
    });
  });

  test("takes .env as the secrets file when it names the configuration and that has no own file", () => {
    const dir = project({ "configurations/acme.json": "{}", ".env": "CONFIGURATION=acme\n" });

    expect(suiteVariableFiles(dir, SUITE_DIR, {})).toEqual({
      configurationPath: "suite/configurations/acme.json",
      secretsPath: "suite/.env",
    });
  });

  test("has no secrets file when the named configuration has none", () => {
    const dir = project({ "configurations/acme.json": "{}", ".env": "CONFIGURATION=other\n" });

    expect(suiteVariableFiles(dir, SUITE_DIR, { CONFIGURATION: "acme" }).secretsPath).toBeUndefined();
  });

  test("asks for a configuration in a suite that has configurations", () => {
    const dir = project({ "configurations/acme.json": "{}" });

    expect(() => suiteVariableFiles(dir, SUITE_DIR, {})).toThrow("name one with CONFIGURATION");
  });

  test("refuses a name that is not a configuration name", () => {
    expect(() => suiteVariableFiles(project({}), SUITE_DIR, { CONFIGURATION: "hnk-panama" })).toThrow(
      'CONFIGURATION "hnk-panama" must be lower-case letters, digits and _',
    );
  });

  test("refuses a secrets file that names another configuration", () => {
    const dir = project({ "configurations/acme.json": "{}", ".env.acme": "CONFIGURATION=other\n" });

    expect(() => suiteVariableFiles(dir, SUITE_DIR, { CONFIGURATION: "acme" })).toThrow(
      'suite/.env.acme names the configuration "other", not "acme"',
    );
  });
});

test.describe("tolerantRunVariables", () => {
  test("puts the secrets file over the configuration file and the shell over both", () => {
    const dir = project({
      "configurations/acme.json": '{"BACKEND_BASE_URL":"https://json.test","VERIFY_SSL":false,"STAND_MODE":"shared"}',
      ".env.acme": "BACKEND_BASE_URL=https://secrets.test\nCUSTOMER_PASSWORD=from-secrets\n",
    });

    const vars = runVariablesOf(dir, { CONFIGURATION: "acme", STAND_MODE: "throwaway" });

    expect(vars["BACKEND_BASE_URL"]).toBe("https://secrets.test");
    expect(vars["VERIFY_SSL"]).toBe("false");
    expect(vars["STAND_MODE"]).toBe("throwaway");
    expect(vars["CUSTOMER_PASSWORD"]).toBe("from-secrets");
  });

  test("warns about a configuration file with a null value, as the suite refuses it, without its values", () => {
    const dir = project({ "configurations/acme.json": '{"BACKEND_BASE_URL":"https://json.test","STAND_MODE":null}' });
    mkdirSync(join(dir, ".qa"), { recursive: true });
    writeFileSync(join(dir, ".qa", "project.json"), JSON.stringify({ suiteDir: SUITE_DIR }));

    const { vars, warnings } = tolerantRunVariables(dir, { CONFIGURATION: "acme" });

    expect(vars["STAND_MODE"]).toBeUndefined();
    expect(warnings.join("\n")).toContain("STAND_MODE must not be null");
    expect(warnings.join("\n")).not.toContain("json.test");
  });

  test("reads a list of the configuration file as its JSON text, as the suite does", () => {
    const dir = project({ "configurations/acme.json": '{"FEATURE_FLAGS":[{"name":"quotes","isActive":true}]}' });

    expect(runVariablesOf(dir, { CONFIGURATION: "acme" })["FEATURE_FLAGS"]).toBe('[{"name":"quotes","isActive":true}]');
  });
});

function runVariablesOf(dir: string, shell: Readonly<Record<string, string>>): Record<string, string | undefined> {
  mkdirSync(join(dir, ".qa"), { recursive: true });
  writeFileSync(join(dir, ".qa", "project.json"), JSON.stringify({ suiteDir: SUITE_DIR }));
  const { vars, warnings } = tolerantRunVariables(dir, shell);
  expect(warnings).toEqual([]);
  return vars;
}
