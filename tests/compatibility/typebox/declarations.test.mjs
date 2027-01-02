import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { URL } from 'node:url';

// The native vendor matrix builds each fixture against its own peer. Guard the packed
// declaration against leaking the internal StaticType arity in those builds, too.
// A single adapter artifact must remain usable with peers having different arities.
test('packed TypeBox declarations do not expose the vendor-internal StaticType generic', async () => {
  const entry = import.meta.resolve('@mimlet/typebox');
  const declarations = await readFile(new URL('index.d.ts', entry), 'utf8');
  assert.doesNotMatch(declarations, /\bStaticType\b/);
});
