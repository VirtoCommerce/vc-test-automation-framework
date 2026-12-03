import type { HttpClient } from "@virtocommerce/test-automation-framework/http";
import type { FrontendRequirement } from "@virtocommerce/test-automation-framework/modules";

import { readFrontendVersion, unmetFrontendReason } from "@virtocommerce/test-automation-framework/modules";

const ORGANIZATION_SWITCHER: FrontendRequirement = { feature: "organization switcher", minVersion: "2.63.0" };

export async function switcherSkipReason(frontend: HttpClient): Promise<string | undefined> {
  return unmetFrontendReason(await readFrontendVersion(frontend), ORGANIZATION_SWITCHER);
}
