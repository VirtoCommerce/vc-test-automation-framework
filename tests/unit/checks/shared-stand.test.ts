import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, test } from "@playwright/test";

import { sharedStandBlockReason } from "../../../.claude/checks/readonly-shell.mts";

const TEMPLATE_FACTS = fileURLToPath(new URL("../../../templates/suite/.qa/project.json", import.meta.url));
const SUITE_DIR = "suite";

/**
 * A repository whose kit sits at the root and whose suite is `suite/`, as `vc-qa-agents init suite` leaves it: the
 * facts' commands go through `npm --prefix suite`, and the suite's `.env` sets the stand mode.
 */
function projectWithSuiteDir(top: string, standMode: string): string {
  const facts = JSON.parse(readFileSync(TEMPLATE_FACTS, "utf8"));
  facts.suiteDir = SUITE_DIR;
  facts.layout.specs = facts.layout.specs.map((pattern: string) => `${SUITE_DIR}/${pattern}`);
  facts.layout.layers = Object.fromEntries(
    Object.entries(facts.layout.layers as Record<string, string>).map(([key, dir]) => [key, `${SUITE_DIR}/${dir}`]),
  );
  facts.healerPaths = facts.healerPaths.map((dir: string) => `${SUITE_DIR}/${dir}`);
  facts.commands = {
    typecheck: `npm --prefix ${SUITE_DIR} run typecheck`,
    lint: `npm --prefix ${SUITE_DIR} run check`,
    seed: `npm --prefix ${SUITE_DIR} run seed`,
    test: {
      unit: `npm --prefix ${SUITE_DIR} run test:unit`,
      all: `npm exec --prefix ${SUITE_DIR} --no -- playwright test --config=${SUITE_DIR}`,
    },
  };
  mkdirSync(join(top, ".qa"), { recursive: true });
  mkdirSync(join(top, SUITE_DIR), { recursive: true });
  writeFileSync(join(top, ".qa", "project.json"), `${JSON.stringify(facts, null, 2)}\n`);
  writeFileSync(join(top, SUITE_DIR, ".env"), `STAND_MODE=${standMode}\n`);
  return top;
}

function bash(command: string): unknown {
  return { tool_name: "Bash", tool_input: { command } };
}

