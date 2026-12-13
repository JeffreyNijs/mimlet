---
'@mimlet/zod': patch
---

Require Zod 4.6.6 or newer in the Zod 4 line to avoid the affected versions in GHSA-mrhx-c7xc-m3w5. Update the Zod installation before upgrading the adapter.

Some generated JSON Schemas change shape with the newer Zod converter. If the schema fingerprint changes, Mimlet rejects old generator replays rather than returning a different result under the same identity. Keep the concrete counterexample, or reproduce it with the original lockfile.
