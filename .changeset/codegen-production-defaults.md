---
"@virtocommerce/test-automation-framework": patch
---

`npm run codegen` of a suite made with `npx vc-qa-agents init` stops at once when the platform serves no OpenAPI
document (404), as a platform with the Production defaults does, and names the settings that switch the schemas on:
`VirtoCommerce:Swagger:Enable=true` and `VirtoCommerce:GraphQLPlayground:Enable=true`. It no longer waits as for a
platform that is still starting. Generating types describes both settings.
