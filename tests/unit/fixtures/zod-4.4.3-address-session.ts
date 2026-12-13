import type { SessionSnapshot } from '../../../packages/core/src/index.js';

// Captured with @mimlet/zod 0.1.0-beta.8 and Zod 4.4.3.
export default {
  format: 'test-builders/session',
  version: 1,
  algorithm: 'splitmix64-fnv1a64-utf16-v1',
  settings: {
    fingerprint: 'json-fnv1a64-v1:7718c0952f1e64ce',
    provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
    configuration: 'json-fnv1a64-v1:39abfb6d9d5533d3',
    seedToken: 's5:trial',
    referenceTime: '2000-01-01T00:00:00.000Z',
    maxOperations: 1000000,
    maxKeys: 10000,
    maxUniqueValues: 100000,
    maxAttempts: 100,
  },
  scope: [],
  operations: 1,
  streams: [
    [
      '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:7718c0952f1e64ce","s32:json-fnv1a64-v1:39abfb6d9d5533d3"]',
      1,
    ],
  ],
  sequences: [],
  unique: [],
} as const satisfies SessionSnapshot;
