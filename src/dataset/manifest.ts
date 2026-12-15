import type { UrlPath } from "@/core";
import type { HttpMethod } from "@/http";
import type { ModuleRequirement } from "@/modules";

/**
 * A search that finds the stored copy of a record whose identifier the platform assigns, matched by one field.
 *
 * @remarks
 * The paths and the strings of the criteria can contain `${ENV:key}` and `${RECORD:field}` placeholders.
 */
export interface StoredIdLookup {
  /** The path of the search, such as `/api/shipping/search`. */
  readonly searchPath: UrlPath;
  /** The criteria of the search. */
  readonly criteria: Readonly<Record<string, unknown>>;
  /**
   * The field that a stored record shares with the dataset record, such as `code`. When several stored records match,
   * the first one is used.
   */
  readonly match: string;
}

/**
 * A lookup on the platform that gives a field of a record a value that only the platform knows, such as the identifier
 * that it assigned to a product an earlier collection of the run created.
 *
 * @remarks
 * The lookup sends `GET path`, or `POST path` with `body` when there is one. The candidates are the list at `list` in
 * the answer, or, without `list`, the answer itself: a list, or one entity. An empty body, `null` and, for a `GET`, a
 * 404 status mean no candidate; a 404 status of a `POST` search fails, because it means an unknown path. The candidates that `where` keeps must be exactly one, and the value is read from it at `value`.
 *
 * The path, the strings of the body and the values of `where` can contain `${ENV:key}` and `${RECORD:field}`
 * placeholders. `list`, `value` and the fields of `where` are paths of fields separated by dots, such as `store.id`.
 */
export interface FieldLookup {
  /**
   * The path of the lookup, such as `/api/catalog/${ENV:CATALOG_ID}/products-by-codes`. It should read the database,
   * not the search index, which does not hold yet what the run has just created.
   */
  readonly path: UrlPath;
  /**
   * The body of a search, sent with `POST`: an object, such as search criteria, or an array, such as the codes to
   * find. Without it, the lookup is a `GET`.
   */
  readonly body?: Readonly<Record<string, unknown>> | readonly unknown[] | undefined;
  /** The path of the list of candidates in the answer, such as `results`. */
  readonly list?: string | undefined;
  /**
   * The values that a candidate must have, by field, such as `{ code: "${RECORD:sku}" }`. Values are compared as text.
   * Without it, every candidate is kept.
   */
  readonly where?: Readonly<Record<string, string>> | undefined;
  /** The path of the value in the candidate found, such as `id`. */
  readonly value: string;
}

/**
 * Describes how the records of one collection are sent to the platform.
 *
 * @remarks
 * Paths can contain `${ENV:key}` placeholders, filled from the placeholder values of the seed run. `findPath`,
 * `storedIdFrom`, `fieldsFrom` and, for collections sent one record at a time, `path` and `ifMatchPath` can also
 * contain `${RECORD:field}` placeholders, filled from the record. Every value in a path is URL-encoded.
 */
export interface CollectionSpec {
  /** The module, with its range of versions, that the collection needs. Without it, the collection is skipped. */
  readonly module: ModuleRequirement;
  /** The method of the seed request. */
  readonly method: HttpMethod;
  /** The path of the seed request, such as `/api/catalog/catalogs`. */
  readonly path: UrlPath;
  /** Whether to send one request for each record (`each`) or one request with every record (`all`). */
  readonly send: "each" | "all";
  /** The field, or the fields, that name a record without an identifier in logs and errors. */
  readonly key?: string | readonly string[] | undefined;
  /**
   * The path that finds a stored record. A record that the platform already stores is left as it is, so changes to it
   * in the dataset are not sent. A 404 status, an empty body, `null` and an empty array mean that the record is not
   * stored. Without it, every record is sent again, and the seed request replaces the stored one.
   */
  readonly findPath?: UrlPath | undefined;
  /**
   * The path whose `ETag` the seed request sends as `If-Match`, for endpoints that refuse a write without the current
   * version. It is read right before each request. When the path is not found (404) or its response has no `ETag`,
   * none is sent.
   */
  readonly ifMatchPath?: UrlPath | undefined;
  /**
   * A search that finds the stored copy of a record whose identifier the platform assigns, so the record is sent with
   * that identifier and replaces the stored copy instead of adding another.
   */
  readonly storedIdFrom?: StoredIdLookup | undefined;
  /**
   * Lookups that fill fields of each record before anything else is sent for it, by field, such as the `productId` of
   * a record that names its product by its code. The lookups run in this order, and each one sees the fields filled
   * before it. A looked-up value replaces the field of the record, and `findPath`, `storedIdFrom` and the seed request
   * see the record with it. A lookup that finds no candidate or more than one fails the run.
   */
  readonly fieldsFrom?: Readonly<Record<string, FieldLookup>> | undefined;
  /**
   * The field that references a parent record in the same collection, for collections sent one record at a time.
   * Parents are sent before their children.
   */
  readonly parentField?: string | undefined;
}

/**
 * The collections of a dataset in seed order, and how each one is sent. The records of a collection are the JSON files
 * in its directory, which is named after the collection in kebab case, such as `product-inventories` for
 * `productInventories`.
 */
export type Manifest = Readonly<Record<string, CollectionSpec>>;

/** The name of a collection of a manifest. */
export type CollectionName<TManifest extends Manifest> = Extract<keyof TManifest, string>;

/**
 * Returns the directory of a collection: its name in kebab case.
 *
 * @param name - The name of the collection, such as `productInventories`.
 * @returns The directory, such as `product-inventories`.
 */
export function collectionDirectory(name: string): string {
  return name.replace(/[A-Z]/g, (letter: string) => `-${letter.toLowerCase()}`);
}
