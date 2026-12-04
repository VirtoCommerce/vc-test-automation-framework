---
"@virtocommerce/test-automation-framework": patch
---

Fixes from a code review. The shared-stand hook counts the stand as shared when it cannot read the run's variables,
reads the stand mode of a configuration that a command names, refuses `prove-fails` there, and lets a test run through
only for a `--list` that is no option's value; `prove-fails` itself refuses a shared stand. The `.claude/settings.json`
that `init` creates denies reading `.env`, `.env.*` and `.qa/*.local.env`. `doctor`, the agents' checks and the
template's `check-platform` read configurations as the suite does: a suite with configurations must name one, and a
blank secret, a `null` value or a broken configuration file is reported instead of passing silently. `doctor` masks
`*_KEY` values. `readFrontendVersion` reads the version tag whatever the order of its attributes, and
`SecretMaskingReporter` no longer follows symbolic links.
