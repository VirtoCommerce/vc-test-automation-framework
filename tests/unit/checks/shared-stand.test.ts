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
    "pnpm --dir suite test",
    "yarn test:api",
    "bun run test",
    "node --run test:vc",
    "npx playwright@1.58.0 test --config=suite",
    "node node_modules/@playwright/test/cli.js test --config=suite",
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
    "pnpm seed",
    "yarn run seed:vc",
    "node --run seed:vc",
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

  for (const command of [
    "curl -X 'DELETE' http://localhost:8090/api/x",
    "curl -sXPOST http://localhost:8090/api/x",
    "curl --request=PUT http://localhost:8090/api/x",
    "curl -T body.json http://localhost:8090/api/x",
    "wget --post-data=a=1 http://localhost:8090/api/x",
    "wget --method=PUT http://localhost:8090/api/x",
    "Invoke-RestMethod -Method:Post http://localhost:8090/api/x",
    "irm -Meth 'Delete' http://localhost:8090/api/x",
    `node -e "fetch(u, { method: 'POST' })"`,
    'python -c "requests.delete(u)"',
  ]) {
    test(`blocks a request that writes: ${command}`, () => {
      const project = projectWithSuiteDir(top, "shared");

      expect(sharedStandBlockReason(bash(command), project)).toContain("no request that writes");
    });
  }

  for (const command of [
    "curl -sS http://localhost:8090/api/platform/modules",
    "irm http://localhost:8090/health",
    'node -e "console.log(process.version)"',
    "pnpm --dir suite typecheck",
    "yarn install",
  ]) {
    test(`lets through a command that only reads: ${command}`, () => {
      const project = projectWithSuiteDir(top, "shared");

      expect(sharedStandBlockReason(bash(command), project)).toBeUndefined();
    });
  }

  test("blocks prove-fails, which runs the test", () => {
    const project = projectWithSuiteDir(top, "shared");

    expect(
      sharedStandBlockReason(bash('node .claude/checks/prove-fails.mts suite/tests/a.spec.ts "a" 12'), project),
    ).toContain("prove-fails runs the test");
  });

  test("lets through an npm script that only starts Node's test runner, read from the package it runs in", () => {
    const project = projectWithSuiteDir(top, "shared");
    const scripts = {
      "test:scripts": "node --test scripts/*.test.mjs pipelines/scripts/*.test.mjs",
      "test:strip": "node --experimental-strip-types --test scripts/a.test.ts",
      "test:chained": "node --test scripts/*.test.mjs && playwright test",
      "test:imports": "node --import ./seed.mjs --test",
      "test:imports-joined": "node --import=./seed.mjs --test",
      "test:requires-after": "node --test -r ./seed.cjs",
      "test:hooked": "node --test scripts/*.test.mjs",
      "pretest:hooked": "playwright test --project=seed",
      "test:api": "playwright test --project=api",
    };
    writeFileSync(join(top, SUITE_DIR, "package.json"), JSON.stringify({ scripts }));

    expect(sharedStandBlockReason(bash("npm --prefix suite run test:scripts"), project)).toBeUndefined();
    expect(sharedStandBlockReason(bash("npm --prefix suite run test:strip"), project)).toBeUndefined();
    for (const command of [
      "npm --prefix suite run test:chained",
      "npm --prefix suite run test:imports",
      "npm --prefix suite run test:imports-joined",
      "npm --prefix suite run test:requires-after",
      "npm --prefix suite run test:hooked",
      "npm --prefix suite run test:api",
      "npm --prefix suite run test:scripts -- --project=api",
      "npm --prefix suite run test:missing",
      "npm run test:scripts",
    ]) {
      expect(sharedStandBlockReason(bash(command), project), command).toContain(
        "only --list and the unit tests run here",
      );
    }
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

  test("reads no configuration from code that compares or assigns a variable named configuration", () => {
    writeFileSync(join(top, SUITE_DIR, ".env"), "CONFIGURATION=local\n");
    const heredoc = [
      "cat > notes.md <<'EOF'",
      'if (configuration === "eu") { configuration = "us"; }',
      "npm --prefix suite test",
      "EOF",
    ].join("\n");

    expect(sharedStandBlockReason(bash(heredoc), top)).toBeUndefined();
    expect(sharedStandBlockReason(bash("CONFIGURATION=client_shared npm --prefix suite test"), top)).toContain(
      "STAND_MODE=shared",
    );
    expect(
      sharedStandBlockReason(bash("$Env:configuration = 'client_shared'; npm --prefix suite test"), top),
    ).toContain("STAND_MODE=shared");
  });

  test("reads a configuration assigned in lower case, which a Windows process reads as CONFIGURATION", () => {
    writeFileSync(join(top, SUITE_DIR, ".env"), "CONFIGURATION=local\n");

    expect(sharedStandBlockReason(bash("configuration=client_shared npm --prefix suite test"), top)).toContain(
      "STAND_MODE=shared",
    );
  });

  test("counts the stand as shared for a configuration that does not exist", () => {
    expect(sharedStandBlockReason(bash("CONFIGURATION=missing npm --prefix suite test"), top)).toContain(
      "the stand may be shared",
    );
  });
});

