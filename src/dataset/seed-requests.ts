import type { CollectionSpec, FieldLookup } from "./manifest.ts";
import type { PlaceholderSources, PlaceholderValues } from "./placeholders.ts";

import { envSource, fillPlaceholders, hasPlaceholder, jsonStringContent } from "./placeholders.ts";

/** A dataset record with the label that names it in logs and errors. */
export interface LabeledRecord {
  /** The record. */
  readonly record: object;
  /** The label, such as `record "catalog-b2b"` or `record #3`. */
  readonly label: string;
}

/** A seed request with its placeholders filled in. */
export interface SeedRequest {
  /** The path of the request. */
  readonly path: string;
  /** The path whose `ETag` is sent as `If-Match`, or `undefined` when none is sent. */
  readonly ifMatchPath: string | undefined;
  /** The body: a record, or the records of a collection sent in one request. */
  readonly body: unknown;
}

/** A search for the stored copy of a record, with its placeholders filled in. */
export interface StoredIdSearch {
  /** The path of the search. */
  readonly path: string;
  /** The criteria of the search. */
  readonly criteria: unknown;
  /** The field that a stored record shares with the dataset record. */
  readonly match: string;
}

/** A lookup of a field of a record, with its placeholders filled in. */
export interface FieldSearch {
  /** The field of the record that the lookup fills. */
  readonly field: string;
  /** The method of the lookup: `POST` with a body, `GET` without. */
  readonly method: "GET" | "POST";
  /** The path of the lookup. */
  readonly path: string;
  /** The body of a search, or `undefined` for a `GET`. */
  readonly body: unknown;
  /** The path of the list of candidates in the answer, or `undefined` for the answer itself. */
  readonly list: string | undefined;
  /** The values that a candidate must have, each with the path of its field. */
  readonly where: readonly (readonly [string, string])[];
  /** The path of the value in the candidate found. */
  readonly value: string;
}

/**
 * Fills the placeholders of a path, URL-encoded: `${ENV:key}` placeholders from the placeholder values of the run and,
 * when a record is given, `${RECORD:field}` placeholders from the record.
 *
 * @param template - The path with placeholders.
 * @param record - The record, or `undefined` for a path without record placeholders.
 * @returns The path with every placeholder filled in.
 * @throws {Error} A placeholder has no value.
 */
export type PathResolver = (template: string, record?: object) => string;

/**
 * Returns the {@link PathResolver} of a seed run.
 *
 * @param values - The values of the `${ENV:key}` placeholders.
 * @returns The resolver.
 */
export function pathResolver(values: PlaceholderValues): PathResolver {
  return function resolve(template: string, record?: object): string {
    return fillPlaceholders(template, sourcesOf(values, record), encodeURIComponent);
  };
}

/**
 * Ensures that a manifest entry can be seeded: no field name in its `fieldsFrom` is empty, and a collection sent in
 * one request has no `parentField` and no `${RECORD:field}` placeholders in its `path` and `ifMatchPath`.
 *
 * @param name - The name of the collection.
 * @param spec - The manifest entry of the collection.
 * @throws {Error} The entry cannot be seeded. The message names the collection.
 */
export function checkSpec(name: string, spec: CollectionSpec): void {
  for (const [field, lookup] of Object.entries(spec.fieldsFrom ?? {})) {
    const paths = [field, lookup.value, lookup.list ?? "list", ...Object.keys(lookup.where ?? {})];
    if (paths.some((path) => path.split(".").includes(""))) {
      throw new Error(`The collection ${name} has a lookup of "${field}" with an empty field name`);
    }
  }
  if (spec.send !== "all") {
    return;
  }
  if (spec.parentField !== undefined) {
    throw new Error(`The collection ${name} is sent in one request, so it cannot have a parentField`);
  }
  for (const path of [spec.path, spec.ifMatchPath]) {
    if (path !== undefined && hasPlaceholder(path, "RECORD")) {
      throw new Error(`The collection ${name} is sent in one request, so ${path} cannot have record placeholders`);
    }
  }
}