test.describe("sharedStandBlockReason with the suite in a subdirectory", () => {
  let top = "";

  test.beforeEach(() => {
    top = realpathSync(mkdtempSync(join(tmpdir(), "vc-shared-stand-")));
  });

  test.afterEach(() => {
    rmSync(top, { recursive: true, force: true });
  });

  for (const command of [
    "npm --prefix suite test",
    "npm --prefix=suite test",
    "npm --prefix suite t",
    "npm -C suite run test:api",
    "npm --workspace suite run test",
    "npm --silent run test",
    "npm exec --prefix suite --no -- playwright test --config=suite --project=api",
    'npm --prefix "C:/Users/qa/My Projects/repo/suite" test',
    "npm --prefix='C:/Users/qa/My Projects/repo/suite' test",
    "npm --prefix suite --loglevel warn test",
    "npm --cache /tmp/npm-cache --prefix suite test",
    "npm --prefix suite tst",
    "NPM --prefix suite test",
    "npm --prefix suite test -- --project=unit --project=api",
    "npx playwright test --config=suite --project=unit --project=api",
  ]) {
    test(`blocks a test run: ${command}`, () => {
      const project = projectWithSuiteDir(top, "shared");

      expect(sharedStandBlockReason(bash(command), project)).toContain("only --list and the unit tests run here");
    });
  }

  for (const command of [
    "npm --prefix suite run seed",
    "npm -C suite run seed:dot",
    "npm --prefix=suite run seed",
    'npm --prefix "C:/Users/qa/My Projects/repo/suite" run seed',
    "npm --userconfig .npmrc --prefix suite run seed",
    "npm --prefix suite run-script seed",
    "npm --prefix suite rum seed",
  ]) {
    test(`blocks a seed: ${command}`, () => {
      const project = projectWithSuiteDir(top, "shared");

      expect(sharedStandBlockReason(bash(command), project)).toContain("never seed it");
    });
  }

  for (const command of [
    "npm --prefix suite run test:unit",
    "npm --prefix suite run typecheck",
    "npm --prefix test run typecheck",
    "npm --prefix suite install",
    "npm exec --prefix suite --no -- playwright test --config=suite --list",
    'npm --prefix "C:/Users/qa/My Projects/repo/suite" run typecheck',
    "npm --silent --prefix suite run typecheck",
    "npx playwright test --config=suite --project=unit",
  ]) {
    test(`lets through: ${command}`, () => {
      const project = projectWithSuiteDir(top, "shared");

      expect(sharedStandBlockReason(bash(command), project)).toBeUndefined();
    });
  }

  test("blocks a test run chained after the unit tests", () => {
    const project = projectWithSuiteDir(top, "shared");

    expect(
      sharedStandBlockReason(bash("npm --prefix suite run test:unit && npm --prefix suite test"), project),
    ).toContain("only --list and the unit tests run here");
  });

  test("blocks nothing on a throwaway stack", () => {
    const project = projectWithSuiteDir(top, "throwaway");

    expect(sharedStandBlockReason(bash("npm --prefix suite run seed"), project)).toBeUndefined();
  });

  for (const command of [
    "npx playwright test --config=suite --grep-invert --list",
    "npx playwright test --config=suite -g --list",
    'npx playwright test --config=suite --project "--list"',
  ]) {
    test(`blocks a run whose --list is an option's value: ${command}`, () => {
      const project = projectWithSuiteDir(top, "shared");

      expect(sharedStandBlockReason(bash(command), project)).toContain("only --list and the unit tests run here");
    });
  }

  test("lets through --list after a flag that takes no value", () => {
    const project = projectWithSuiteDir(top, "shared");

    expect(
      sharedStandBlockReason(bash("npx playwright test --config=suite --no-deps --list"), project),
    ).toBeUndefined();
  });

  test("blocks prove-fails, which runs the test", () => {
    const project = projectWithSuiteDir(top, "shared");

    expect(
      sharedStandBlockReason(bash('node .claude/checks/prove-fails.mts suite/tests/a.spec.ts "a" 12'), project),
    ).toContain("prove-fails runs the test");
  });
});

test.describe("sharedStandBlockReason with configurations", () => {
  let top = "";

  test.beforeEach(() => {
    top = projectWithSuiteDir(realpathSync(mkdtempSync(join(tmpdir(), "vc-shared-stand-"))), "throwaway");
    rmSync(join(top, SUITE_DIR, ".env"));
    mkdirSync(join(top, SUITE_DIR, "configurations"));
    writeFileSync(join(top, SUITE_DIR, "configurations", "local.json"), '{"STAND_MODE":"throwaway"}');
    writeFileSync(join(top, SUITE_DIR, "configurations", "client_shared.json"), '{"STAND_MODE":"shared"}');
  });

  test.afterEach(() => {
    rmSync(top, { recursive: true, force: true });
  });

  test("counts the stand as shared when no configuration is named", () => {
    const reason = sharedStandBlockReason(bash("npm --prefix suite test"), top);

    expect(reason).toContain("the stand may be shared");
    expect(reason).toContain("only --list and the unit tests run here");
  });

  test("reads the stand mode of the configuration that the command names", () => {
    expect(sharedStandBlockReason(bash("CONFIGURATION=local npm --prefix suite test"), top)).toBeUndefined();
    expect(sharedStandBlockReason(bash("CONFIGURATION=client_shared npm --prefix suite test"), top)).toContain(
      "STAND_MODE=shared",
    );
    expect(sharedStandBlockReason(bash("$env:CONFIGURATION='client_shared'; npm --prefix suite test"), top)).toContain(
      "STAND_MODE=shared",
    );
  });

  test("counts the stand as shared for a configuration that does not exist", () => {
    expect(sharedStandBlockReason(bash("CONFIGURATION=missing npm --prefix suite test"), top)).toContain(
      "the stand may be shared",
    );
  });
});
