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

Read first: skill `vc-framework-rules` ("Data, `arrange` and Cleanup", "Failing Loudly"; its three rules for seeded
data are not repeated here and hold for every record this skill adds), then `vc-project-facts`: the dataset directory
is `layout.layers.seedData`, the seed command `commands.seed`. Where the repository's `CLAUDE.md` or README describes
its dataset (layers, the endpoints that feed it, the steps after a seed), that description wins over the defaults
below.

## Step 1: Decide the Source

Each precondition gets exactly one source. The planner writes it in `## Preconditions`; the implementer reads it there.

| Source | When | What the test does |
|---|---|---|
| `seeded <collection>/<file>` | Master data that tests only read and that stays as seeded: a catalog, a product, a store, an organization and its addresses, a price list | Reads it from the dataset by id or by the source's own key, and checks the fields it relies on |
| `seeded new <collection>` | The same, but no record holds it yet | As above, once the record is added (Steps 3 to 5) |
| `arrange` | Data the test changes, or that must be new for each test: a customer, a cart, a list, a user it locks | Creates it through `arrange`, which removes it after the test |
| `before the step` | State the stand can change on its own between the seed and the test: a stock that orders consume, a date that expires, a value an integration or a job overwrites, a flag another run flips | Sets or creates it right before the step that needs it, and asserts it before acting on it |
| `by the act` | A record the code under test creates | Registers its removal with the `…Later` method of `arrange` |

- Choose `seeded` only when nothing but the seed writes the data on the stand. When an integration, a job, a
  migration or other tests write it too, the source is `before the step`, or `arrange` when the test owns it.
- A test never changes a seeded record. When it must, the precondition is `arrange` or `before the step`.
- Even seeded data is checked by the test that relies on it ("Failing Loudly": a test checks the state it relies
  on). The seed is the starting point, the check is the guarantee.
- Every `seeded` line names, after `differs:`, the values that tell right from wrong (Step 5).

## Step 2: Reuse What Exists

- Search the dataset directory for a record that already holds the precondition: by the collection, then by the field
  values the case needs. Reuse it when it holds both the role and the distinguishing pair the case needs.
- Never change a field of an existing record that another test relies on: search the specs and the support code for
  its id or key first. Add a record instead.
- Read records in tests the way the suite does (a lookup by id from the dataset fixture, or by the source's own key,
  such as an outer id or a SKU). Never copy a value of a record into a spec; read it from the record.

## Step 3: Add What Is Missing

- **A collection** the manifest does not have: add it in seed order, after every collection its records refer to
  (the catalog before its products, an organization before its members, a store before what it offers). Give it:
  - the module that owns the endpoint, from the suite's module list, so a stand without the module skips the
    collection and the tests that need it for the same reason;
  - the method and path the real source writes through (Step 4), and `send: "each"` or `"all"` as that endpoint takes
    one record or a batch;
  - a `key` (one field or several) that names a record in logs when it has no `id`;
  - a way to seed twice without duplicates: `findPath` when a record keeps the id the dataset gives it,
    `storedIdFrom` when the platform assigns the id and the record is found by another field, or an endpoint that
    upserts by the source's own key. Seed twice to prove it (Step 7);
  - `parentField` when records of the collection refer to each other, so parents are sent first;
  - a finisher when the records need work the endpoint does not do (a status, a password, a relation), run right
    after the collection.
- **A record**: one JSON file per record in the collection's directory (its name in kebab case), named after the role
  the record plays (`limit-below-stock.json`, `address-weekly-delivery.json`), never after a test or a case id. A
  numeric prefix orders files when the order matters.
- **No identifier the platform assigns.** A record carries the id the dataset gives it or the source's own key. A
  value that depends on the stand (the store, a URL) or on the day (a delivery date, a validity window) is an
  `${ENV:key}` placeholder, filled by the seed run; a computed value is computed by the suite's dataset code, never
  written as a fixed date that expires.

## Step 4: Shape It Like the Source

- Find how the real source fills the stands with this data: the integration feed, the import, the endpoint and its
  payload. The reference is a sample of that source or the feature's documentation.
- Copy the field names, the formats (dates, numbers, codes, identifiers) and the values the source sends. A field
  neither the sample nor the documentation shows is left out.
- Write the reference (the sample, the document, the date you read it) into the knowledge snapshot (`knowledgeDir`),
  next to what you learned about the endpoint (how it upserts, what it ignores, what it answers for an unknown id).

## Step 5: Values That Tell Right from Wrong

For each case that reads the record, write one line: *if the implementation got X wrong, the test fails because
A ≠ B*. Seed the pair that makes the line true:

- two records whose values must not be confused (two addresses with different delivery schedules, two prices for two customers);
- a limit below the available quantity, a minimum above the step, a date inside the window and one outside it;
- a specific value different from the default or base one it overrides.

Equal values on both sides of a distinction under test are a data defect: fix the data, not the assertion. The line
goes into the contract's `differs:` part and into the record file's name or the knowledge snapshot, never into a
comment in a spec.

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
2. Run the seed a second time: it adds nothing and fails on nothing.
3. Run the suite's dataset unit tests when it has them (the `unit` key of `commands.test`).
4. Run the specs that read the records. Each checks the precondition before the assertion that depends on it.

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
  `npm run test:vc:unit` checks the dataset's integrity.
