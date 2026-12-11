---
name: vc-create-dataset
description: "Give each precondition of an approved contract its source (seeded, arrange, before the step, by the act), reuse dataset records that already hold it, add the collection, seed step and records that are missing in the real source's shape with values that tell right from wrong, place them in the right configuration layer, and seed and check them"
argument-hint: "<contract path>"
---

## Dataset

The dataset is the data the suite seeds before its tests run, described by a manifest of collections (see the
framework's dataset concept page, `docs/concepts/dataset.md` in the package). This skill turns the `## Preconditions`
of a contract into that data. The planner decides each precondition's source in the contract
(`vc-plan-implementation`); the implementer builds what the contract decided. A source that turns out wrong is an
amendment, never a silent change.

Read first, whoever runs this skill (an agent, or a session on its own that has not loaded them yet: load them with the
Skill tool before Step 1): skill `vc-framework-rules` ("Data, `arrange` and Cleanup", "Failing Loudly"; its three rules for seeded
data are not repeated here and hold for every record this skill adds), then `vc-project-facts`: the dataset directory
is `layout.layers.seedData`, the seed command `commands.seed`. Where the repository's `CLAUDE.md` or README describes
its dataset (layers, the endpoints that feed it, the steps after a seed), that description wins over the defaults
below.

## Step 1: Decide the Source

Each precondition gets exactly one source. The planner writes it in `## Preconditions`; the implementer reads it there.

| Source | When | What the test does |
|---|---|---|
| `seeded <collection>/<file>` | Master data that tests only read and that stays as seeded: a catalog, a product, a store, an organization and its addresses, a price list. The record in that file, as it is or extended with an entry no other test reads (Step 2) | Reads it from the dataset by id or by the source's own key, and checks the fields it relies on |
| `seeded new <collection>` | The same, but no record holds it yet | As above, once the record is added (Steps 3 to 5) |
| `arrange` | Data the test changes, or that must be new for each test: a customer, a cart, a list, a user it locks | Creates it through `arrange`, which removes it after the test |
| `before the step` | State the stand can change on its own between the seed and the test: a stock that orders consume, a date that expires, a value an integration or a job overwrites, a flag another run flips | Sets or creates it right before the step that needs it, and asserts it before acting on it |
| `by the act` | A record the code under test creates | Registers its removal with the `…Later` method of `arrange` |

`<collection>` is the collection's directory in the dataset, in kebab case as on disk (`organization-memberships`, `pricelists`),
never its manifest key (`organizationMemberships`); the contract check refuses any other form.

- Choose `seeded` only when nothing but the seed writes the data on the stand. When an integration, a job, a
  migration or other tests write it too, the source is `before the step`, or `arrange` when the test owns it.
- A test never changes a seeded record. When it must, the precondition is `arrange` or `before the step`.
- Even seeded data is checked by the test that relies on it ("Failing Loudly": a test checks the state it relies
  on). The seed is the starting point, the check is the guarantee. The line's need names the read that shows the
  data on the stand (the operation and the fields it returns). The check covers both sides of the `differs:` pair,
  the side a case does not expect too: a case that expects the base value passes when the record that overrides it
  is missing, so it proves nothing until the test has seen that record on the stand. When no read the suite has
  returns a field the check needs, that read (an operation, or a field added to a fragment) goes under
  `## Building blocks`, Add; never a check on another field instead.
- Every `seeded` line names, after `differs:`, the values that tell right from wrong (Step 5).
- The contract check verifies the line's shape, not that the file exists: the implementer confirms the path in Step 2
  and stops with an amendment when it is wrong.

## Step 2: Reuse What Exists

- Search the dataset directory for a record that already holds the precondition: by the collection, then by the field
  values the case needs. Reuse it when it holds both the role and the distinguishing pair the case needs.
- Never change a field of an existing record that another test relies on: search the specs and the support code for
  its id or key first. Add a record instead.
- **Extend or add.** A record that holds one entity's data (a product's prices, an organization's addresses) may be
  extended with an entry (a tier price, an address) when no spec, `arrange` method or support code reads that
  entity's entries as a whole (a count, "the first price", a total over them). Otherwise add a new entity with its
  own records. The record is sent whole, so an endpoint that replaces the entity's entries keeps the old ones.
- Read records in tests the way the suite does (a lookup by id from the dataset fixture, or by the source's own key,
  such as an outer id or a SKU). Never copy a value of a record into a spec; read it from the record.

## Step 3: Add What Is Missing

- **A collection** the manifest does not have: add it in seed order, after every collection its records refer to
  (the catalog before its products, an organization before its members, a store before what it offers). Give it:
  - the module that owns the endpoint, from the suite's module list, so a stand without the module skips the
    collection and the tests that need it for the same reason;
  - the method and path the real source writes through (Step 4), and `send: "each"` or `"all"` as that endpoint takes
    one record or a batch. Take the operation from the stand's schema in the knowledge snapshot
    (`schema-rest.txt` in `knowledgeDir`): an operation line ends with its request body type, and a
    `type <name> | <field>:<type> …` line lists the fields that type accepts. When the file is missing or older than
    the stand's last upgrade, run `node .claude/checks/introspect.mts rest`; when the stand answers it only to a
    signed-in user, read the type in the suite's generated REST types;
  - a `key` (one field or several) that names a record in logs when it has no `id`;
  - a way to seed twice without duplicates: `findPath` when a record keeps the id the dataset gives it,
    `storedIdFrom` when the platform assigns the id and the record is found by another field, or an endpoint that
    upserts by the source's own key. Seed twice to prove it (Step 7);
  - `parentField` when records of the collection refer to each other, so parents are sent first;
  - `fieldsFrom` when a record needs a value only the platform knows, such as the id it assigned to a product, a
    price list or an outlet that an earlier collection created: one lookup per field, by the entity's code or outer
    id, with a `where` on that exact key so a keyword search that also finds a near match cannot pick it. The seed
    fails when the lookup finds none or more than one. The lookup must read the database, not the search index:
    what the seed just created is not indexed yet (for products, `POST /api/catalog/{catalogId}/products-by-codes`
    with the codes as an array body, or `/api/catalog/listentries` with `type` in the `where`; never
    `/api/catalog/search/products`). A value only the lookup needs, such as the store's catalog, is an `${ENV:key}`
    placeholder, not a lookup of its own, because every looked-up field is sent with the record. Never a finisher
    for such a value: the manifest then shows every request the seed sends. When the seed creates the entity through
    an endpoint that takes the id, give the record its id in the dataset instead and reference it directly; a lookup
    is for ids the platform or an integration assigns;
  - a finisher only for work the records do not describe (a status, a password, publishing what was just seeded),
    run right after the collection.
- **A record**: one JSON file per record in the collection's directory (its name in kebab case), named after the role
  the record plays (`limit-below-stock.json`, `address-weekly-delivery.json`), never after a test or a case id. A
  collection that keeps one file per entity names the file after the entity, as its neighbours do; a new entity
  added for a role is named after that role. A numeric prefix orders files when the order matters.
- **No identifier the platform assigns.** A record carries the id the dataset gives it or the source's own key; an
  id the platform assigned to another entity is filled at seed time by `fieldsFrom`. A
  value that depends on the stand (the store, a URL) or on the day (a delivery date, a validity window) is an
  `${ENV:key}` placeholder, filled by the seed run; a computed value is computed by the suite's dataset code, never
  written as a fixed date that expires.

## Step 4: Shape It Like the Source

- Find how the real source fills the stands with this data: the integration feed, the import, the endpoint and its
  payload. The reference is a sample of that source or the feature's documentation.
- Copy the field names, the formats (dates, numbers, codes, identifiers) and the values the source sends. A field
  neither the sample nor the documentation shows is left out.
- The schema says what the endpoint accepts, never what the source sends: a field the body type lists but the sample
  does not show stays out of the record.
- Write one entry per collection into the knowledge snapshot (`knowledgeDir`): the reference (the sample or the
  document, and the day you read it), the endpoint's behaviour you saw (how it upserts, what it ignores, what it
  answers for an unknown id) and each record with the difference it carries.

