# Environment

A test suite reads its settings from environment variables. The framework defines the variables that every Virto
Commerce-based solution needs, and each test suite extends them with its own.

## The framework variables

`envSchema`, exported from `@virtocommerce/test-automation-framework/core`, describes these variables:

| Variable                | Required | Default | Meaning                                                                                                                |
| ----------------------- | -------- | ------- | ---------------------------------------------------------------------------------------------------------------------- |
| `BACKEND_BASE_URL`      | Yes      |         | The origin of the platform, such as `https://platform.example.com`                                                     |
| `FRONTEND_BASE_URL`     | No       |         | The origin of the frontend under test; a suite with a frontend redefines it as required                                |
| `FRONTEND_VERSION`      | No       |         | The version that [`frontendVersion`](fixtures.md#required-frontend-version) compares instead of the served one         |
| `ADMIN_USERNAME`        | Yes      |         | The user name of the platform administrator account                                                                    |
| `ADMIN_PASSWORD`        | Yes      |         | The password of the administrator account, parsed as a `Secret`                                                        |
| `VERIFY_SSL`            | No       | `true`  | Whether to verify the TLS certificates of the platform and the frontends                                               |
| `REQUEST_TIMEOUT_MS`    | No       | `30000` | The time to wait for a response, in milliseconds                                                                       |
| `RUN_DESTRUCTIVE_TESTS` | No       | `false` | Whether to run tests that delete or change shared data                                                                 |
| `SKIP_PLATFORM_DEFECTS` | No       | `false` | Whether to leave out tests tagged `PLATFORM_DEFECT_TAG` (`@platform-defect`), see [run options](config.md#run-options) |
| `API_WORKERS`           | No       | `4`     | The number of workers that run API tests, such as REST and GraphQL                                                     |
| `E2E_WORKERS`           | No       | `3`     | The number of workers that run end-to-end browser tests                                                                |
| `STAND_MODE`            | No       |         | `shared` keeps the QA agents to reading the stand, see [a shared stand](../guides/qa-agents.md#a-shared-stand)         |
| `CONFIGURATION`         | No       |         | The name of the [configuration](#configurations) that the run tests; unset in a suite that keeps everything in `.env`  |

`BACKEND_BASE_URL` must be an origin, without a path, query or fragment, and without a user name or password.
`API_WORKERS` and `E2E_WORKERS` limit the projects that the [Playwright config](config.md) helpers return.

The administrator is required, because a test suite cannot run without it: the seed writes the dataset as the
administrator, the installed modules that gate collections and tests are read with its token, and `workerAdmin`
arranges the data that the tests of a file share.

## Extending the variables

A test suite extends `envSchema` with its own variables and can redefine a variable to change its default:

<!-- example: ../examples/environment.ts -->
```ts
import { absoluteUrl, envSchema, parseEnv, positiveInt } from "@virtocommerce/test-automation-framework/core";

export const suiteEnvSchema = envSchema.extend({
  API_WORKERS: positiveInt.default(8),
  MAILBOX_URL: absoluteUrl,
});

export const env = parseEnv(suiteEnvSchema);
```

Use the schemas from `@virtocommerce/test-automation-framework/core` for the values: `nonBlankString`, `absoluteUrl`,
`originUrl`, `positiveInt`, `booleanString`, `secretString`, `configurationName` and `jsonString`, which parses
JSON text, such as a list, and checks it with a schema of your own.

Stores are not environment variables, because a solution can have several stores. A test suite describes its stores
in its own configuration.

## Parsing

`parseEnv` parses the variables with a schema and returns them typed:

- An empty variable counts as unset, so its default applies. A line such as `API_WORKERS=` in a `.env` file does not
  fail.
- When variables are invalid, it throws one error that lists each of them. The message does not contain the values,
  so it is safe to print even for passwords.
- Variables that the schema does not name are left out.

## Configurations

A test suite keeps its variables in one of two ways, and `parseConfiguration` reads both:

- **One configuration**: every variable in `.env`, which is not committed. Most suites need no more.
- **Several configurations**, such as one per country or per client stand: each one is a committed
  `configurations/<name>.json` with every variable that is not a secret, as one object, and a `.env.<name>`
  with its secrets, which is not committed. A name is lower-case letters, digits and `_`, such as `hnk_panama`
  (`configurationName`).

<!-- example: ../examples/configuration.ts -->
```ts
import {
  envSchema,
  jsonString,
  nonBlankString,
  originUrl,
  parseConfiguration,
} from "@virtocommerce/test-automation-framework/core";
import { array, boolean, object } from "zod";

export const suiteEnvSchema = envSchema.extend({
  FRONTEND_BASE_URL: originUrl,
  FEATURE_FLAGS: jsonString(array(object({ name: nonBlankString, isActive: boolean() }))).default([]),
});

export const env = parseConfiguration(suiteEnvSchema, new URL(".", import.meta.url));
```

`parseConfiguration(schema, dir)` takes the suite directory, ending with `/`, and finds the files in it:

1. The configuration is the shell's `CONFIGURATION`, else the `CONFIGURATION` line of `.env`.
2. Without a configuration, the run reads `.env` alone. A suite that has configuration files must name one; the error
   lists them.
3. With a configuration, `configurations/<name>.json` must exist. The secrets file is `.env.<name>` when it exists,
   else `.env` when that names the configuration, else none.
4. A variable of the secrets file wins over the configuration file's, and one set in the shell wins over both, so a
   value can change for one run or one computer without editing a committed file.
5. The result is parsed as `parseEnv` parses it, and `CONFIGURATION` holds the name.

A configuration file's strings, numbers and booleans become strings, as in `.env`. Its objects and arrays, such as a
list of feature flags, become their JSON text, which `jsonString` parses with the schema you give it; the same
variable in the secrets file or the shell is written as JSON text. A file is refused when it sets `CONFIGURATION` (the
file's name is the configuration's name), a value that is `null`, a variable that the schema does not declare (a typo
would otherwise be dropped), or a variable that the schema parses as a `Secret`, which belongs in the secrets file.
No error message contains a value.

```json
{
  "BACKEND_BASE_URL": "https://platform.example.com",
  "FRONTEND_BASE_URL": "https://panama.example.com",
  "ADMIN_USERNAME": "admin",
  "API_WORKERS": 2,
  "FRONTEND_TEST_ID_ATTRIBUTE": "data-testid",
  "FEATURE_FLAGS": [{ "name": "quotes", "isActive": true }, { "name": "pickup", "isActive": false }]
}
```

```ini
CONFIGURATION=hnk_panama
ADMIN_PASSWORD=...
```

Run one configuration by naming it:

```shell
CONFIGURATION=hnk_panama npm test
```

In CI, each configuration is one secret named `TEST_ENV_<NAME>`, such as `TEST_ENV_HNK_PANAMA`, that holds its secrets
and its `CONFIGURATION=<name>` line. The workflow writes the secret to `.env`, and a matrix over the names runs each
configuration in a job of its own:

```yaml
strategy:
  fail-fast: false
  matrix:
    configuration: [hnk_panama, hnk_mexico]
secrets:
  testSecretEnvFile: ${{ secrets[format('TEST_ENV_{0}', matrix.configuration)] }}
```

`configurationVariables(dir)` returns the same variables without parsing them, with the configuration's name and the
names that its file sets, for a script that has no schema.

A suite moves from one configuration to several by moving the lines of `.env` that are not secrets to
`configurations/<name>.json`, renaming `.env` to `.env.<name>`, and adding `CONFIGURATION=<name>` to its CI secret.
The suite template ignores `.env.*` except `.env.example`, and `init` adds both rules to an existing `.gitignore`.
