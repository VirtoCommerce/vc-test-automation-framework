import type { ArrangeContext } from "./context.ts";
import type { SecurityArrange } from "./security.ts";

import { securityArrange } from "./security.ts";

export type { ArrangeContext } from "./context.ts";
export type { PlatformAccount, PlatformUser, SecurityArrange } from "./security.ts";

/**
 * Creates test data and removes it after the test, last first, so tests have no teardown code. Data is created as
 * the administrator. `…Later` methods create nothing: they only remove data that the code under test creates. The
 * methods are grouped by domain, one file each:
 *
 * - `security`: platform users.
 */
export interface Arrange {
  readonly security: SecurityArrange;
}

/**
 * Returns the `arrange` of one test. What it creates is removed by the `later` actions of the context.
 *
 * @param context - The sign-in, store and removal list that the domains use.
 * @returns The `arrange`.
 */
export function createArrange(context: ArrangeContext): Arrange {
  return {
    security: securityArrange(context),
  };
}