## Step 5: Values That Tell Right from Wrong

For each case that reads the record, write one line: *if the implementation got X wrong, the test fails because
A ≠ B*. Seed the pair that makes the line true:

- two records whose values must not be confused (two addresses with different delivery schedules, two prices for two customers);
- a limit below the available quantity, a minimum above the step, a date inside the window and one outside it;
- a specific value different from the default or base one it overrides.

Equal values on both sides of a distinction under test are a data defect: fix the data, not the assertion.

- **The asserted field must be the one a wrong implementation changes.** Before writing the assertion, read the
  stand's answer once for both sides of the pair and find the field that carries the rule: a price can show as a list,
  a sale and a placed price, and only one of them changes with the quantity. An assertion on a field that a wrong
  implementation leaves as it is cannot fail. When the oracle does not say which field the rule governs, ask through
  an amendment.
- **Where the line lives.** In the contract's `differs:` part, and in the repository through the test: it reads both
  values from the dataset, checks that they differ before the assertion that relies on it, and its steps say which
  value is expected. Never in a comment in a spec.

## Step 6: Place It in the Right Layer

Only for a repository whose `CLAUDE.md` splits the dataset into layers (a shared layer and one per configuration of
the solution). Its `CLAUDE.md` names the layers, their order and their directories.

- A record every configuration needs with the same values goes to the shared layer.
- A record whose values differ between configurations, or that only one configuration's features use, goes to that
  configuration's layer.
