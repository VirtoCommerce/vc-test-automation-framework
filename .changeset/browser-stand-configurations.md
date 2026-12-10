---
"@virtocommerce/test-automation-framework": patch
---

The QA agents' browser may open the stand of every configuration of the suite, not only the one the suite's `.env`
names: a command picks its configuration with `CONFIGURATION=<name>`, and a browser call names none, so an agent of a
run on another configuration was refused its own stand. Each configuration's origins are read as the suite reads them
(`configurations/<name>.json` under `.env.<name>`), and only the origins leave the check. `stand.mts` prints a first
line, `configuration:`, with the configuration it read and the suite's other configurations.
