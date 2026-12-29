import type { WithRequired } from "@virtocommerce/test-automation-framework/core";
import type { DesignBuild, ThemeDesign, ThemeDesignList } from "../builders/theme-design.ts";
import type { ArrangeContext } from "./context.ts";
import type { PlatformArrange } from "./platform.ts";

import { createHash } from "node:crypto";

import { requireFields, uniqueId } from "@virtocommerce/test-automation-framework/core";

import {
  BASE_DESIGN,
  designCss,
  EXAMPLE_COLOR,
  newDesignCss,
  newThemeCatalog,
  THEME_PATHS,
} from "../builders/theme-design.ts";

/** A design as Site Builder saved it. */
export type ArrangedDesign = WithRequired<ThemeDesign, "theme" | "title" | "sourcesHash">;

/** A design with the CSS that was built from its sources. */
export interface BuiltDesign extends ArrangedDesign {
  readonly css: string;
  readonly build: DesignBuild;
}

/** A store whose frontend sent Site Builder its schema catalog. */
export interface DesignStore {
  readonly id: string;
  /** The version of the catalog, which a publication names as the one the drafts are checked against. */
  readonly catalogHash: string;
}

/** Arranges the designs of a store in Site Builder. */
export interface ThemeDesignsArrange {
  /** The theme of the store under test, such as `default`. */
  storeTheme(): Promise<string>;
  /**
   * After the test, gives the store under test back its choice of design, or `classic` when it had none, deletes the
   * designs that the test added, such as ones the code under test creates, and publishes the theme.
   */
  restoreStoreLater(): Promise<void>;
  /**
   * Creates a design in the store under test, whose frontend the test opens, without choosing it for the store, and
   * restores the store as {@link ThemeDesignsArrange#restoreStoreLater} does.
   */
  storeDesign(): Promise<ArrangedDesign>;
  /**
   * Creates a store without designs of its own, whose frontend offers the example of `newThemeCatalog`, and deletes
   * the store and its design files after the test. The designs of a store are shared by all its users, so each test has its own store.
   */
  store(): Promise<DesignStore>;
  /** Creates a design from the example, which the store shows once it is published. It has no CSS yet. */
  design(storeId: string, title?: string): Promise<ArrangedDesign>;
  /** Creates a design as {@link ThemeDesignsArrange#design} does, and saves its CSS. */
  builtDesign(storeId: string, title?: string): Promise<BuiltDesign>;
  /** Creates a design as {@link ThemeDesignsArrange#builtDesign} does, and publishes it. */
  publishedDesign(store: DesignStore, title?: string): Promise<BuiltDesign>;
}

const TITLE = "Acme spring";
/** Site Builder keeps the designs in the content storage, where they outlive the store. */
const FILES_PATH = "/api/content/sitebuilder";
const THEME_FOLDER = "/default";
/** What a store without a choice shows; Site Builder does not take "none" back. */
const DEFAULT_DESIGN = "classic";

/**
 * Returns the theme design methods of `arrange`.
 *
 * @param context - What the methods create data with.
 * @param platform - Creates the stores of the designs.
 * @returns The methods.
 */
export function themeDesignsArrange(
  { admin, store: storeUnderTest, later }: ArrangeContext,
  platform: PlatformArrange,
): ThemeDesignsArrange {
  const query = { storeId: storeUnderTest.id };
  let restoring = false;

  async function list(): Promise<ThemeDesignList> {
    return (await (await admin()).get(THEME_PATHS.designs, { query })).expectOk().json<ThemeDesignList>();
  }

  async function restore(before: ThemeDesignList): Promise<void> {
    const client = await admin();
    const known = new Set(before.designs.map((design) => design.name));
    const now = await list();
    const added = now.designs.filter((design) => !known.has(design.name));
    if (added.length === 0 && now.choice.draft === before.choice.draft) {
      return;
    }
    if (now.choice.draft !== before.choice.draft) {
      const json = { name: before.choice.draft ?? DEFAULT_DESIGN };
      (await client.put(THEME_PATHS.choice, { query, json })).expectOk();
    }
    for (const { name } of added.filter((design) => design.status !== "deleted")) {
      const target = { ...query, theme: name };
      const { sourcesHash } = (await client.get(THEME_PATHS.sources, { query: target })).expectOk().json<ThemeDesign>();
      (await client.delete(THEME_PATHS.design, { query: { ...target, baseHash: sourcesHash ?? "" } })).expectOk();
    }
    const catalog = await client.get(THEME_PATHS.catalog, { query });
    if (catalog.status === 404) {
      return;
    }
    const catalogHash = createHash("sha256").update(catalog.expectOk().text).digest("hex");
    (await client.post(THEME_PATHS.publish, { query: { ...query, catalogHash } })).expectOk();
  }

  async function restoreStoreLater(): Promise<void> {
    if (restoring) {
      return;
    }
    const before = await list();
    restoring = true;
    later("restore the designs of the store theme", () => restore(before));
  }

  async function storeTheme(): Promise<string> {
    const response = await (await admin()).get(`/api/stores/${encodeURIComponent(storeUnderTest.id)}`);
    const { dynamicProperties } = response.expectOk().json<{
      dynamicProperties?: { name?: string; values?: { value?: unknown }[] }[];
    }>();
    const value = dynamicProperties?.find((property) => property.name === "DefaultThemeName")?.values?.[0]?.value;
    return typeof value === "string" && value !== "" ? value : "default";
  }

  async function storeDesign(): Promise<ArrangedDesign> {
    await restoreStoreLater();
    const title = uniqueId("e2e-design");
    const json = { base: BASE_DESIGN, title, keepChoice: true };
    const created = (await (await admin()).post(THEME_PATHS.design, { query, json })).expectOk().json<ThemeDesign>();
    return requireFields(created, ["theme", "title", "sourcesHash"], `The design ${title}`);
  }

  async function store(): Promise<DesignStore> {
    const { id } = await platform.store();
    const { hash } = (
      await (await admin()).put(THEME_PATHS.catalog, { query: { storeId: id }, json: newThemeCatalog() })
    )
      .expectOk()
      .json<{ hash: string }>();
    later(`delete the Site Builder files of ${id}`, async () =>
      (await (await admin()).delete(`${FILES_PATH}/${id}`, { query: { urls: [THEME_FOLDER] } })).expectOk(),
    );
    return { id, catalogHash: hash };
  }

  async function design(storeId: string, title = TITLE): Promise<ArrangedDesign> {
    const json = { base: BASE_DESIGN, title };
    const created = (await (await admin()).post(THEME_PATHS.design, { query: { storeId }, json }))
      .expectOk()
      .json<ThemeDesign>();
    return requireFields(created, ["theme", "title", "sourcesHash"], `The design ${title}`);
  }

  async function builtDesign(storeId: string, title = TITLE): Promise<BuiltDesign> {
    const created = await design(storeId, title);
    const css = designCss(created.theme, EXAMPLE_COLOR);
    const json = newDesignCss(created.theme, created.sourcesHash, css);
    const build = (await (await admin()).put(THEME_PATHS.css, { query: { storeId }, json }))
      .expectOk()
      .json<DesignBuild>();
    return { ...created, css, build, stale: false };
  }

  async function publishedDesign({ id, catalogHash }: DesignStore, title = TITLE): Promise<BuiltDesign> {
    const built = await builtDesign(id, title);
    (await (await admin()).post(THEME_PATHS.publish, { query: { storeId: id, catalogHash } })).expectOk();
    return { ...built, isLive: true };
  }

  return { storeTheme, restoreStoreLater, storeDesign, store, design, builtDesign, publishedDesign };
}
