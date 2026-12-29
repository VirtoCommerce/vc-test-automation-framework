import type { UrlPath } from "@virtocommerce/test-automation-framework/core";

/** The endpoints of Site Builder that a store's designs are changed, published and served with. */
export const THEME_PATHS = {
  catalog: "/api/site-builder/catalog",
  designs: "/api/site-builder/theme/designs",
  design: "/api/site-builder/theme/design",
  choice: "/api/site-builder/theme/design/choice",
  restore: "/api/site-builder/theme/design/restore",
  reset: "/api/site-builder/theme/design/reset",
  builtCss: "/api/site-builder/theme/design/css",
  sources: "/api/site-builder/theme/design/sources",
  publishedCss: "/api/site-builder/theme/css",
  publish: "/api/site-builder/theme/publish",
} as const satisfies Readonly<Record<string, UrlPath>>;

/** The built-in design that new designs of the tests start from. */
export const BASE_DESIGN = "soft";

/** Another built-in design of the frontend that {@link newThemeCatalog} describes. */
export const OTHER_BUILT_IN_DESIGN = "classic";

/** The colour of a design that is made from the example of {@link newThemeCatalog}. */
export const EXAMPLE_COLOR = "#112233";

const FRONTEND_VERSION = "2.67.0";

/** The files of a design, by their path in its folder. */
export type DesignFiles = Readonly<Record<string, string>>;

/** What the CSS of a design was built from and with. */
export interface DesignBuild {
  readonly sourcesHash: string;
  readonly builtWith: string;
  readonly cssHash: string;
}

/**
 * A design of a store with its sources, as Site Builder returns it. The designs are not in the generated REST types
 * yet, because no released Site Builder has them; replace these types with the generated ones once CI's platform does.
 */
export interface ThemeDesign {
  /** The technical name, such as `sb-acme`; `null` when the store has no such design. */
  readonly name: string | null;
  readonly title: string | null;
  readonly base: string | null;
  /** The design the store shows once its drafts are published. */
  readonly choice: string | null;
  readonly files: DesignFiles;
  /** The version of the sources, which a change names as the one it replaces. */
  readonly sourcesHash: string | null;
  readonly build: DesignBuild | null;
  /** Whether the CSS is missing or was built from other sources. */
  readonly stale: boolean;
  readonly isLive: boolean;
}

/** A design in the list of a store. */
export interface ThemeDesignSummary {
  readonly name: string;
  readonly title: string | null;
  readonly status: "new" | "changed" | "published" | "deleted" | "broken";
}

/** The designs of a store and the one that it shows. */
export interface ThemeDesignList {
  readonly choice: {
    /** The design the store shows once its drafts are published. */
    readonly draft: string | null;
    /** The design the store shows now. */
    readonly live: string | null;
  };
  readonly builtIns: readonly { readonly name: string }[];
  readonly designs: readonly ThemeDesignSummary[];
}

/** Why Site Builder refused a request about a design. */
export interface ThemeDesignRefusal {
  readonly error: string;
  readonly errors?: readonly string[];
}

/** The CSS of a design, as the preview of the frontend sends it to Site Builder. */
export interface DesignCssDraft {
  readonly name: string;
  readonly css: string;
  readonly sourcesHash: string;
  readonly builtWith: string;
}

/**
 * Returns the catalog that a frontend uploads for a store, with two built-in designs and an example to start a design
 * from.
 *
 * @returns The catalog.
 */
export function newThemeCatalog(): object {
  return {
    sections: {},
    blocks: {},
    shared: {},
    theme: {
      frontendVersion: FRONTEND_VERSION,
      designs: [OTHER_BUILT_IN_DESIGN, BASE_DESIGN],
      examples: { [BASE_DESIGN]: designFiles("sb-example", EXAMPLE_COLOR) },
    },
  };
}

/**
 * Returns the smallest set of files that makes a design: its light and dark presets and its style sheet.
 *
 * @param name - The technical name of the design.
 * @param color - The text colour of the design.
 * @returns The files.
 */
export function designFiles(name: string, color: string): DesignFiles {
  return {
    [`assets/presets/${name}.json`]: JSON.stringify({ primary: color }),
    [`assets/presets/${name}.dark.json`]: JSON.stringify({ primary: color }),
    [`designs/${name}/index.scss`]: `html[data-design="${name}"] { color: ${color}; }`,
  };
}

/**
 * Returns the CSS that the frontend builds from {@link designFiles}.
 *
 * @param name - The technical name of the design.
 * @param color - The text colour of the design.
 * @returns The CSS.
 */
export function designCss(name: string, color: string): string {
  return `@layer theme { html[data-design="${name}"] { color: ${color}; } }`;
}

/**
 * Returns the CSS of a design to save, as built from given sources by the frontend of {@link newThemeCatalog}.
 *
 * @param name - The technical name of the design.
 * @param sourcesHash - The version of the sources that the CSS was built from.
 * @param css - The CSS.
 * @returns The request.
 */
export function newDesignCss(name: string, sourcesHash: string, css: string): DesignCssDraft {
  return { name, css, sourcesHash, builtWith: FRONTEND_VERSION };
}
