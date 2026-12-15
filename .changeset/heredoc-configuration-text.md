---
"@virtocommerce/test-automation-framework": patch
---

The shared-stand guard of the QA agent kit reads a configuration only from a shell assignment (`CONFIGURATION=<name>`,
no space) or PowerShell's `$env:CONFIGURATION = <name>`, in any case, as a Windows process reads them. Code in a
command's text, such as `configuration === "eu"` in a heredoc, no longer counts as an unknown configuration that
blocks the command.
