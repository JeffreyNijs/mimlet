---
'@mimlet/codegen': patch
---

Tell CLI users that `--out` needs a directory when it points to a file or a path inside one. The CLI keeps the same exit status and does not print the output path or modify the file.
