import type { WithRequired } from "@virtocommerce/test-automation-framework/core";
import type { DesignBuild, ThemeDesign } from "../builders/theme-design.ts";
import type { ArrangeContext } from "./context.ts";
import type { PlatformArrange } from "./platform.ts";

import { requireFields } from "@virtocommerce/test-automation-framework/core";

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

/**
 * Returns the theme design methods of `arrange`.
 *
 * @param context - What the methods create data with.
 * @param platform - Creates the stores of the designs.
 * @returns The methods.
 */
export function themeDesignsArrange({ admin, later }: ArrangeContext, platform: PlatformArrange): ThemeDesignsArrange {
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

  return { store, design, builtDesign, publishedDesign };
}
