import assert from 'node:assert/strict';
import { test } from 'node:test';
import { restoreSession } from '@mimlet/core';
import { jsonSchemaAdapter } from '@mimlet/json-schema';

// Captured with the published beta.8 adapter and json-schema-faker 0.6.3:
// minimal profile, seed 42, after two draws. Keep this checkpoint when upgrading.
const schema = {
  type: 'object',
  additionalProperties: false,
  required: ['kind', 'value'],
  properties: { kind: { enum: ['count', 'label'] }, value: {} },
  if: { properties: { kind: { const: 'count' } } },
  then: { properties: { value: { type: 'integer', minimum: 2, maximum: 9 } } },
  else: { properties: { value: { type: 'string', pattern: '^label-[0-9]{2}$' } } },
};
const checkpoint = {
  format: 'test-builders/session',
  version: 1,
  algorithm: 'splitmix64-fnv1a64-utf16-v1',
  settings: {
    fingerprint: 'json-fnv1a64-v1:10d06a01ff3ed869',
    provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
    configuration: 'json-fnv1a64-v1:39abfb6d9d5533d3',
    seedToken: 'n:42',
    referenceTime: '2000-01-01T00:00:00.000Z',
    maxOperations: 1000000,
    maxKeys: 10000,
    maxUniqueValues: 100000,
    maxAttempts: 100,
  },
  scope: [],
  operations: 2,
  streams: [
    [
      '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:10d06a01ff3ed869","s32:json-fnv1a64-v1:39abfb6d9d5533d3"]',
      2,
    ],
  ],
  sequences: [],
  unique: [],
};

test('a published conditional checkpoint keeps its sequence or rejects a new provider', () => {
  const adapter = jsonSchemaAdapter(schema, { profile: 'minimal' });
  if (adapter.identity.provider !== checkpoint.settings.provider) {
    assert.throws(
      () => restoreSession(checkpoint, adapter.identity),
      /provider\/version.*does not match/
    );
    return;
  }
  const restored = restoreSession(checkpoint, adapter.identity);
  assert.deepEqual(
    Array.from({ length: 3 }, () => adapter.create(restored)),
    [
      { kind: 'count', value: 8 },
      { kind: 'count', value: 3 },
      { kind: 'count', value: 5 },
    ]
  );
});
