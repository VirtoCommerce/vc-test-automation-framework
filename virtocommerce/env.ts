import type { output } from "zod";

import {
  envSchema,
  nonBlankString,
  originUrl,
  parseConfiguration,
  secretString,
} from "@virtocommerce/test-automation-framework/core";
import { enum as oneOf } from "zod";

/** The environment variables of the Virto Commerce test suite. */
export const suiteEnvSchema = envSchema.extend({
  /** The origin of the frontend that serves the store, such as `https://frontend.example.com`. */
  FRONTEND_BASE_URL: originUrl,
  /** The password of every dataset user. */
  USERS_PASSWORD: secretString,
  /** The Google Maps key written into the settings of the seeded store. Without it, maps stay off. */
  GOOGLE_MAPS_API_KEY: secretString.optional(),
  /** The dataset collections to seed, as a comma-separated list, instead of every collection. */
  SEED_ONLY: nonBlankString.optional(),
  /** The path of the page builder app on the platform. */
  PAGE_BUILDER_PATH: nonBlankString.regex(/^\/.*\/$/, "must start and end with /").default("/apps/page-builder-shell/"),
  /** The attribute that `getByTestId` reads in the frontend. The default is `data-test-id`. */
  FRONTEND_TEST_ID_ATTRIBUTE: nonBlankString.default("data-test-id"),
  /** The quantity control that the frontend is configured with. */
  QUANTITY_CONTROL: oneOf(["stepper", "button"]).default("stepper"),
  /** The style of the range filters that the frontend is configured with. */
  RANGE_FILTER_TYPE: oneOf(["slider", "default"]).default("slider"),
  /** The checkout flow that the frontend is configured with. */
  CHECKOUT_MODE: oneOf(["single-page", "multi-step"]).default("single-page"),
});

/** The parsed environment variables of the Virto Commerce test suite. */
export type SuiteEnv = output<typeof suiteEnvSchema>;

/**
 * The parsed environment variables of the Virto Commerce test suite: `.env`, or `configurations/<name>.json` and
 * `.env.<name>` of the configuration that `CONFIGURATION` names.
 */
export const env = parseConfiguration(suiteEnvSchema, new URL(".", import.meta.url));