test.describe("sharedStandBlockReason for a command that runs in another repository", () => {
  let top = "";
  let session = "";
  let other = "";

  test.beforeEach(() => {
    top = realpathSync(mkdtempSync(join(tmpdir(), "vc-shared-stand-")));
    session = join(top, "session-repo");
    other = join(top, "other-repo");
  });

  test.afterEach(() => {
    rmSync(top, { recursive: true, force: true });
  });

  test("reads the stand of the repository the command moves to, not of the session's", () => {
    projectWithSuiteDir(session, "shared");
    projectWithSuiteDir(other, "throwaway");

    expect(sharedStandBlockReason(bash(`cd "${other}/suite" && npm run test:api`), session)).toBeUndefined();
    expect(sharedStandBlockReason(bash(`cd '${other}'; npm --prefix suite test`), session)).toBeUndefined();
    expect(sharedStandBlockReason(bash(`npm --prefix "${other}/suite" run seed`), session)).toBeUndefined();
  });

  test("blocks a command that moves from a throwaway repository to one on a shared stand", () => {
    projectWithSuiteDir(session, "throwaway");
    projectWithSuiteDir(other, "shared");

    expect(sharedStandBlockReason(bash(`cd "${other}/suite" && npm run test:api`), session)).toContain(
      "only --list and the unit tests run here",
    );
    expect(sharedStandBlockReason(bash(`Set-Location "${other}"; npm --prefix suite run seed`), session)).toContain(
      "never seed it",
    );
  });

  test("starts from the directory the shell runs in", () => {
    projectWithSuiteDir(session, "shared");
    projectWithSuiteDir(other, "throwaway");

    const input = { tool_name: "Bash", cwd: join(other, "suite"), tool_input: { command: "npm test" } };

    expect(sharedStandBlockReason(input, session)).toBeUndefined();
  });

  test("keeps the session's stand for a directory outside every repository with facts", () => {
    projectWithSuiteDir(session, "shared");
    mkdirSync(other);

    expect(sharedStandBlockReason(bash(`cd "${other}" && npm test`), session)).toContain(
      "only --list and the unit tests run here",
    );
  });

  test("knows the facts' unit tests by their npm script from the suite's own directory", () => {
    projectWithSuiteDir(session, "shared");

    expect(sharedStandBlockReason(bash(`cd "${session}/suite" && npm run test:unit`), session)).toBeUndefined();
    expect(sharedStandBlockReason(bash("cd suite && npm run test:unit -- --project=api"), session)).toContain(
      "only --list and the unit tests run here",
    );
  });

  test("judges a command in every directory the chain has been in after a change it cannot follow", () => {
    projectWithSuiteDir(session, "shared");
    projectWithSuiteDir(other, "throwaway");

    for (const command of [
      `pushd "${other}" && popd && npm --prefix suite test`,
      `Push-Location "${other}"; Pop-Location; npm --prefix suite test`,
      `cd "${other}" && cd && npm --prefix suite test`,
    ]) {
      expect(sharedStandBlockReason(bash(command), session), command).toContain(
        "only --list and the unit tests run here",
      );
    }
    const input = { tool_name: "Bash", cwd: session, tool_input: { command: "cd suite; cd -; npm test" } };
    expect(sharedStandBlockReason(input, other)).toContain("only --list and the unit tests run here");
  });

  test("judges what follows a change of directory sent to the background with a single &", () => {
    projectWithSuiteDir(session, "shared");
    projectWithSuiteDir(other, "throwaway");

    for (const command of [
      "cd suite & npx playwright test --config=suite",
      "cd . & npm --prefix suite test",
      "Set-Location suite -PassThru & npm --prefix suite test",
      `cd "${other}" & npm --prefix suite test`,
    ]) {
      expect(sharedStandBlockReason(bash(command), session), command).toContain(
        "only --list and the unit tests run here",
      );
    }
  });

  test("judges a command in the directory a change it cannot follow names", () => {
    projectWithSuiteDir(session, "throwaway");
    projectWithSuiteDir(other, "shared");

    for (const command of [
      `pushd "${other}" >/dev/null && npm --prefix suite test`,
      `cd -P "${other}" && npm --prefix suite test`,
      `cd "${other}" 2>/dev/null && npm --prefix suite test`,
      `(cd "${other}" && npm --prefix suite test)`,
      `{ cd "${other}"; npm --prefix suite test; }`,
      `if cd "${other}"; then npm --prefix suite test; fi`,
      `yarn --cwd "${other}/suite" test`,
    ]) {
      expect(sharedStandBlockReason(bash(command), session), command).toContain(
        "only --list and the unit tests run here",
      );
    }
  });

  test("judges a run in the repository of the Playwright config or npm workspace it names", () => {
    projectWithSuiteDir(session, "throwaway");
    projectWithSuiteDir(other, "shared");

    expect(sharedStandBlockReason(bash(`npx playwright test --config="${other}/suite"`), session)).toContain(
      "only --list and the unit tests run here",
    );
    expect(sharedStandBlockReason(bash(`npm --workspace "${other}/suite" test`), session)).toContain(
      "only --list and the unit tests run here",
    );
  });

  test("knows the facts' unit tests by their npm script only in the suite's package directory", () => {
    projectWithSuiteDir(session, "shared");
    mkdirSync(join(session, "other-suite"));

    expect(sharedStandBlockReason(bash("npm --prefix other-suite run test:unit"), session)).toContain(
      "only --list and the unit tests run here",
    );
    expect(sharedStandBlockReason(bash("cd sub && npm --prefix suite run test:unit"), session)).toContain(
      "only --list and the unit tests run here",
    );
  });

  test("knows the facts' unit tests run through the suite's npm workspace", () => {
    projectWithSuiteDir(session, "shared");

    expect(sharedStandBlockReason(bash("npm -w suite run test:unit"), session)).toBeUndefined();
    expect(sharedStandBlockReason(bash("npm --workspace=suite run test:unit"), session)).toBeUndefined();
  });

  test("reads a Git Bash drive path on Windows", () => {
    test.skip(process.platform !== "win32", "drive paths of Git Bash exist on Windows only");
    projectWithSuiteDir(session, "shared");
    projectWithSuiteDir(other, "throwaway");
    const gitBash = other
      .replaceAll("\\", "/")
      .replace(/^([A-Za-z]):/, (_, drive: string) => `/${drive.toLowerCase()}`);

    expect(sharedStandBlockReason(bash(`cd "${gitBash}/suite" && npm run test:api`), session)).toBeUndefined();
  });
});
