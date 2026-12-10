---
"@virtocommerce/test-automation-framework": patch
---

The kit no longer assumes Azure DevOps. A new optional fact, `codeHost` (`kind`: `github` or `azure-repos`, and the
`routes` to read a pull request by), declares where the pull requests live. The planner's hook allows a host's commands
only for what the facts declare with the `cli` route: `gh pr view|diff|list` for a `github` code host; `az repos`
reads, now with `az repos pr list|show`, for `azure-repos`; `az boards work-item show` for an `azure-boards` tracker;
and `az devops invoke` (GET) for either Azure DevOps service. A host's MCP tools that read are allowed when
`codeHost.routes` holds `mcp`. `vc-read-change` takes its routes from `codeHost` instead of `tracker`. A project that
read Azure DevOps over `cli` without declaring it adds `codeHost` or an `azure-boards` tracker with the `cli` route.
