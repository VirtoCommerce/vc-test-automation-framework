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
