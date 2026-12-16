---
"@virtocommerce/test-automation-framework": patch
---

A later approved amendment can make a case not buildable yet buildable again. Until now the contract check counted
every approved amendment's `Not buildable: <case id>: <reason>` line for good, so a case made not buildable for a stand
that later could hold it stayed on the list the judge and the reviewer read, and its running test could be counted as
wrongly un-fixme'd. An amendment's `Buildable again: <case id>` line, one case per line, now lifts a case of
`## Not buildable yet` or of an earlier approved amendment's `Not buildable:` line once that amendment is approved. The
lines count in the order written, so an amendment after it may make the case not buildable again, and a lifted case may
then be a platform defect. The check refuses a `Buildable again:` line that names no single case, a case not in
`## Cases`, a case that is not buildable yet only later or never, or a case its own amendment adds. `contractReferences`
and so the judge's verdict check leave a lifted case out of the cases not buildable yet; `vc-plan-implementation`,
the contract template, `vc-framework-rules`, the expert's criteria and the QA agents guide describe the line.
