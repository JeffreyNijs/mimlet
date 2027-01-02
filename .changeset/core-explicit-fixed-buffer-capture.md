---
'@mimlet/core': patch
---

Explicitly reject resizable ArrayBuffers (including their views), detached ArrayBuffers and their detached views during fixture capture. Ordinary fixed-length buffers and shared backing-store aliases remain supported; capture does not claim to reconstruct unsupported buffer state.
