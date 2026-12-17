---
'@mimlet/core': minor
---

Add typed scenario inclusion so a shared fixture fragment can be used in different graphs without redeclaring its nodes. Included nodes keep their dependencies, patches and seeded session scopes. Name and trait collisions fail before factories run.
