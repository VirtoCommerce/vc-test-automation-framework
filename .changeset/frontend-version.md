---
"@virtocommerce/test-automation-framework": minor
---

Frontend version requirements: the `frontendVersion` option of `defaultFixtures` skips a test, naming the feature,
where the frontend is outside a `FrontendRequirement`'s range of versions or serves no version. The version is
`FRONTEND_VERSION`, else the frontend's `<meta name="version">` tag, read once for each worker by `frontendVersionOf`
and only for a test that names a requirement. `readFrontendVersion`, `unmetFrontendReason` and the shared
`unmetVersionReason` are in `modules`, and `envSchema` declares `FRONTEND_BASE_URL` and `FRONTEND_VERSION` as optional.
