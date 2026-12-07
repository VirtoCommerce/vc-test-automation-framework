# Modules

A Virto Commerce platform runs a set of modules, and each solution installs its own. Tests and dataset collections
that need a module check that it is installed, in a version they work with, and are skipped otherwise.

## Requirements

A `ModuleRequirement` names a module and, optionally, a range of versions:

| Field           | Meaning                                                           |
| --------------- | ----------------------------------------------------------------- |
| `id`            | The identifier of the module, such as `VirtoCommerce.Catalog`     |
| `minVersion`    | The oldest version that meets the requirement, inclusive          |
| `beforeVersion` | The first version that no longer meets the requirement, exclusive |

Without a range, any installed version meets the requirement. Set `minVersion` when the code relies on a fix or a
feature of that version, and `beforeVersion` when a later version changes the behaviour that the code checks. A test
suite keeps its requirements in one place, so a collection that the seed skips and the tests that use its data skip for
the same reason.

## Installed modules

`InstalledModules.read` reads the modules installed on a platform with a client signed in as a platform administrator.
Modules that the platform knows but has not installed are left out.

- `unmetReason` returns why a requirement is not met, such as `VirtoCommerce.Quote 3.1010.0 is older than 3.1020.0`,
  or `undefined` when it is met. `unmetReasons` checks several requirements at once.
- `versionOf` returns the installed version of a module, and `count` the number of installed modules.
- `toJSON` returns the version of each module by module identifier, so `JSON.stringify` saves the set, and the
  constructor creates it again from the result. A setup project reads the
  modules once and passes them to the test workers this way.

<!-- example: ../examples/modules.ts -->
```ts
import type { HttpClient } from "@virtocommerce/test-automation-framework/http";
import type { ModuleRequirement } from "@virtocommerce/test-automation-framework/modules";

import { InstalledModules } from "@virtocommerce/test-automation-framework/modules";

const QUOTES: ModuleRequirement = { id: "VirtoCommerce.Quote", minVersion: "3.1005.0" };

export async function quoteSkipReason(admin: HttpClient): Promise<string | undefined> {
  const installed = await InstalledModules.read(admin);
  return installed.unmetReason(QUOTES);
}

export function savedForWorkers(installed: InstalledModules): string {
  return JSON.stringify(installed);
}

export function readFromSetup(saved: string): InstalledModules {
  return new InstalledModules(JSON.parse(saved));
}
```

## Frontend versions

A `FrontendRequirement` names a frontend feature, as the skip reason shows it, and the range of frontend versions that
have it, with `minVersion` and `beforeVersion` as for a module. Versions are compared by major, minor and patch only,
so an edge build such as `2.64.0-alpha.3` counts as the release `2.64.0` that it leads to. The `frontendFeatures`
option of the [fixtures](fixtures.md#required-frontend-features) applies requirements to tests.

- `readFrontendVersion` reads the version from the `<meta name="version">` tag of a frontend's page, or returns
  `undefined` when the page has none.
- `unmetFrontendReason` returns why a version does not meet a requirement; a missing version counts as older than
  any `minVersion`.
- `unmetVersionReason` is the comparison that both kinds of requirement share, for a test suite's own versioned
  things.

<!-- example: ../examples/frontend-version.ts -->
```ts
import type { HttpClient } from "@virtocommerce/test-automation-framework/http";
import type { FrontendRequirement } from "@virtocommerce/test-automation-framework/modules";

import { readFrontendVersion, unmetFrontendReason } from "@virtocommerce/test-automation-framework/modules";

const ORGANIZATION_SWITCHER: FrontendRequirement = { feature: "organization switcher", minVersion: "2.63.0" };

export async function switcherSkipReason(frontend: HttpClient): Promise<string | undefined> {
  return unmetFrontendReason(await readFrontendVersion(frontend), ORGANIZATION_SWITCHER);
}
```

## Versions

`compareModuleVersions` compares versions such as `3.1034.0`. The parts are compared as numbers, so `3.1034.0` is newer
than `3.1012.1`, and a missing part counts as 0. A build with a suffix, such as `3.1035.0-pr-12`, comes before the
release of the same version, and build metadata after `+`, such as `3.1035.0+sha.5114f85`, is ignored.

A version in another form, such as the four-part `1.0.0.0` of some custom modules, is an error only when it is
compared. The installed modules are read whatever their versions, and `unmetReason` fails, naming the module, only
for a requirement with a range of versions on that module.
