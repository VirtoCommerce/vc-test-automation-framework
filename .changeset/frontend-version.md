---
"@virtocommerce/test-automation-framework": minor
---

Frontend version requirements: the `frontendFeatures` option of `defaultFixtures`, a record of `FrontendRequirement`s
as `modules` is, skips a test, naming each feature, where the frontend is outside a feature's range of versions or
serves no version. The version is `FRONTEND_VERSION`, else the frontend's `<meta name="version">` tag, read once for
each worker by `frontendVersionOf` and only for a test that names requirements. `readFrontendVersion`,
`unmetFrontendReason` and the shared `unmetVersionReason` are in `modules`, and `envSchema` declares
`FRONTEND_BASE_URL` and `FRONTEND_VERSION` as optional.
