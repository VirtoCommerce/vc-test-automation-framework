# @virtocommerce/test-automation-framework

## 1.0.0

### Major Changes

- [#227](https://github.com/VirtoCommerce/vc-test-automation-framework/pull/227) [`9aa9a98`](https://github.com/VirtoCommerce/vc-test-automation-framework/commit/9aa9a987c7ee07bd70e1a0d0f741a725ba93e9aa) Thanks [@Andrew-Orlov](https://github.com/Andrew-Orlov)! - The first stable release. The public API is what the entry points export (`core`, `http`, `auth`, `graphql`,
  `modules`, `dataset`, `fixtures` and the `biome` presets), the `vc-qa-agents` command and the files it installs; from
  this version on, a change that makes a test suite change comes only in a major version, with a migration note.

  Migration: a suite on a `0.x` or pre-release version updates to this one with
  `npm install --save-dev --save-exact @virtocommerce/test-automation-framework@latest` and the notes below; a suite
  created with `npx vc-qa-agents init` then runs `npx vc-qa-agents` to update the QA agents.

### Minor Changes

- [#227](https://github.com/VirtoCommerce/vc-test-automation-framework/pull/227) [`d3ac877`](https://github.com/VirtoCommerce/vc-test-automation-framework/commit/d3ac8779d49ab71d0c1ded96033e06e8870a1781) Thanks [@Andrew-Orlov](https://github.com/Andrew-Orlov)! - Add the parts of a test suite's Playwright config to the `core` area: `defaultRunOptions`, `defaultUse`,
  `defaultReporters`, `apiProject`, `e2eProject` and `DESTRUCTIVE_TAG`. The default report is Allure, and
  `allure-playwright` is an optional peer dependency. Add `isCi` to the `core` area.

- [#227](https://github.com/VirtoCommerce/vc-test-automation-framework/pull/227) [`a26534e`](https://github.com/VirtoCommerce/vc-test-automation-framework/commit/a26534e0e2a2750690713c1ddcf049ef1b7d7f7e) Thanks [@Andrew-Orlov](https://github.com/Andrew-Orlov)! - Configurations: `parseConfiguration` reads a suite's variables from `.env`, or, for a suite with several
  configurations, from a committed `configurations/<name>.json` and the secrets file `.env.<name>`, chosen by
  `CONFIGURATION` in the shell or in `.env`; the secrets file wins over the configuration file and the shell over both.
  A configuration file's objects and arrays, such as feature flags, reach the schema as JSON text, which the new
  `jsonString(schema)` parses and checks. A configuration file that sets a secret or a variable the schema does not
  declare is refused.
  `configurationVariables` reads the same variables without validation, `configurationName` is the name rule, and
  `envSchema` declares `CONFIGURATION` and `STAND_MODE`. The suite template reads its variables with
  `parseConfiguration` and shows the configuration in the report, `init` ignores `.env.*` except `.env.example`, and
  the agents' checks and `npx vc-qa-agents doctor` read the configuration file and secrets file of the run;
  `doctor` names those files in its fixes and writes neither.

- [#227](https://github.com/VirtoCommerce/vc-test-automation-framework/pull/227) [`d3ac877`](https://github.com/VirtoCommerce/vc-test-automation-framework/commit/d3ac8779d49ab71d0c1ded96033e06e8870a1781) Thanks [@Andrew-Orlov](https://github.com/Andrew-Orlov)! - Add the `fixtures` area: `defaultFixtures` returns the Playwright fixtures of a test suite, for `test.extend`, with
  clients of the platform and its frontends, users signed in once for each worker, a check that skips tests whose
  `modules` are not installed, and browser sessions. Add `BrowserSessions` to the `auth` area, which starts a browser
  signed in to an application with a sign-in strategy: `oauthLocalStorage` for the Virto Commerce frontend,
  `cookieSignIn` for an application with a cookie session, `platformAdminSignIn` for the admin UI of the platform, or a
  strategy of the test suite's own, passed to `defaultFixtures` as `frontendSignIn`. `TokenClient` takes `tokenPath` and
  `revokePath` options, for an application that serves the token endpoints elsewhere.

- [#227](https://github.com/VirtoCommerce/vc-test-automation-framework/pull/227) [`5ce341f`](https://github.com/VirtoCommerce/vc-test-automation-framework/commit/5ce341f5e952cfe0dcf3ece9b04b90546f434158) Thanks [@Andrew-Orlov](https://github.com/Andrew-Orlov)! - Frontend version requirements: the `frontendFeatures` option of `defaultFixtures`, a record of `FrontendRequirement`s
  as `modules` is, skips a test, naming each feature, where the frontend is outside a feature's range of versions or
  serves no version. The version is `FRONTEND_VERSION`, else the frontend's `<meta name="version">` tag, read once for
  each worker by `frontendVersionOf` and only for a test that names requirements. `readFrontendVersion`,
  `unmetFrontendReason` and the shared `unmetVersionReason` are in `modules`, and `envSchema` declares
  `FRONTEND_BASE_URL` and `FRONTEND_VERSION` as optional.

- [#233](https://github.com/VirtoCommerce/vc-test-automation-framework/pull/233) [`0bc453a`](https://github.com/VirtoCommerce/vc-test-automation-framework/commit/0bc453a5cc0d48abfbc2cefbafbfa00462f3f8ff) Thanks [@Lenajava1](https://github.com/Lenajava1)! - `npx vc-qa-agents init` is a one-command onboarding: it asks only for the URLs, store and administrator of your stand,
  and optionally for customer accounts already on it (or takes them from flags with `--yes`; the tracker, documentation,
  test-id attribute and a cookie sign-in of the frontend are flags), writes `.env` and `.qa/project.json`, in which
  `tracker` and the customer roles are now optional, installs the dependencies at exact versions with the package's `glob`
  and `minimatch` overrides, generates the types, runs a first test that only reads, and ends with a readiness table.
  `npx vc-qa-agents doctor` prints the table again. The Playwright MCP server starts through the launcher
  `.claude/checks/browser-mcp.mts`, which writes the browser secrets from `.env` at each start; an existing suite switches
  its `.mcp.json` as the Browser section of the QA agents guide describes. `VERIFY_SSL=false` holds for the whole run:
  `scripts/check-platform.ts`, codegen, the first test and the browser server (`--ignore-https-errors`) accept a
  certificate they cannot verify.

- [#227](https://github.com/VirtoCommerce/vc-test-automation-framework/pull/227) [`d3ac877`](https://github.com/VirtoCommerce/vc-test-automation-framework/commit/d3ac8779d49ab71d0c1ded96033e06e8870a1781) Thanks [@Andrew-Orlov](https://github.com/Andrew-Orlov)! - The environment variables of a solution, `envSchema` and `Env`, are in the `core` area, next to `parseEnv`. The
  modules installed on the platform, `InstalledModules`, `ModuleRequirement` and `compareModuleVersions`, are in the new
  `modules` area. The package has no `platform` or `config` entry point.

- [#227](https://github.com/VirtoCommerce/vc-test-automation-framework/pull/227) [`f6e6a18`](https://github.com/VirtoCommerce/vc-test-automation-framework/commit/f6e6a181c2691c68480ada1686db7b5358d55a50) Thanks [@Andrew-Orlov](https://github.com/Andrew-Orlov)! - The package is published to the public npm registry, npmjs.org, instead of GitHub Packages, with an npm provenance
  attestation. Installing it no longer needs a token.

  Migration: remove the `@virtocommerce:registry` and `//npm.pkg.github.com/:_authToken` lines from your `.npmrc`, and
  the `GITHUB_PACKAGES_TOKEN` variable from your CI, then run `npm install` to point `package-lock.json` at npmjs.org.

- [#227](https://github.com/VirtoCommerce/vc-test-automation-framework/pull/227) [`d3ac877`](https://github.com/VirtoCommerce/vc-test-automation-framework/commit/d3ac8779d49ab71d0c1ded96033e06e8870a1781) Thanks [@Andrew-Orlov](https://github.com/Andrew-Orlov)! - Add `HttpResponse.optionalJson()`, which returns the parsed body, or `undefined` when the body is empty or `null`.
  `optionalJson` and `parseOptional` take `{ allow404: true }` for endpoints that answer a missing record with a 404
  status.

- [#227](https://github.com/VirtoCommerce/vc-test-automation-framework/pull/227) [`9326f46`](https://github.com/VirtoCommerce/vc-test-automation-framework/commit/9326f462f32d5cf9039dcfc2ec2b5c55a968b202) Thanks [@Andrew-Orlov](https://github.com/Andrew-Orlov)! - Add `PLATFORM_DEFECT_TAG` and the `SKIP_PLATFORM_DEFECTS` environment variable to the `core` area. A test of a known
  platform defect keeps failing by default; with `SKIP_PLATFORM_DEFECTS` on, `defaultRunOptions` leaves it out along
  with the destructive tests, so a defect a ticket tracks does not fail the CI of the platform and its modules.

- [#241](https://github.com/VirtoCommerce/vc-test-automation-framework/pull/241) [`0b41fe5`](https://github.com/VirtoCommerce/vc-test-automation-framework/commit/0b41fe546dff6ffc0aeda60f9a22dff46f5c6669) Thanks [@Lenajava1](https://github.com/Lenajava1)! - A contract's cases are linked to their tests by the run record's `cases.txt` instead of case ids in test titles. The
  framework rules already kept case ids out of titles at hand-over, while `contract.mts check --implemented`, run by the
  judge and the reviewer, and `prune.mts` still found a case's tests by its id in a title, so a clean hand-over always
  failed the check. The implementer now writes `.qa/runs/<contract-name>/cases.txt`, one `<case id> → <title>` line per
  test and per row of a table-driven test. `check --implemented` requires a line for every case that is not dropped,
  each title the own title of a test in a spec file of `## Verification`, and reports a title there that carries a case
  id; `prune.mts` counts a contract finished when every case's mapped title is on the default branch. The write skills,
  the expert, `vc-project-facts` and the guide say the same.

- [#240](https://github.com/VirtoCommerce/vc-test-automation-framework/pull/240) [`30111a8`](https://github.com/VirtoCommerce/vc-test-automation-framework/commit/30111a8cf46b2a092a8b626a089a271312cf2923) Thanks [@Lenajava1](https://github.com/Lenajava1)! - The QA agents get a skill for test data, `vc-create-dataset`. The planner decides where each precondition of the
  cases comes from in a new required contract section, `## Preconditions`: one line per precondition,
  `- <case ids>: <what is needed>; source: <source>; differs: <A ≠ B>`, or the single line `None`. The source is a
  dataset record to reuse (`seeded <collection>/<file>`), one to add (`seeded new <collection>`), `arrange`,
  `before the step` (state the stand can change on its own, set and checked right before the step) or `by the act`;
  a seeded source names the values that tell a right implementation from a wrong one. `contract.mts` checks the
  section. The implementer builds it with the skill: reuse a record that already holds the precondition, add the
  collection, its seed settings and records in the real source's shape, without identifiers the platform assigns,
  place them in the shared layer or a configuration's layer where the repository's `CLAUDE.md` splits the dataset into
  layers, then seed twice, run the repository's steps after a seed and let each test check the precondition it relies on.
  That check covers both sides of the pair, the side a case does not expect too, so a case that expects the base value
  cannot pass while the overriding record is missing; a read the suite does not have yet is a building block to add.
  The asserted field must be one a wrong implementation changes, found by reading the stand's answer for both sides of
  the pair. `contract.mts check` also fails on a `<…>` placeholder of the template left in `## Verification`.

  The data is reviewed like the tests. The judge answers two new criteria, checked by `judge-verdict.mts` like the
  others: `preconditions-sourced` for the planner (each precondition's source follows the skill's table, each
  `differs:` names two different values and the read that shows them) and `seeded-data-tells` for the expert (the
  seeded pair is in the dataset with different values, the test checks both on the stand, reads them from the dataset
  and asserts the field a wrong implementation changes). The reviewer's
  checklist gets a Dataset item: the record answers a precondition, has the real source's shape with its reference in
  the knowledge snapshot, no platform-assigned identifier or expiring date, changes nothing another test reads, seeds
  twice without duplicates and sits in the right layer.

  `node .claude/checks/introspect.mts rest` now ends each operation line of `schema-rest.txt` with the operation's
  request body type and adds one `type <name> | <field>:<type>[,required] …` line per schema type (`allOf`, `oneOf` and
  `anyOf` resolved), so the skill takes a collection's endpoint and body from the stand's own schema; the schema says
  what an endpoint accepts, while the real source's sample still decides which fields a record holds.

- [#229](https://github.com/VirtoCommerce/vc-test-automation-framework/pull/229) [`b1a5d9d`](https://github.com/VirtoCommerce/vc-test-automation-framework/commit/b1a5d9d4c071df2611bcf69b5b042c96cf8e212b) Thanks [@Lenajava1](https://github.com/Lenajava1)! - Make the QA agents' project facts safer to start from. `node .claude/checks/project-facts.mts` now refuses a file that
  is still the template's (an account in the example domain, the `PROJ` tracker key) and checks it against the repository:
  the `npm run` scripts of the commands, the Playwright projects behind `commands.test` and `quality.durationBudgetMs`,
  and the `healerPaths` directories. `roleFor.admin` and `commands.lint` are optional, and the agents say what to do
  without them. `npx vc-qa-agents init` also writes `.mcp.json` with the pinned Playwright MCP server, the passwords the
  template's `.qa/project.json` names, and a `pages/` directory; `browser-secrets.mts` restricts its file with `icacls`
  on Windows, or warns. `rank-gaps.mts` marks gaps ordered only by name as `tied`, and the coverage metrics count
  `test.skip` and `test.fixme` tests as skipped. The agent prompts allow `not reached: <why>` as the content of an empty
  report section, work in a repository with untracked files, and mark every example from the framework's own suite as
  not a rule.

  An API area that no page uses can now be explored: `introspect.mts` saves the stand's schema without a credential and
  `probe.mts` observes anonymous cases with one read-only query or GET, both for `vc-qa-explorer` only. The contract has an
  Existing coverage section, Critical flow and Parameters columns, dated references to local reports and snapshots, and
  amendments that name their cases and changes; `check --implemented` requires every case id in the title of a test in
  a spec file the contract's Verification runs. `reconcile-run.mts --contract` compares the series' real command
  (`--project`, `--workers`/`-j`, `--grep`/`-g` in either form) with the contract's Verification, takes one `deviation:`
  reason per difference and refuses a report older than the specs it covers. `prove-fails.mts` mutates `toBe(true|false)`,
  `.not`, name and member-chain arguments and `arrayContaining`/`objectContaining`, and refuses an assertion in an
  `arrange:` step; the judge's verdict records its mechanical and reasoned proofs; `test-shape.mts` counts the helpers a
  test calls. The framework rules cover a client suite without `arrange` (a `finally` that never fails the test) and a
  shared dataset account (`--workers=1`), and the reviewer takes style only from the repository.

  `node .claude/checks/prune.mts` cleans the agents' git-ignored working files under `.qa/`. `/vc-qa`, `/vc-qa-plan` and
  `/vc-qa-coverage` run it first with `--fetch --yes`: it removes a contract whose cases are all in test titles of the spec
  files its Verification runs, on the default branch of `origin`, read from git without a checkout, with its run record, judge verdict and observed report,
  unless its spec files have uncommitted or unpushed changes or an unmerged local branch carries its name. Older
  contracts, reports, healer runs and probes are listed and removed only on the person's yes (`--yes --include-stale`);
  the knowledge directory and `.local.env` files are never touched. The contract check no longer reads a closing backtick
  or period into a dated source path, and asks no date for a directory.

  A suite kept as its own npm project in a subdirectory (its own `package.json` and `node_modules`, none at the root)
  now works with the agents at the repository root. `project-facts.mts` detects it from `suiteDir` and the files
  present and prints `playwright`, the command the agents start Playwright Test with: `npm exec --prefix <suiteDir> --no
  -- playwright test --config=<suiteDir>` there, `npx --no playwright test` with or without `--config` as before
  elsewhere. The skills, the read-only shell hook, `contract --implemented`, `prove-fails`, `test-shape`, `introspect`
  and `probe` use that launcher or the suite's `node_modules`, the facts check reads the suite's `package.json` and
  understands `npm --prefix <dir> run <script>`, and `npx vc-qa-agents init <dir>` writes such a suite with the agents
  and facts at the root.

  `npx vc-qa-agents` no longer overwrites a file of the repository in `.claude/` that has the name of one of its own. It
  records the files it installs, with a hash of each, in
  `.claude/.vc-qa-agents.json` (commit it with `.claude/`), and on an update replaces only the files it installed that are
  unchanged since; a file it did not install is kept and named under any option, a file it installed that was edited is
  kept and named until `--force-ours`, and a file the new version no longer ships is removed when unchanged. The first
  update of an install without the manifest records as the package's only the files equal to the new version's and names
  the others. `npx vc-qa-agents uninstall` removes exactly the unchanged files of the manifest and the manifest, and keeps
  `.claude/settings.json` and `.qa/`. An unknown command or option now prints the usage line and exits with 1 instead of
  installing.

  **Breaking for anyone on the alpha:** the agents, commands and skills are renamed with the prefix `vc-`, so that they
  never clash with the ones a repository already has in `.claude/`. Claude Code identifies agents and skills by the
  `name` in their frontmatter and commands by file name, so both change: the agents are `vc-qa-planner`,
  `vc-qa-explorer`, `vc-qa-coverage`, `vc-qa-automation-expert`, `vc-qa-judge`, `vc-qa-healer` and `vc-qa-reviewer`;
  the commands `/vc-qa`, `/vc-qa-plan`, `/vc-qa-implement`, `/vc-qa-review`, `/vc-qa-heal`, `/vc-qa-explore` and
  `/vc-qa-coverage`; every skill takes the prefix too, such as `vc-framework-rules`, `vc-project-facts` and
  `vc-judge-criteria`. The check scripts, the hook, `.qa/` and the `vc-qa-agents` command keep their names. Run
  `npx vc-qa-agents` after the upgrade: with `.claude/.vc-qa-agents.json` it installs the new names and removes the
  unchanged files of the earlier ones, and keeps and names an edited one with the file that replaces it; without the
  manifest it keeps the files of the earlier names and names them, to be deleted by hand, and it warns whenever the
  read-only hook or its check is not the package's version, as an earlier copy does not restrict the renamed agents. Replace
  `/qa` and the other earlier names wherever the repository mentions them.

- [#238](https://github.com/VirtoCommerce/vc-test-automation-framework/pull/238) [`4b77f13`](https://github.com/VirtoCommerce/vc-test-automation-framework/commit/4b77f13842671cee0acbb4b3d11a49ed3f13e4b1) Thanks [@Lenajava1](https://github.com/Lenajava1)! - The QA agents place tests by what they need, not by where they run. `.qa/project.json` takes two optional fields,
  checked by `node .claude/checks/project-facts.mts`: `layout`, where specs go (repository-relative patterns with a
  `<name>` placeholder, one spec per owning behaviour) and the directory of each layer, and `testOptions`, the `test.use`
  options the suite declares, each with its kind (`identity`, `requirement`, `setting`), what it requires and how a test
  sets it; without it the agents set only `modules`. The example facts and the suite template declare both, and
  `npx vc-qa-agents init <dir>` points the layout at the suite directory. The framework rules take the options from the
  facts, place a spec where the layout puts its owning behaviour and never per configuration, tenant or stand, let a
  test declare what it needs of the stand with the requirement options, and make a test whose subject is a switch assert
  it instead of being skipped by it. The framework repository's own paths and names are now only in sections headed
  "Example from the framework's own repository"; outside them the prompts point to the facts and to the repository's
  `CLAUDE.md` and README, and `scan-prompts.mts` reports a path that starts with the facts' `suiteDir`.

  A case a person approves as not buildable yet (an endpoint that does not exist, a live integration the stand lacks,
  data the stand cannot hold) has its place in the contract: the optional section `## Not buildable yet`, or a
  `Not buildable: <case id>: <reason>` line of an approved amendment, which `contract.mts` checks. The planner asks
  before it marks a case. Its test is marked `test.fixme(true, "<the contract's reason>")` in its own untitled describe, and
  the judge lists it under `approvedUnbuildable` in its verdict, counted apart and never as a failure; any other
  `test.fixme` is still a failure, and `judge-verdict.mts` refuses an id the contract does not approve. When
  `prove-fails` cannot run, the judge counts the case in `proofs.notRun` as unproven, and the verdict check refuses a
  passing "fails when the behaviour breaks" criterion while any case is.

  The framework rules also hold seeded data to the real source's shape (no invented fields), to values that tell a right
  implementation from a wrong one, and to "a failing test may add a missing precondition, never change data to pass";
  make a test check the state it relies on and sanity-check values read at run time; keep HTTP status codes and flag
  identifiers out of test titles; and send the context a spec comment would carry to the knowledge snapshot.

  The checks find `.qa/project.json` in the nearest directory at or above the one they run in, so the agents and the
  suite may sit in a subdirectory of the git repository: `prove-fails.mts` no longer reads the facts at the repository's
  top level, and the healer's expectation guard compares the healer paths of that directory.

- [#243](https://github.com/VirtoCommerce/vc-test-automation-framework/pull/243) [`27cc68c`](https://github.com/VirtoCommerce/vc-test-automation-framework/commit/27cc68ce7956c694661e41e8fe1dc104a292ddab) Thanks [@Lenajava1](https://github.com/Lenajava1)! - The QA agents can work against a stand another team owns. `STAND_MODE=shared` in the suite's `.env` marks it:
  `node .claude/checks/stand.mts` prints `mode: shared`, and the hook refuses, for every caller including the person's own
  session, the seed (`commands.seed`, the `seed` project), a test run other than `--list` and `commands.test.unit`, and a
  web request with a writing method or a body, checking each command of a chain on its own, also when npm options come
  before the subcommand (`npm --prefix <suite> test`, as a suite with a `suiteDir` runs it, a quoted path with spaces,
  `npm --loglevel warn test`), with npm's aliases (`tst`, `run-script`, `rum`, `urn`) in any letter case; a run counts as
  the unit tests only when every `--project` it names is `unit`. Without the variable, or with
  `STAND_MODE=throwaway`, nothing is refused; any other value counts as `shared`. The hook is a net under the rules, not a
  sandbox.

  The planner is now held by the hook: it writes only `.qa/contracts/<ticket-key-or-slug>.md` and runs only the read-only
  commands, plus `az devops invoke` (GET, no `--in-file` or `--out-file`) and `az repos list|show` for sources in Azure
  DevOps. It gives each precondition its source with `vc-create-dataset` Step 1.

  `/vc-qa`, `/vc-qa-plan` and `/vc-qa-coverage` start `prune.mts` with a dry run and ask before removing anything;
  `--fetch` runs only when the person asks. `CREDENTIAL_SHAPE` matches credential values (a JWT, a `Bearer` token, a
  `password` or token field with a value) instead of field names, so a report on an auth area may name the fields it saw.
  `contract.mts` takes a collection only as its dataset directory in kebab case (`seeded organization-memberships/<file>`), never as
  its manifest key. `vc-framework-rules` says a repository's `CLAUDE.md` overrides a framework rule only where it names
  the section, `vc-create-dataset` loads the rules when a session runs it outside an agent, and the explorer runs one
  command per call.

- [#227](https://github.com/VirtoCommerce/vc-test-automation-framework/pull/227) [`518fd7d`](https://github.com/VirtoCommerce/vc-test-automation-framework/commit/518fd7d658fa99c7612b6fd6ffb50148e5c9904e) Thanks [@Andrew-Orlov](https://github.com/Andrew-Orlov)! - Ship the QA agents for Claude Code: the agents, commands, skills, check scripts and read-only hook, an example
  `.qa/project.json`, and `npx vc-qa-agents`, which installs them into a repository's `.claude/`. `@babel/parser` is an
  optional peer dependency, needed by the check scripts. See the QA agents guide.

- [#227](https://github.com/VirtoCommerce/vc-test-automation-framework/pull/227) [`418159a`](https://github.com/VirtoCommerce/vc-test-automation-framework/commit/418159aaae93066659481deaeec55837fdda5d24) Thanks [@Andrew-Orlov](https://github.com/Andrew-Orlov)! - Add `SecretMaskingReporter` to the `core` area, and add it to `defaultReporters` after the Allure reporter. When the
  run ends, it masks registered secrets in the text files of the Allure results and of the projects' output
  directories, such as a password in the title of a `locator.fill` step. Traces, screenshots and videos are not masked.

- [#227](https://github.com/VirtoCommerce/vc-test-automation-framework/pull/227) [`45241d1`](https://github.com/VirtoCommerce/vc-test-automation-framework/commit/45241d1062a67916264a2c64fd859d0f7a31fcc0) Thanks [@Andrew-Orlov](https://github.com/Andrew-Orlov)! - What every test suite copied now comes from the framework. `core` exports `requireFields`, `requireDefined`,
  `WithRequired` and `uniqueId`; `fixtures` exports `createUndoList`, the removal list behind a suite's `arrange`.
  `defaultFixtures` has the `user` option and the `api` fixture, a client that acts as `user`, and `graphql` now acts as
  `user` too (anonymous by default, as before).

- [#227](https://github.com/VirtoCommerce/vc-test-automation-framework/pull/227) [`02f6426`](https://github.com/VirtoCommerce/vc-test-automation-framework/commit/02f642672f09152dad9366cda21aa9a61bb5bfe2) Thanks [@Andrew-Orlov](https://github.com/Andrew-Orlov)! - Add `npx vc-qa-agents init`, which writes a test suite that runs into an empty directory: the Playwright config with
  the `restapi`, `graphql` and `e2e-frontend` projects, the environment schema, the fixtures, `arrange` with a first
  domain, GraphQL and REST type generation, a first test, `CLAUDE.md` and the scripts. It installs the peer
  dependencies, Chromium and the QA agents with a `.qa/project.json` for the suite, and never overwrites a file. See
  Getting started.

- [#227](https://github.com/VirtoCommerce/vc-test-automation-framework/pull/227) [`f10d9d5`](https://github.com/VirtoCommerce/vc-test-automation-framework/commit/f10d9d52559a7c97d1c1c8542d628306b1b504b2) Thanks [@Andrew-Orlov](https://github.com/Andrew-Orlov)! - `configurationName`, `MASKED` and `SECRET_MIN_LENGTH` are no longer exported from `core`: nothing outside the framework
  used them.

### Patch Changes

- [#227](https://github.com/VirtoCommerce/vc-test-automation-framework/pull/227) [`bce84c6`](https://github.com/VirtoCommerce/vc-test-automation-framework/commit/bce84c628c6301a0789f678f17d4599d709949d1) Thanks [@Andrew-Orlov](https://github.com/Andrew-Orlov)! - The shared-stand hook also refuses a test run or a seed through pnpm, yarn, bun or `node --run`, and a writing
  request from wget, PowerShell's `-Method:Post` or a one-line script. The hook now sees every MCP tool: the planner may
  use only the tracker's tools that read, and only when `tracker.routes` holds `mcp`; `init` says when a kept
  `.claude/settings.json` has the earlier matcher. On a shared stand the healer runs no Playwright command.

- [#227](https://github.com/VirtoCommerce/vc-test-automation-framework/pull/227) [`1fa9ace`](https://github.com/VirtoCommerce/vc-test-automation-framework/commit/1fa9aceb543bd181e93ed80bca358950cae8e5f3) Thanks [@Andrew-Orlov](https://github.com/Andrew-Orlov)! - `prove-fails` runs git without the repository's hooks and fsmonitor, so neither runs while it builds and removes its
  worktree. `prove-fails` and `prune` no longer count a file whose name starts with two dots, such as `..notes.md`, as
  outside its directory.

- [#227](https://github.com/VirtoCommerce/vc-test-automation-framework/pull/227) [`726d98e`](https://github.com/VirtoCommerce/vc-test-automation-framework/commit/726d98e2f4e0e0299bb6ad4ab372783c3b63238e) Thanks [@Andrew-Orlov](https://github.com/Andrew-Orlov)! - `prove-fails` and `test-shape` read a spec with the same syntax helpers, from `.claude/checks/spec-syntax.mts`.
  `test-shape` now also counts `expect` calls written with a TypeScript wrapper, such as `(expect as Expect)(…)`.

- [#227](https://github.com/VirtoCommerce/vc-test-automation-framework/pull/227) [`bcadac4`](https://github.com/VirtoCommerce/vc-test-automation-framework/commit/bcadac428ee34b00d0ec716216e1ee8d1ef63e0b) Thanks [@Andrew-Orlov](https://github.com/Andrew-Orlov)! - `npm run codegen` of a suite made with `npx vc-qa-agents init` stops at once when the platform serves no OpenAPI
  document (404), as a platform with the Production defaults does, and names the settings that switch the schemas on:
  `VirtoCommerce:Swagger:Enable=true` and `VirtoCommerce:GraphQLPlayground:Enable=true`. It no longer waits as for a
  platform that is still starting. Generating types describes both settings.

- [#245](https://github.com/VirtoCommerce/vc-test-automation-framework/pull/245) [`00f7c5e`](https://github.com/VirtoCommerce/vc-test-automation-framework/commit/00f7c5e5931aabcdb043db79598cd6d3b39206fa) Thanks [@Lenajava1](https://github.com/Lenajava1)! - `npx vc-qa-agents doctor` checks a suite that keeps its own layout instead of the template's. The types row is skipped,
  not failed, when the suite has no `codegen` script ("its types are its own"); a missing or unreadable `package.json`
  fails it, and only a failed types row holds back the first test. The first test is the template's `sign-in.spec.ts`
  when the suite has it; otherwise a spec where the facts' `layout.specs` puts them (relative to the repository root, so
  a suite with a `suiteDir` works; `<placeholder>` or glob patterns), a smoke spec first and never one under `isolated/`.
  A layout with no spec skips the row with that reason, and so does a shared stand (`STAND_MODE=shared`): doctor runs
  no test on it.

- [#227](https://github.com/VirtoCommerce/vc-test-automation-framework/pull/227) [`7a87965`](https://github.com/VirtoCommerce/vc-test-automation-framework/commit/7a8796504fbbd4aba5afed2b7adc1b8967c08aaa) Thanks [@Andrew-Orlov](https://github.com/Andrew-Orlov)! - The sign-in locks are kept in a directory of the current user, refused when it is a link or another user's. The
  browser launcher removes the secrets file when the server stops, and when the file cannot be restricted to its owner,
  in which case the server starts without the passwords. `doctor` and the template's `check-platform` print stand URLs
  without the user name and password in them.

- [#247](https://github.com/VirtoCommerce/vc-test-automation-framework/pull/247) [`ee9c47b`](https://github.com/VirtoCommerce/vc-test-automation-framework/commit/ee9c47b074395551bcd41c5e8499cf7c2498fc4e) Thanks [@Lenajava1](https://github.com/Lenajava1)! - Fixes from a client run of the QA agents with the suite in a subdirectory and several configurations.

  `npx vc-qa-agents --help` (also `-h`, `help`, and `--help` after a command) prints the usage and changes nothing. Every
  command but the usage refuses a directory below one that already holds the agents (`.claude/.vc-qa-agents.json`) or
  their facts (`.qa/project.json`), and a subdirectory of a git repository: the agents live at the repository root, and
  `npx vc-qa-agents init <suite directory>` writes a suite into a subdirectory. A directory with its own `.git` (a
  repository or a worktree nested in another) is a root, and a git repository at the home directory does not count.
  `uninstall` and `doctor` still run in a directory that holds the agents, so an install in a subdirectory can be
  removed.

  `reconcile-run` reads only commands from the contract's Verification: a fragment that starts with an option, such as
  "No `--workers=1`: every case creates its own customer", names a flag in the prose and is no longer read as a flag the
  series must pass, and a line without code spans is read from its first test runner on (`Run: npx playwright test …`)
  unless the words before the runner negate it. A flag in its own code span after a command on the same line joins that
  command unless the prose right before it negates it (`without \`--workers=1\``, also `… or \`--retries=1\``); a
  negation that a clause mark closes (`not flaky: \`--repeat-each=10\``) does not reach the flag.

  `introspect.mts graphql` says when the stand answers an empty schema, as a platform without xAPI does, and points at
  the platform's installed modules, instead of failing with "unknown type: Query"; a schema it cannot build names the
  reason.

  The suite that `vc-qa-agents init` writes splits `npm run codegen` into `codegen:rest` (the platform check and the REST
  types) and `codegen:graphql`, and runs REST first: on a platform without xAPI the REST types are written before the
  GraphQL step fails, and `npm run codegen:rest` leaves that step out. A suite written before keeps its own `codegen`
  script and gets the two new ones on the next `init`.

  The hook lets the read-only agents and the healer lead an allowed command with `CONFIGURATION=<name>`, or put it
  after the output file of a listing, when `<name>` is a configuration of the suite (`<suiteDir>/configurations/<name>.json`),
  so the judge can run `contract.mts check --implemented` and `prove-fails` in a suite with configurations. Another name,
  a second assignment or any other variable is still refused. The facts need no new field: the configurations are the
  suite's own files.

  The shared-stand guard judges each command of a chain in the repository it runs in, found from the shell's directory
  and moved by `cd`, `pushd`, `Set-Location` and npm's, pnpm's or yarn's `--prefix`, `--dir`, `--cwd` or `-C` (Git Bash's `/c/...` paths
  included), instead of the repository the session was opened in. A session in one repository no longer gets another
  repository's `STAND_MODE` for `cd <other repository>/suite && npm run test:unit`, and a command that moves onto a shared
  stand from a throwaway one is now refused. A directory outside every repository with facts keeps the session's stand.
  A command is also judged in the repository of the npm `--workspace` or Playwright `--config` it names, and after a
  change of directory the guard cannot follow (`popd`, `Pop-Location`, `cd -`, `cd` alone, a change with options or a
  redirection, in a subshell, a group or a condition, or one a single `&` sends to the background) in every directory the
  chain has been in and the one the change names, refused when any of them is on a shared stand; what follows such a
  change in its own segment is judged too. The facts' unit tests, by their command or by their npm script run alone, count
  only in the directory the facts' command runs in (`npm run test:unit` in the suite's directory, or `npm -w <suite> run
  test:unit` from the root).

  `prove-fails` proves an assertion that lives in a helper the test calls, such as a service class method, with
  `--in=<file>`: it changes that file's `expect(...)` on the line given and runs the test from the spec, and prints the
  changed `file`. A test that never reaches the helper's assertion still passes (`failed: false`). In the spec and in a
  helper alike, a change that fails the test inside an `arrange:` step is refused, read from the steps of the run, and a
  helper's change must fail the test inside an `assert:` or `act and assert:` step, not in a hook or a fixture. The
  hook lets the judge pass one `--in` with a repository path that is no `.env` file and not under `.qa/`, and the judge
  follows the case's `assert:` step into its helper instead of reasoning.

  The checks read the effective contract: the base with each approved amendment applied in the order written. An
  amendment that changes a section's text restates the whole section under a `#### <section>` subheading (the Verification
  command, the platform defects, the stand needs, the case rows, the building blocks and the other sections an amendment
  may change), and the later of two wins; an amendment without its `Approved:` line changes nothing. `contract.mts`
  checks the restated sections, `--implemented` finds the tests through the restated Verification, `reconcile-run`
  compares the series with it, and `prune` and `judge-verdict` read the restated cases. An amendment that restates
  `## Source`, `## Approval` or a section a contract does not have is a problem. The template, the planning skill, the
  expert, the judge, the reviewer and their criteria describe the restatement.

- [#227](https://github.com/VirtoCommerce/vc-test-automation-framework/pull/227) [`922d5ed`](https://github.com/VirtoCommerce/vc-test-automation-framework/commit/922d5edb31167af5aededa148336fde20c27edec) Thanks [@Andrew-Orlov](https://github.com/Andrew-Orlov)! - `npx vc-qa-agents` appends the missing entries for the agents' working files to `.gitignore`, in the file's own line
  endings, instead of listing them. Any argument the usage does not list now fails with the
  usage instead of running the install, so a typo no longer installs silently.

- [#227](https://github.com/VirtoCommerce/vc-test-automation-framework/pull/227) [`9234712`](https://github.com/VirtoCommerce/vc-test-automation-framework/commit/92347127e87dd5d655d5c17809fb315ff355925e) Thanks [@Andrew-Orlov](https://github.com/Andrew-Orlov)! - Fixes from a code review. The shared-stand hook counts the stand as shared when it cannot read the run's variables,
  reads the stand mode of a configuration that a command names, refuses `prove-fails` there, and lets a test run through
  only for a `--list` that is no option's value; `prove-fails` itself refuses a shared stand. The `.claude/settings.json`
  that `init` creates denies reading `.env`, `.env.*` and `.qa/*.local.env`. `doctor`, the agents' checks and the
  template's `check-platform` read configurations as the suite does: a suite with configurations must name one, and a
  blank secret, a `null` value or a broken configuration file is reported instead of passing silently. `doctor` masks
  `*_KEY` values. `readFrontendVersion` reads the version tag whatever the order of its attributes, and
  `SecretMaskingReporter` no longer follows symbolic links.

- [#227](https://github.com/VirtoCommerce/vc-test-automation-framework/pull/227) [`d3ac877`](https://github.com/VirtoCommerce/vc-test-automation-framework/commit/d3ac8779d49ab71d0c1ded96033e06e8870a1781) Thanks [@Andrew-Orlov](https://github.com/Andrew-Orlov)! - `TokenClient.signIn` waits while another sign-in of the same user in the same store runs, also in another process on
  the machine, such as another Playwright worker. The platform returns a 500 status for concurrent sign-ins of the same
  user.
