import type { HttpClient } from "@/http";

import { unmetVersionReason } from "./installed-modules.ts";

const META_TAG = /<meta\b[^>]*>/gi;
const ATTRIBUTE = /\s(name|content)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>/]+))/gi;
const PRE_RELEASE = /[-+].*$/;

/**
 * A frontend feature that a test needs, with the range of frontend versions that have it.
 *
 * @remarks
 * Versions are compared by major, minor and patch only, so an edge build such as `2.64.0-alpha.3` counts as the release
 * `2.64.0` that it leads to.
 */
export interface FrontendRequirement {
  /** The feature, as the skip reason names it, such as `organization switcher`. */
  readonly feature: string;
  /** The oldest version that has the feature, inclusive. */
  readonly minVersion?: string | undefined;
  /** The first version that no longer has the behaviour that the test checks, exclusive. */
  readonly beforeVersion?: string | undefined;
}

/**
 * Reads the version that a frontend serves in its `<meta name="version">` tag.
 *
 * @param frontend - A client whose base URL is the origin of the frontend.
 * @returns The version, such as `2.63.0`, or `undefined` when the page has no version tag, as before vc-frontend
 * 2.63.0.
 * @throws {HttpError} The frontend does not answer with a success status.
 */
export async function readFrontendVersion(frontend: HttpClient): Promise<string | undefined> {
  const page = (await frontend.get("/")).expectOk().text;
  return [...page.matchAll(META_TAG)].map(([tag]) => versionOf(tag)).find((version) => version !== undefined);
}

function versionOf(tag: string): string | undefined {
  const attributes = new Map(
    [...tag.matchAll(ATTRIBUTE)].map(([, name, ...values]) => [
      name?.toLowerCase(),
      values.find((value) => value !== undefined),
    ]),
  );
  const content = attributes.get("content")?.trim();
  return attributes.get("name")?.toLowerCase() === "version" && content !== undefined && content !== ""
    ? content
    : undefined;
}

/**
 * Returns why a frontend version does not meet a requirement.
 *
 * @param version - The version of the frontend, or `undefined` when it serves none, which counts as too old.
 * @param requirement - The feature and its range of versions.
 * @returns The reason, such as `frontend 2.62.0 is older than 2.63.0 (organization switcher)`, or `undefined` when the
 * requirement is met.
 * @throws {Error} A version is not in the form `major[.minor[.patch]][-suffix][+metadata]`.
 */
export function unmetFrontendReason(version: string | undefined, requirement: FrontendRequirement): string | undefined {
  const { feature, minVersion, beforeVersion } = requirement;
  if (version === undefined) {
    return minVersion === undefined
      ? undefined
      : `frontend serves no version, so it is older than ${minVersion} (${feature})`;
  }
  const reason = unmetVersionReason("frontend", version.replace(PRE_RELEASE, ""), { minVersion, beforeVersion });
  return reason === undefined ? undefined : `${reason} (${feature})`;
}
