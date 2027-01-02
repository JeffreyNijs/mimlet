---
'@mimlet/core': patch
---

Document a known beta.10 type-level limitation: `setPath` may accept `undefined` for an optional leaf whose assignment type excludes it under `exactOptionalPropertyTypes`. Use `omitPath` to remove a property or a strict typed fluent setter for assignment. This pre-existing limitation remains open for stable release and does not change the runtime path safety contract.
