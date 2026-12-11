---
"@virtocommerce/test-automation-framework": minor
---

A manifest collection can fill fields of its records with values found on the platform during the seed run, with
`fieldsFrom`: by field, a `GET`, or a `POST` search whose body is an object or an array (such as the codes for
`products-by-codes`), with `${ENV:…}` and `${RECORD:…}` placeholders, where the
candidates are in the answer, the values a candidate must have, and where its value is. A record that needs the id the
platform assigned to an entity an earlier collection created, known to the record only by its code or outer id, no
longer needs a finisher. A lookup that finds no candidate or more than one fails the seed, naming the collection, the
record and the lookup. Existing manifests work unchanged. The `vc-create-dataset` skill prefers `fieldsFrom` to a
finisher for such values.
