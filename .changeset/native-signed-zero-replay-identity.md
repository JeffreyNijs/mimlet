---
'@mimlet/avro': patch
'@mimlet/json-schema': patch
'@mimlet/protobuf': patch
'@mimlet/zod': patch
'@mimlet/arktype': patch
---

Distinguish positive and negative zero when the native schema hints or defaults can affect generation. Existing unambiguous checkpoints retain their supported identity. Affected older ambiguous checkpoint identities fail explicitly rather than silently continuing a different sequence; use the original pinned release for such replays or capture the concrete data.