/**
 * Labels the records of a collection in file order: by `id`, by the `key` of the collection when the record has every
 * key field, or by position.
 *
 * @param spec - The manifest entry of the collection.
 * @param records - The records, in file order.
 * @returns The labeled records, in the same order.
 */
export function labeled(spec: CollectionSpec, records: readonly object[]): LabeledRecord[] {
  return records.map((record, index) => ({ record, label: labelOf(spec, record, index) }));
}

/**
 * Returns a seed request.
 *
 * @param spec - The manifest entry of the collection.
 * @param resolve - The path resolver of the run.
 * @param body - The body: one record, or the records of a collection sent in one request.
 * @param record - The record whose fields fill the `${RECORD:field}` placeholders, or `undefined` for a collection sent
 * in one request.
 * @returns The request.
 * @throws {Error} A placeholder has no value.
 */
export function requestOf(spec: CollectionSpec, resolve: PathResolver, body: unknown, record?: object): SeedRequest {
  return {
    path: resolve(spec.path, record),
    ifMatchPath: spec.ifMatchPath === undefined ? undefined : resolve(spec.ifMatchPath, record),
    body,
  };
}

/**
 * Returns the search for the stored copy of a record whose identifier the platform assigns.
 *
 * @param spec - The manifest entry of the collection.
 * @param record - The record.
 * @param values - The values of the `${ENV:key}` placeholders.
 * @returns The search with its placeholders filled in, or `undefined` when the collection has no `storedIdFrom`.
 * @throws {Error} A placeholder has no value.
 */
export function storedIdSearchOf(
  spec: CollectionSpec,
  record: object,
  values: PlaceholderValues,
): StoredIdSearch | undefined {
  const lookup = spec.storedIdFrom;
  if (lookup === undefined) {
    return undefined;
  }
  const sources = sourcesOf(values, record);
  return {
    path: fillPlaceholders(lookup.searchPath, sources, encodeURIComponent),
    criteria: JSON.parse(fillPlaceholders(JSON.stringify(lookup.criteria), sources, jsonStringContent)),
    match: lookup.match,
  };
}

/**
 * Returns a lookup of a field of a record, with its placeholders filled from the record and the placeholder values.
 *
 * @param field - The field that the lookup fills.
 * @param lookup - The lookup, from the `fieldsFrom` of the collection.
 * @param record - The record, with the fields that earlier lookups filled.
 * @param values - The values of the `${ENV:key}` placeholders.
 * @returns The lookup with its placeholders filled in.
 * @throws {Error} A placeholder has no value.
 */
export function fieldSearchOf(
  field: string,
  lookup: FieldLookup,
  record: object,
  values: PlaceholderValues,
): FieldSearch {
  const sources = sourcesOf(values, record);
  const body = lookup.body;
  return {
    field,
    method: body === undefined ? "GET" : "POST",
    path: fillPlaceholders(lookup.path, sources, encodeURIComponent),
    body:
      body === undefined ? undefined : JSON.parse(fillPlaceholders(JSON.stringify(body), sources, jsonStringContent)),
    list: lookup.list,
    where: Object.entries(lookup.where ?? {}).map(
      ([path, value]) => [path, fillPlaceholders(value, sources, String)] as const,
    ),
    value: lookup.value,
  };
}

/**
 * Picks the value of a field from the answer of its lookup.
 *
 * @param search - The lookup, with its placeholders filled in.
 * @param answer - The body of the answer, or `undefined` when there is none (empty, `null` or, for a `GET`, 404).
 * @returns The value at the `value` path of the one candidate that `where` keeps.
 * @throws {Error} The answer has no list at the `list` path, no candidate or more than one is kept, or the candidate
 * has no value. The message names the field and the lookup.
 */
export function lookedUpValue(search: FieldSearch, answer: unknown): unknown {
  const kept = candidatesOf(search, answer).filter((candidate) =>
    search.where.every(([path, wanted]) => textOf(valueAt(candidate, path)) === wanted),
  );
  if (kept.length !== 1) {
    const found = kept.length === 0 ? "nothing" : `${kept.length} candidates`;
    throw new Error(`The lookup of ${search.field} found ${found}: ${describeSearch(search)}`);
  }
  const value = valueAt(kept[0], search.value);
  if (value === undefined || value === null) {
    throw new Error(
      `The lookup of ${search.field} found a candidate without ${search.value}: ${describeSearch(search)}`,
    );
  }
  return value;
}

