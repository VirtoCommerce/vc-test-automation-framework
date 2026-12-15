---
"@virtocommerce/test-automation-framework": minor
---

Traces no longer keep typed passwords and credentials. The new `maskTraceArchive` masks a trace archive in place:
the registered secrets, and the credentials the trace itself shows (the value of a password field in a DOM snapshot,
and with it the `Fill` step; JSON and form fields such as `password`, `client_secret`, `access_token` and
`refresh_token`; `Authorization`, `Cookie` and `Set-Cookie` headers; long storage-state cookies). `SecretMaskingReporter`
masks trace archives too and takes the option `traces`, which masks each test's trace as the test ends;
`defaultReporters` lists such a reporter before the Allure reporter, so the report copies the masked trace. A secret
typed into a field that is not a password field, or created in a worker and sent in none of those fields, stays in
the trace. The e2e and UI-layer skills say to type passwords only into password fields.
