---
"@virtocommerce/test-automation-framework": minor
---

What every test suite copied now comes from the framework. `core` exports `requireFields`, `requireDefined`,
`WithRequired` and `uniqueId`; `fixtures` exports `createUndoList`, the removal list behind a suite's `arrange`.
`defaultFixtures` has the `user` option and the `api` fixture, a client that acts as `user`, and `graphql` now acts as
`user` too (anonymous by default, as before).
