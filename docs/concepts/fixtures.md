# Fixtures

`defaultFixtures` returns the Playwright fixtures that tests of a Virto Commerce solution need, for its platform and its
frontends: clients of the platform, signed-in users, the installed modules and browser sessions. A test suite passes
them to `test.extend` and adds its own fixtures on top.

<!-- example: ../examples/fixtures.ts -->
```ts
import type { Credentials } from "@virtocommerce/test-automation-framework/auth";
import type { DefaultFixtures, DefaultWorkerFixtures } from "@virtocommerce/test-automation-framework/fixtures";
import type { ModuleRequirement } from "@virtocommerce/test-automation-framework/modules";

import { test as base, expect } from "@playwright/test";
import { envSchema, originUrl, parseEnv, Secret } from "@virtocommerce/test-automation-framework/core";
import { defaultFixtures } from "@virtocommerce/test-automation-framework/fixtures";

const suiteEnvSchema = envSchema.extend({ FRONTEND_BASE_URL: originUrl });
type SuiteEnv = ReturnType<typeof suiteEnvSchema.parse>;
const env = parseEnv(suiteEnvSchema);

const QUOTES: ModuleRequirement = { id: "VirtoCommerce.Quote", minVersion: "3.1005.0" };

const customer: Credentials = {
  username: "customer@example.com",
  password: Secret.of("Customer-Password-1"),
  storeId: "B2B-store",
};

export const test = base.extend<DefaultFixtures, DefaultWorkerFixtures<SuiteEnv>>(defaultFixtures(env)).extend({
  context: async ({ context, frontendSessions, env }, use) => {
    await context.setStorageState(await frontendSessions.signedIn(env.FRONTEND_BASE_URL, customer));
    await use(context);
  },
});

test.describe("quotes", () => {
  test.use({ user: customer, modules: { QUOTES } });

  test("a customer sees their quotes", async ({ api, page }) => {
    expect((await api.get("/api/platform/security/currentuser")).ok).toBe(true);

    await page.goto(new URL("/account/quotes", env.FRONTEND_BASE_URL).href);
    await expect(page.getByRole("heading", { name: "Quotes" })).toBeVisible();
  });
});
```

TypeScript cannot infer the fixture types from the definitions, so the test suite passes `DefaultFixtures` and
`DefaultWorkerFixtures` to `extend`. The test suite chooses its base test: Playwright's `test`, or a test that it
combined with others through `mergeTests`.

A frontend that signs users in another way than the Virto Commerce frontend passes its sign-in strategy as the second
argument, `defaultFixtures(env, { frontendSignIn })`, and `frontendSessions` uses it. See
[Authentication](auth.md#sign-in-strategies).

## Worker fixtures

A worker creates these once and shares them between its tests:

| Fixture             | Is                                                                               |
| ------------------- | -------------------------------------------------------------------------------- |
| `env`               | The environment variables of the test suite                                      |
| `workerHttp`        | A client of the platform without authentication, for the work of the worker      |
| `tokens`            | The `TokenManager` of the worker. It signs users out when the worker ends        |
| `workerAdmin`       | A client signed in as the administrator, for data that the tests of a file share |
| `frontendSessions`  | The `BrowserSessions` of the frontends, with the `frontendSignIn` strategy       |
| `platformSessions`  | The `BrowserSessions` of the platform's admin UI, with `platformAdminSignIn`     |
| `frontendVersionOf` | Returns the version of the frontend under test, read once for the worker         |

Both sessions are signed out when the worker ends.

The other fixtures read the platform's address and the administrator from `env`. A test suite that overrides `env`
points them all elsewhere.

## Test fixtures

| Fixture                 | Is                                                                                      |
| ----------------------- | --------------------------------------------------------------------------------------- |
| `apiContext`            | The request context of the test, disposed of after it                                   |
| `http`                  | A client of the platform without authentication                                         |
| `signIn`                | Returns a client signed in as a user. The token is kept for the worker                  |
| `user`                  | The user that `api` and `graphql` act as, set with `test.use`; anonymous by default     |
| `api`                   | A client of the platform that acts as `user`                                            |
| `graphql`               | A GraphQL client of the platform that acts as `user`                                    |
| `modules`               | The modules that the tests need, an option set with `test.use`                          |
| `checkModules`          | Runs for every test and skips it when its `modules` do not qualify; tests do not use it |
| `frontendFeatures`      | The frontend features that the tests need, an option set with `test.use`                |
| `checkFrontendFeatures` | Runs for every test and skips it when the frontend does not meet its `frontendFeatures` |

Users sign in once for each worker. Each test has its own request context, so cookies of one test never reach another.

## Test data and cleanup

A test suite's `arrange` fixture creates the data of a test and removes it after the test. `createUndoList` holds the
removal actions: the suite's domains register each with `later`, and the fixture runs `cleanUp` after the test, which
runs them last first, each as a `cleanup:` step, and fails with the failures of all of them once every action has run.

The `core` area has the helpers for that data: `uniqueId(prefix)` names it so that no other test uses the name, and
`requireFields(value, fields, label)` and `requireDefined(list, label)` fail with the label where the platform answers
without a field or an entry that the test needs.

## Required modules

A test whose `modules` are not installed, or not in their range of versions, is skipped, and the reason names each
module. A version that cannot be compared fails the test. The modules are read, as the administrator, only for a test
that names requirements, so a worker whose tests need none never signs the administrator in to check them.

`modules` is a record of `ModuleRequirement`s, so a test names the test suite's constants with shorthand properties,
such as `{ QUOTES, XPICKUP }`. The keys are only labels; the reason names the modules. These are the same
constants that the dataset manifest uses, so a collection that the seed skips and the tests that use its data skip for
the same reason.

An inner `test.use` replaces the requirements of the outer one. To keep them, spread them: `{ ...OUTER, QUOTES }`.

## Required frontend features

A test of frontend features that only newer frontends have sets `frontendFeatures` to a record of
`FrontendRequirement`s, as `modules` is set, such as `test.use({ frontendFeatures: { organizationSwitcher } })`. The
test is skipped where the frontend is outside a feature's range of versions, and the reason names each such feature,
such as `frontend 2.62.0 is older than 2.63.0 (organization switcher)`. An inner `test.use` replaces the requirements of
the outer one.

The version is `FRONTEND_VERSION` when it is set, else the one that the page of `FRONTEND_BASE_URL` serves in its
`<meta name="version">` tag, read once for each worker and only for a test that names requirements. A frontend that
serves no version, as before vc-frontend 2.63.0, counts as older than any `minVersion`. The worker fixture
`frontendVersionOf` returns the same version to a test suite's own code. See [Modules](modules.md#frontend-versions).

## Browser sessions

Browser tests start signed in, so they skip the sign-in pages. The test suite overrides `context` and applies a storage
state of `frontendSessions` or `platformSessions`, as the example does. See
[Authentication](auth.md#browser-sessions) for how the sessions sign in and when they sign out.

A user that a test deletes must be signed out first: call `tokens.signOut`, `frontendSessions.signOut` and
`platformSessions.signOut`. Otherwise the worker fails to revoke a token of the deleted user when it ends.

## Traces

Every request appears in the trace of the test that runs at the time. Requests of the worker, such as sign-ins and
reading the modules, appear in the trace of the test that first needs them.