- Layers seed in order and the later one wins for a record of the same key: a configuration's record overrides a
  shared one. Override only on purpose, and say so in the knowledge snapshot.
- The test declares what it needs of the stand with a `requirement` option, never a branch on the configuration
  (`vc-framework-rules`, "Where a Test Goes and Where It Runs"). A configuration whose layer lacks the data skips the
  test with that reason.
- Never copy a record into every configuration's layer instead of the shared one.

## Step 7: Seed and Check

1. Run `commands.seed`, then the repository's steps after a seed that its `CLAUDE.md` names (activation of what the
   seed created, a reindex, a cache reset). A collection the seed skips although it has records is a failure, not a
   skip.
2. Run the seed a second time: it fails on nothing and leaves one copy of each record. A collection with `findPath` or
   `storedIdFrom` reports its records as already stored; one without sends them again, so read one of its records on
   the stand and see it once.
3. Run the suite's dataset unit tests when it has them (the `unit` key of `commands.test`).
4. Run the specs that read the records. Each checks the precondition, both sides of its pair, before the assertion
   that depends on it.

Run these one after another, never two at once: they share the test runner's output directory.

A seed that fails in a collection the change does not touch is a stand finding: report it with its failing line, seed
the collections you touched alone where the suite can, and go on. Never change another collection's data to make the
seed pass.

A test that fails because a precondition is missing gets the record. A test that fails on its assertion is a finding,
never a reason to change a seeded value (`vc-framework-rules`).

## Example from the framework's own repository

The suite of the repository the package is developed in, as an example and not a rule; your repository's values come
from its facts, its `CLAUDE.md` and README, and its files.

- Dataset `virtocommerce/dataset/`: `manifest.ts` (`MANIFEST`), records in `data/<collection>/*.json`, finishers in
  `finishers.ts`, `${ENV:…}` values in `index.ts`. One layer; no configurations.
- Records are read as `dataset.products.get("<id>")` (worker fixture `dataset`); users and their credentials come from
  `@dataset/users.ts`.
- `npm run seed:vc` seeds, then indexing is started by hand (the seed turns the scheduled indexing off);
  `SEED_ONLY=<collection>,… npm run seed:vc` seeds only those collections; `npm run test:vc:unit` checks the
  dataset's integrity.
- REST types generated from the stand's schema: `virtocommerce/rest/generated/platform.ts` (`npm run codegen:vc`).
- `prices` has one file per product with all its prices, sent with `PUT`, which replaces the product's prices: a tier
  price is added as one more entry of that file.