/**
 * Returns a field of a record.
 *
 * @param record - The record.
 * @param field - The name of the field.
 * @returns The value of the field, or `undefined` when the record has no such field.
 */
export function fieldOf(record: object, field: string): unknown {
  return Reflect.get(record, field);
}

/**
 * Orders records so that each parent comes before its children. Records keep their order otherwise, and a parent that
 * is not among the records does not hold back its children.
 *
 * @param records - The labeled records, in file order.
 * @param parentField - The field that holds the `id` of the parent.
 * @returns The records in seed order.
 * @throws {Error} Records reference each other as parents. The message lists the identifiers of the cycle.
 */
export function parentsFirst(records: readonly LabeledRecord[], parentField: string): LabeledRecord[] {
  const byId = new Map<string, LabeledRecord>();
  for (const entry of records) {
    const id = fieldOf(entry.record, "id");
    if (typeof id === "string") {
      byId.set(id, entry);
    }
  }
  const sorted: LabeledRecord[] = [];
  const visiting = new Set<LabeledRecord>();
  const done = new Set<LabeledRecord>();
  function visit(entry: LabeledRecord, chain: readonly string[]): void {
    if (done.has(entry)) {
      return;
    }
    const id = String(fieldOf(entry.record, "id"));
    if (visiting.has(entry)) {
      throw new Error(`The records reference each other as parents: ${[...chain, id].join(" → ")}`);
    }
    visiting.add(entry);
    const parentId = fieldOf(entry.record, parentField);
    const parent = typeof parentId === "string" ? byId.get(parentId) : undefined;
    if (parent !== undefined) {
      visit(parent, [...chain, id]);
    }
    visiting.delete(entry);
    done.add(entry);
    sorted.push(entry);
  }
  for (const entry of records) {
    visit(entry, []);
  }
  return sorted;
}

function labelOf({ key }: CollectionSpec, record: object, index: number): string {
  const id = fieldOf(record, "id");
  if (typeof id === "string") {
    return `record "${id}"`;
  }
  const values = (typeof key === "string" ? [key] : (key ?? [])).map((field) => fieldOf(record, field));
  if (values.length > 0 && values.every((value) => value !== undefined && value !== null)) {
    return `record "${values.map(String).join(" + ")}"`;
  }
  return `record #${index + 1}`;
}

function candidatesOf(search: FieldSearch, answer: unknown): readonly unknown[] {
  if (answer === undefined) {
    return [];
  }
  const list = search.list === undefined ? answer : valueAt(answer, search.list);
  if (list === undefined) {
    throw new Error(`The answer of the lookup of ${search.field} has no ${search.list}: ${describeSearch(search)}`);
  }
  if (list === null) {
    return [];
  }
  return Array.isArray(list) ? list : [list];
}

function valueAt(source: unknown, path: string): unknown {
  let value = source;
  for (const name of path.split(".")) {
    if (typeof value !== "object" || value === null) {
      return undefined;
    }
    value = Reflect.get(value, name);
  }
  return value;
}

function textOf(value: unknown): string | undefined {
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean"
    ? String(value)
    : undefined;
}

function describeSearch({ method, path, body, where }: FieldSearch): string {
  const sent = body === undefined ? "" : ` ${JSON.stringify(body)}`;
  const kept = where.map(([field, value]) => `${field} = "${value}"`).join(" and ");
  return `${method} ${path}${sent}${kept === "" ? "" : ` where ${kept}`}`;
}

function sourcesOf(values: PlaceholderValues, record: object | undefined): PlaceholderSources {
  const env = envSource(values);
  if (record === undefined) {
    return { ENV: env };
  }
  return {
    ENV: env,
    RECORD: function recordField(field: string): unknown {
      return fieldOf(record, field);
    },
  };
}
