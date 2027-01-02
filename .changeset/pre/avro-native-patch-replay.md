---
'@mimlet/avro': patch
---

Update the exact native avsc runtime to 5.7.10. Preserve the explicitly documented `avsc@5.7.9/bigint-wrapped-v1` generation baseline and existing compatible replay identities, including the signed-zero distinction and conservative refusal of ambiguous histories. The historical 5.7.9 SDK remains an isolated test alias, not a runtime dependency.
