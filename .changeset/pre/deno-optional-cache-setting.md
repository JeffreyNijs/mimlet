---
'@mimlet/json-schema': patch
---

Use the default generator cache setting when Deno denies access to the optional `MIMLET_GENERATOR_CACHE` environment variable. Automatic generation does not need to request environment access, and callers can still configure the cache explicitly.
