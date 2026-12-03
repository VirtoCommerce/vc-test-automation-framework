---
"@virtocommerce/test-automation-framework": minor
---

Configurations: `parseConfiguration` reads a suite's variables from `.env`, or, for a suite with several
configurations, from a committed `configurations/<name>.json` and the secrets file `.env.<name>`, chosen by
`CONFIGURATION` in the shell or in `.env`; the secrets file wins over the configuration file and the shell over both.
A configuration file's objects and arrays, such as feature flags, reach the schema as JSON text, which the new
`jsonString(schema)` parses and checks. A configuration file that sets a secret or a variable the schema does not
declare is refused.
`configurationVariables` reads the same variables without validation, `configurationName` is the name rule, and
`envSchema` declares `CONFIGURATION` and `STAND_MODE`. The suite template reads its variables with
`parseConfiguration` and shows the configuration in the report, `init` ignores `.env.*` except `.env.example`, and
the agents' checks and `npx vc-qa-agents doctor` read the configuration file and secrets file of the run;
`doctor` names those files in its fixes and writes neither.
