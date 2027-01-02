import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { avroAdapter } from '@mimlet/avro';
import { restoreSession } from '@mimlet/core';

const field = (name, type, value) => ({ name, type, default: value });
const rec = (name, fields) => ({ type: 'record', name, fields });
const one = (name, type, z) => rec(name, [field('value', type, z)]);
const mapKey = 'a/b~.["x"]';
const otherKey = 'a/b~.["x"].end';
const cases = [
  {
    id: 'int',
    schema: (z) => one('IntZero', 'int', z),
    read: (v) => v.value,
    integer: true,
    profiles: ['defaults'],
  },
  {
    id: 'float',
    schema: (z) => one('FloatZero', 'float', z),
    read: (v) => v.value,
    profiles: ['defaults', 'minimal', 'random', 'boundary'],
  },
  {
    id: 'double',
    schema: (z) => one('DoubleZero', 'double', z),
    read: (v) => v.value,
    profiles: ['defaults'],
  },
  {
    id: 'record-value',
    schema: (z) =>
      rec('RecordDefault', [
        field('nested', rec('Nested', [{ name: 'value', type: 'double' }]), { value: z }),
      ]),
    read: (v) => v.nested.value,
    profiles: ['defaults'],
  },
  {
    id: 'array-value',
    schema: (z) =>
      rec('ArrayDefault', [field('values', { type: 'array', items: 'float' }, [1, z, 2])]),
    read: (v) => v.values[1],
    profiles: ['defaults'],
  },
  {
    id: 'map-value',
    schema: (z) =>
      rec('MapDefault', [
        field('values', { type: 'map', values: 'double' }, { [mapKey]: z, [otherKey]: -z }),
      ]),
    read: (v) => v.values[mapKey],
    other: (v) => v.values[otherKey],
    profiles: ['defaults'],
  },
  {
    id: 'union-value',
    schema: (z) => rec('UnionDefault', [field('value', ['float', 'null'], z)]),
    read: (v) => v.value.float,
    profiles: ['defaults'],
  },
  {
    id: 'recursive-type',
    schema: (z) =>
      rec('RecursiveOuter', [
        {
          name: 'first',
          type: rec('Node', [field('value', 'double', z), field('next', ['null', 'Node'], null)]),
        },
        { name: 'second', type: 'Node' },
      ]),
    read: (v) => v.first.value,
    profiles: ['defaults'],
  },
  {
    id: 'array-type',
    schema: (z) =>
      rec('ArrayTypes', [
        {
          name: 'values',
          type: { type: 'array', items: rec('ArrayItem', [field('value', 'float', z)]) },
        },
      ]),
    read: (v) => v.values[0].value,
    profiles: ['defaults'],
  },
  {
    id: 'map-type',
    schema: (z) =>
      rec('MapTypes', [
        {
          name: 'values',
          type: { type: 'map', values: rec('MapItem', [field('value', 'double', z)]) },
        },
      ]),
    read: (v) => v.values.key0.value,
    profiles: ['defaults'],
  },
  {
    id: 'union-type',
    schema: (z) =>
      rec('UnionTypes', [
        {
          name: 'value',
          type: [
            rec('UnionItem', [field('value', 'double', z)]),
            rec('OtherItem', [field('value', 'int', 7)]),
          ],
        },
      ]),
    read: (v) => v.value.UnionItem.value,
    profiles: ['defaults'],
  },
  {
    id: 'array-index-swap',
    schema: (z) =>
      rec('ArrayIndexPaths', [field('value', { type: 'array', items: 'double' }, [z, -z])]),
    read: (v) => v.value[0],
    other: (v) => v.value[1],
    profiles: ['defaults'],
  },
  {
    id: 'shared-record-defaults',
    schema: (z) =>
      rec('SharedDefaultPaths', [
        field('first', rec('Shared', [{ name: 'value', type: 'float' }]), { value: z }),
        field('second', 'Shared', { value: -z }),
      ]),
    read: (v) => v.first.value,
    other: (v) => v.second.value,
    profiles: ['defaults'],
  },
  {
    id: 'union-unselected',
    schema: (z) =>
      rec('UnionPaths', [
        {
          name: 'value',
          type: [
            rec('FirstBranch', [field('value', 'double', 1)]),
            rec('SecondBranch', [field('value', 'double', z)]),
          ],
        },
      ]),
    profiles: ['defaults', 'random'],
  },
  {
    id: 'union-long',
    schema: (z) => one('LongUnion', ['long', 'null'], z),
    read: (v) => v.value.long,
    unaffected: true,
    profiles: ['defaults'],
  },
  {
    id: 'long',
    schema: (z) => one('LongZero', 'long', z),
    read: (v) => v.value,
    unaffected: true,
    profiles: ['defaults', 'random'],
  },
  {
    id: 'bytes-nulls',
    schema: (z) => ({
      ...rec('OrdinaryDefaults', [
        field('count', 'int', 7),
        field('ratio', 'double', 1.25),
        field('bytes', 'bytes', '\u0000'),
        field('fixed', { type: 'fixed', name: 'Byte', size: 1 }, '\u0000'),
        field('note', ['null', 'float'], null),
      ]),
      'x-ignored-zero': z,
    }),
    unaffected: true,
    profiles: ['defaults', 'random'],
  },
];

// Official published beta.9 / avsc 5.7.9, seed 42, after two draws. Both signs were
// captured and restored independently under the original provider; their snapshots
// were byte-identical. Retain the actual shared snapshot and both continuation wires.
const historical = {
  int: {
    defaults: {
      snapshot: {
        format: 'test-builders/session',
        version: 1,
        algorithm: 'splitmix64-fnv1a64-utf16-v1',
        settings: {
          fingerprint: '7b1c5459d0a40e1fa7faaaa06472236963e9d629e8da1db070f316233b0beeda',
          provider: 'avsc@5.7.9/bigint-wrapped-v1',
          configuration:
            '{"profile":"defaults","listLength":2,"maxDepth":24,"maxNodes":10000,"maxBytes":1000000,"maxSchemaCharacters":1000000}',
          seedToken: 'n:42',
          referenceTime: '2000-01-01T00:00:00.000Z',
          maxOperations: 1000000,
          maxKeys: 10000,
          maxUniqueValues: 100000,
          maxAttempts: 100,
        },
        scope: [],
        operations: 0,
        streams: [],
        sequences: [],
        unique: [],
      },
      wire: ['00', '00'],
    },
  },
  float: {
    defaults: {
      snapshot: {
        format: 'test-builders/session',
        version: 1,
        algorithm: 'splitmix64-fnv1a64-utf16-v1',
        settings: {
          fingerprint: '5cfde093cd161021b320077cad60d288b6bbbc21e1519dfb33909ad1a2f4f4c5',
          provider: 'avsc@5.7.9/bigint-wrapped-v1',
          configuration:
            '{"profile":"defaults","listLength":2,"maxDepth":24,"maxNodes":10000,"maxBytes":1000000,"maxSchemaCharacters":1000000}',
          seedToken: 'n:42',
          referenceTime: '2000-01-01T00:00:00.000Z',
          maxOperations: 1000000,
          maxKeys: 10000,
          maxUniqueValues: 100000,
          maxAttempts: 100,
        },
        scope: [],
        operations: 0,
        streams: [],
        sequences: [],
        unique: [],
      },
      wire: ['00000000', '00000080'],
    },
    minimal: {
      snapshot: {
        format: 'test-builders/session',
        version: 1,
        algorithm: 'splitmix64-fnv1a64-utf16-v1',
        settings: {
          fingerprint: '5cfde093cd161021b320077cad60d288b6bbbc21e1519dfb33909ad1a2f4f4c5',
          provider: 'avsc@5.7.9/bigint-wrapped-v1',
          configuration:
            '{"profile":"minimal","listLength":2,"maxDepth":24,"maxNodes":10000,"maxBytes":1000000,"maxSchemaCharacters":1000000}',
          seedToken: 'n:42',
          referenceTime: '2000-01-01T00:00:00.000Z',
          maxOperations: 1000000,
          maxKeys: 10000,
          maxUniqueValues: 100000,
          maxAttempts: 100,
        },
        scope: [],
        operations: 0,
        streams: [],
        sequences: [],
        unique: [],
      },
      wire: ['00000000', '00000000'],
    },
    random: {
      snapshot: {
        format: 'test-builders/session',
        version: 1,
        algorithm: 'splitmix64-fnv1a64-utf16-v1',
        settings: {
          fingerprint: '5cfde093cd161021b320077cad60d288b6bbbc21e1519dfb33909ad1a2f4f4c5',
          provider: 'avsc@5.7.9/bigint-wrapped-v1',
          configuration:
            '{"profile":"random","listLength":2,"maxDepth":24,"maxNodes":10000,"maxBytes":1000000,"maxSchemaCharacters":1000000}',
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
            '["s64:5cfde093cd161021b320077cad60d288b6bbbc21e1519dfb33909ad1a2f4f4c5","s5:value"]',
            2,
          ],
        ],
        sequences: [],
        unique: [],
      },
      wire: ['17319b3e', '17319b3e'],
    },
    boundary: {
      snapshot: {
        format: 'test-builders/session',
        version: 1,
        algorithm: 'splitmix64-fnv1a64-utf16-v1',
        settings: {
          fingerprint: '5cfde093cd161021b320077cad60d288b6bbbc21e1519dfb33909ad1a2f4f4c5',
          provider: 'avsc@5.7.9/bigint-wrapped-v1',
          configuration:
            '{"profile":"boundary","listLength":2,"maxDepth":24,"maxNodes":10000,"maxBytes":1000000,"maxSchemaCharacters":1000000}',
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
            '["s64:5cfde093cd161021b320077cad60d288b6bbbc21e1519dfb33909ad1a2f4f4c5","s5:value"]',
            2,
          ],
        ],
        sequences: [],
        unique: [],
      },
      wire: ['0000807f', '0000807f'],
    },
  },
  double: {
    defaults: {
      snapshot: {
        format: 'test-builders/session',
        version: 1,
        algorithm: 'splitmix64-fnv1a64-utf16-v1',
        settings: {
          fingerprint: 'd6173f6e709cccd52b7f19c8b8b4cbdb995d33383d4b8281d50eec503fa7bc35',
          provider: 'avsc@5.7.9/bigint-wrapped-v1',
          configuration:
            '{"profile":"defaults","listLength":2,"maxDepth":24,"maxNodes":10000,"maxBytes":1000000,"maxSchemaCharacters":1000000}',
          seedToken: 'n:42',
          referenceTime: '2000-01-01T00:00:00.000Z',
          maxOperations: 1000000,
          maxKeys: 10000,
          maxUniqueValues: 100000,
          maxAttempts: 100,
        },
        scope: [],
        operations: 0,
        streams: [],
        sequences: [],
        unique: [],
      },
      wire: ['0000000000000000', '0000000000000080'],
    },
  },
  'record-value': {
    defaults: {
      snapshot: {
        format: 'test-builders/session',
        version: 1,
        algorithm: 'splitmix64-fnv1a64-utf16-v1',
        settings: {
          fingerprint: '5d55384697c166eba3a8ea53557985b31110823da9e2cfb7b72cc069e9453407',
          provider: 'avsc@5.7.9/bigint-wrapped-v1',
          configuration:
            '{"profile":"defaults","listLength":2,"maxDepth":24,"maxNodes":10000,"maxBytes":1000000,"maxSchemaCharacters":1000000}',
          seedToken: 'n:42',
          referenceTime: '2000-01-01T00:00:00.000Z',
          maxOperations: 1000000,
          maxKeys: 10000,
          maxUniqueValues: 100000,
          maxAttempts: 100,
        },
        scope: [],
        operations: 0,
        streams: [],
        sequences: [],
        unique: [],
      },
      wire: ['0000000000000000', '0000000000000080'],
    },
  },
  'array-value': {
    defaults: {
      snapshot: {
        format: 'test-builders/session',
        version: 1,
        algorithm: 'splitmix64-fnv1a64-utf16-v1',
        settings: {
          fingerprint: '433509a733e26126086005ebfed339d7f2ce4bd3d647d66763bb0555e4276a56',
          provider: 'avsc@5.7.9/bigint-wrapped-v1',
          configuration:
            '{"profile":"defaults","listLength":2,"maxDepth":24,"maxNodes":10000,"maxBytes":1000000,"maxSchemaCharacters":1000000}',
          seedToken: 'n:42',
          referenceTime: '2000-01-01T00:00:00.000Z',
          maxOperations: 1000000,
          maxKeys: 10000,
          maxUniqueValues: 100000,
          maxAttempts: 100,
        },
        scope: [],
        operations: 0,
        streams: [],
        sequences: [],
        unique: [],
      },
      wire: ['060000803f000000000000004000', '060000803f000000800000004000'],
    },
  },
  'map-value': {
    defaults: {
      snapshot: {
        format: 'test-builders/session',
        version: 1,
        algorithm: 'splitmix64-fnv1a64-utf16-v1',
        settings: {
          fingerprint: 'b8f82e5faf75ac2325b64c3b009fdf86ab48dc68e2a3ee0440f996a811eb4315',
          provider: 'avsc@5.7.9/bigint-wrapped-v1',
          configuration:
            '{"profile":"defaults","listLength":2,"maxDepth":24,"maxNodes":10000,"maxBytes":1000000,"maxSchemaCharacters":1000000}',
          seedToken: 'n:42',
          referenceTime: '2000-01-01T00:00:00.000Z',
          maxOperations: 1000000,
          maxKeys: 10000,
          maxUniqueValues: 100000,
          maxAttempts: 100,
        },
        scope: [],
        operations: 0,
        streams: [],
        sequences: [],
        unique: [],
      },
      wire: [
        '0414612f627e2e5b2278225d00000000000000001c612f627e2e5b2278225d2e656e64000000000000008000',
        '0414612f627e2e5b2278225d00000000000000801c612f627e2e5b2278225d2e656e64000000000000000000',
      ],
    },
  },
  'union-value': {
    defaults: {
      snapshot: {
        format: 'test-builders/session',
        version: 1,
        algorithm: 'splitmix64-fnv1a64-utf16-v1',
        settings: {
          fingerprint: '3fc6deeb641ac93fa31dfb3d4d7ee70e8bc33a5448d33a458ca56832431dde38',
          provider: 'avsc@5.7.9/bigint-wrapped-v1',
          configuration:
            '{"profile":"defaults","listLength":2,"maxDepth":24,"maxNodes":10000,"maxBytes":1000000,"maxSchemaCharacters":1000000}',
          seedToken: 'n:42',
          referenceTime: '2000-01-01T00:00:00.000Z',
          maxOperations: 1000000,
          maxKeys: 10000,
          maxUniqueValues: 100000,
          maxAttempts: 100,
        },
        scope: [],
        operations: 0,
        streams: [],
        sequences: [],
        unique: [],
      },
      wire: ['0000000000', '0000000080'],
    },
  },
  'recursive-type': {
    defaults: {
      snapshot: {
        format: 'test-builders/session',
        version: 1,
        algorithm: 'splitmix64-fnv1a64-utf16-v1',
        settings: {
          fingerprint: '0638915f2933c1c468b36dac786e64818ec32fada0a8c2a629989ac2685057f2',
          provider: 'avsc@5.7.9/bigint-wrapped-v1',
          configuration:
            '{"profile":"defaults","listLength":2,"maxDepth":24,"maxNodes":10000,"maxBytes":1000000,"maxSchemaCharacters":1000000}',
          seedToken: 'n:42',
          referenceTime: '2000-01-01T00:00:00.000Z',
          maxOperations: 1000000,
          maxKeys: 10000,
          maxUniqueValues: 100000,
          maxAttempts: 100,
        },
        scope: [],
        operations: 0,
        streams: [],
        sequences: [],
        unique: [],
      },
      wire: ['000000000000000000000000000000000000', '000000000000008000000000000000008000'],
    },
  },
  'array-type': {
    defaults: {
      snapshot: {
        format: 'test-builders/session',
        version: 1,
        algorithm: 'splitmix64-fnv1a64-utf16-v1',
        settings: {
          fingerprint: '01f2f206c290d61cbbfbf941566601388d91f7e9c02111a139b3e6161aa01ee0',
          provider: 'avsc@5.7.9/bigint-wrapped-v1',
          configuration:
            '{"profile":"defaults","listLength":2,"maxDepth":24,"maxNodes":10000,"maxBytes":1000000,"maxSchemaCharacters":1000000}',
          seedToken: 'n:42',
          referenceTime: '2000-01-01T00:00:00.000Z',
          maxOperations: 1000000,
          maxKeys: 10000,
          maxUniqueValues: 100000,
          maxAttempts: 100,
        },
        scope: [],
        operations: 0,
        streams: [],
        sequences: [],
        unique: [],
      },
      wire: ['04000000000000000000', '04000000800000008000'],
    },
  },
  'map-type': {
    defaults: {
      snapshot: {
        format: 'test-builders/session',
        version: 1,
        algorithm: 'splitmix64-fnv1a64-utf16-v1',
        settings: {
          fingerprint: 'aaf6e8f2721dfb593f9b0fe0e7b393ac37024d787b7dbb7939a024aa2c1c30f4',
          provider: 'avsc@5.7.9/bigint-wrapped-v1',
          configuration:
            '{"profile":"defaults","listLength":2,"maxDepth":24,"maxNodes":10000,"maxBytes":1000000,"maxSchemaCharacters":1000000}',
          seedToken: 'n:42',
          referenceTime: '2000-01-01T00:00:00.000Z',
          maxOperations: 1000000,
          maxKeys: 10000,
          maxUniqueValues: 100000,
          maxAttempts: 100,
        },
        scope: [],
        operations: 0,
        streams: [],
        sequences: [],
        unique: [],
      },
      wire: [
        '04086b6579300000000000000000086b657931000000000000000000',
        '04086b6579300000000000000080086b657931000000000000008000',
      ],
    },
  },
  'union-type': {
    defaults: {
      snapshot: {
        format: 'test-builders/session',
        version: 1,
        algorithm: 'splitmix64-fnv1a64-utf16-v1',
        settings: {
          fingerprint: 'fcdaa57135dec309b27c4357c52b4f7a99a2c2c091c5b6cec69445518eae3fa6',
          provider: 'avsc@5.7.9/bigint-wrapped-v1',
          configuration:
            '{"profile":"defaults","listLength":2,"maxDepth":24,"maxNodes":10000,"maxBytes":1000000,"maxSchemaCharacters":1000000}',
          seedToken: 'n:42',
          referenceTime: '2000-01-01T00:00:00.000Z',
          maxOperations: 1000000,
          maxKeys: 10000,
          maxUniqueValues: 100000,
          maxAttempts: 100,
        },
        scope: [],
        operations: 0,
        streams: [],
        sequences: [],
        unique: [],
      },
      wire: ['000000000000000000', '000000000000000080'],
    },
  },
  'array-index-swap': {
    defaults: {
      snapshot: {
        format: 'test-builders/session',
        version: 1,
        algorithm: 'splitmix64-fnv1a64-utf16-v1',
        settings: {
          fingerprint: '58ef3df45c33efe9fe1aa323dc1a8fac457f60fc02955023bf2e117917754512',
          provider: 'avsc@5.7.9/bigint-wrapped-v1',
          configuration:
            '{"profile":"defaults","listLength":2,"maxDepth":24,"maxNodes":10000,"maxBytes":1000000,"maxSchemaCharacters":1000000}',
          seedToken: 'n:42',
          referenceTime: '2000-01-01T00:00:00.000Z',
          maxOperations: 1000000,
          maxKeys: 10000,
          maxUniqueValues: 100000,
          maxAttempts: 100,
        },
        scope: [],
        operations: 0,
        streams: [],
        sequences: [],
        unique: [],
      },
      wire: ['040000000000000000000000000000008000', '040000000000000080000000000000000000'],
    },
  },
  'shared-record-defaults': {
    defaults: {
      snapshot: {
        format: 'test-builders/session',
        version: 1,
        algorithm: 'splitmix64-fnv1a64-utf16-v1',
        settings: {
          fingerprint: '3cc0d7d28e4788b7c64fa627466429fd440ff934b06c9ec8aafbda2c5db882ff',
          provider: 'avsc@5.7.9/bigint-wrapped-v1',
          configuration:
            '{"profile":"defaults","listLength":2,"maxDepth":24,"maxNodes":10000,"maxBytes":1000000,"maxSchemaCharacters":1000000}',
          seedToken: 'n:42',
          referenceTime: '2000-01-01T00:00:00.000Z',
          maxOperations: 1000000,
          maxKeys: 10000,
          maxUniqueValues: 100000,
          maxAttempts: 100,
        },
        scope: [],
        operations: 0,
        streams: [],
        sequences: [],
        unique: [],
      },
      wire: ['0000000000000080', '0000008000000000'],
    },
  },
  'union-unselected': {
    defaults: {
      snapshot: {
        format: 'test-builders/session',
        version: 1,
        algorithm: 'splitmix64-fnv1a64-utf16-v1',
        settings: {
          fingerprint: 'b996a17e456365ad321a685d9cbb5f1a01a849402f2e11d59062dd9c89aee3cd',
          provider: 'avsc@5.7.9/bigint-wrapped-v1',
          configuration:
            '{"profile":"defaults","listLength":2,"maxDepth":24,"maxNodes":10000,"maxBytes":1000000,"maxSchemaCharacters":1000000}',
          seedToken: 'n:42',
          referenceTime: '2000-01-01T00:00:00.000Z',
          maxOperations: 1000000,
          maxKeys: 10000,
          maxUniqueValues: 100000,
          maxAttempts: 100,
        },
        scope: [],
        operations: 0,
        streams: [],
        sequences: [],
        unique: [],
      },
      wire: ['00000000000000f03f', '00000000000000f03f'],
    },
    random: {
      snapshot: {
        format: 'test-builders/session',
        version: 1,
        algorithm: 'splitmix64-fnv1a64-utf16-v1',
        settings: {
          fingerprint: 'b996a17e456365ad321a685d9cbb5f1a01a849402f2e11d59062dd9c89aee3cd',
          provider: 'avsc@5.7.9/bigint-wrapped-v1',
          configuration:
            '{"profile":"random","listLength":2,"maxDepth":24,"maxNodes":10000,"maxBytes":1000000,"maxSchemaCharacters":1000000}',
          seedToken: 'n:42',
          referenceTime: '2000-01-01T00:00:00.000Z',
          maxOperations: 1000000,
          maxKeys: 10000,
          maxUniqueValues: 100000,
          maxAttempts: 100,
        },
        scope: [],
        operations: 4,
        streams: [
          [
            '["s64:b996a17e456365ad321a685d9cbb5f1a01a849402f2e11d59062dd9c89aee3cd","s5:value","s11:FirstBranch","s5:value"]',
            1,
          ],
          [
            '["s64:b996a17e456365ad321a685d9cbb5f1a01a849402f2e11d59062dd9c89aee3cd","s5:value","s12:SecondBranch","s5:value"]',
            1,
          ],
          [
            '["s64:b996a17e456365ad321a685d9cbb5f1a01a849402f2e11d59062dd9c89aee3cd","s5:value"]',
            2,
          ],
        ],
        sequences: [],
        unique: [],
      },
      wire: ['028a5c4b5fce82ee3f', '028a5c4b5fce82ee3f'],
    },
  },
  'union-long': {
    defaults: {
      snapshot: {
        format: 'test-builders/session',
        version: 1,
        algorithm: 'splitmix64-fnv1a64-utf16-v1',
        settings: {
          fingerprint: '31133c71e7f98013fcbebc6255b3cd6c9d7e5b00c7d82084aca7a7cc02a4b04c',
          provider: 'avsc@5.7.9/bigint-wrapped-v1',
          configuration:
            '{"profile":"defaults","listLength":2,"maxDepth":24,"maxNodes":10000,"maxBytes":1000000,"maxSchemaCharacters":1000000}',
          seedToken: 'n:42',
          referenceTime: '2000-01-01T00:00:00.000Z',
          maxOperations: 1000000,
          maxKeys: 10000,
          maxUniqueValues: 100000,
          maxAttempts: 100,
        },
        scope: [],
        operations: 0,
        streams: [],
        sequences: [],
        unique: [],
      },
      wire: ['0000', '0000'],
    },
  },
  long: {
    defaults: {
      snapshot: {
        format: 'test-builders/session',
        version: 1,
        algorithm: 'splitmix64-fnv1a64-utf16-v1',
        settings: {
          fingerprint: '91e08aabe919c6dc7eafd1f74d720163ecd38eb4597fab84518621d2fb5cd843',
          provider: 'avsc@5.7.9/bigint-wrapped-v1',
          configuration:
            '{"profile":"defaults","listLength":2,"maxDepth":24,"maxNodes":10000,"maxBytes":1000000,"maxSchemaCharacters":1000000}',
          seedToken: 'n:42',
          referenceTime: '2000-01-01T00:00:00.000Z',
          maxOperations: 1000000,
          maxKeys: 10000,
          maxUniqueValues: 100000,
          maxAttempts: 100,
        },
        scope: [],
        operations: 0,
        streams: [],
        sequences: [],
        unique: [],
      },
      wire: ['00', '00'],
    },
    random: {
      snapshot: {
        format: 'test-builders/session',
        version: 1,
        algorithm: 'splitmix64-fnv1a64-utf16-v1',
        settings: {
          fingerprint: '91e08aabe919c6dc7eafd1f74d720163ecd38eb4597fab84518621d2fb5cd843',
          provider: 'avsc@5.7.9/bigint-wrapped-v1',
          configuration:
            '{"profile":"random","listLength":2,"maxDepth":24,"maxNodes":10000,"maxBytes":1000000,"maxSchemaCharacters":1000000}',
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
            '["s64:91e08aabe919c6dc7eafd1f74d720163ecd38eb4597fab84518621d2fb5cd843","s5:value"]',
            2,
          ],
        ],
        sequences: [],
        unique: [],
      },
      wire: ['9307', '9307'],
    },
  },
  'bytes-nulls': {
    defaults: {
      snapshot: {
        format: 'test-builders/session',
        version: 1,
        algorithm: 'splitmix64-fnv1a64-utf16-v1',
        settings: {
          fingerprint: '44515bdbb6cd721b9fdc29d408d0324b847613964fb3870118fdfe2b4abb80b5',
          provider: 'avsc@5.7.9/bigint-wrapped-v1',
          configuration:
            '{"profile":"defaults","listLength":2,"maxDepth":24,"maxNodes":10000,"maxBytes":1000000,"maxSchemaCharacters":1000000}',
          seedToken: 'n:42',
          referenceTime: '2000-01-01T00:00:00.000Z',
          maxOperations: 1000000,
          maxKeys: 10000,
          maxUniqueValues: 100000,
          maxAttempts: 100,
        },
        scope: [],
        operations: 0,
        streams: [],
        sequences: [],
        unique: [],
      },
      wire: ['0e000000000000f43f02000000', '0e000000000000f43f02000000'],
    },
    random: {
      snapshot: {
        format: 'test-builders/session',
        version: 1,
        algorithm: 'splitmix64-fnv1a64-utf16-v1',
        settings: {
          fingerprint: '44515bdbb6cd721b9fdc29d408d0324b847613964fb3870118fdfe2b4abb80b5',
          provider: 'avsc@5.7.9/bigint-wrapped-v1',
          configuration:
            '{"profile":"random","listLength":2,"maxDepth":24,"maxNodes":10000,"maxBytes":1000000,"maxSchemaCharacters":1000000}',
          seedToken: 'n:42',
          referenceTime: '2000-01-01T00:00:00.000Z',
          maxOperations: 1000000,
          maxKeys: 10000,
          maxUniqueValues: 100000,
          maxAttempts: 100,
        },
        scope: [],
        operations: 12,
        streams: [
          [
            '["s64:44515bdbb6cd721b9fdc29d408d0324b847613964fb3870118fdfe2b4abb80b5","s4:note","s5:float"]',
            2,
          ],
          ['["s64:44515bdbb6cd721b9fdc29d408d0324b847613964fb3870118fdfe2b4abb80b5","s4:note"]', 2],
          [
            '["s64:44515bdbb6cd721b9fdc29d408d0324b847613964fb3870118fdfe2b4abb80b5","s5:bytes"]',
            2,
          ],
          [
            '["s64:44515bdbb6cd721b9fdc29d408d0324b847613964fb3870118fdfe2b4abb80b5","s5:count"]',
            2,
          ],
          [
            '["s64:44515bdbb6cd721b9fdc29d408d0324b847613964fb3870118fdfe2b4abb80b5","s5:fixed"]',
            2,
          ],
          [
            '["s64:44515bdbb6cd721b9fdc29d408d0324b847613964fb3870118fdfe2b4abb80b5","s5:ratio"]',
            2,
          ],
        ],
        sequences: [],
        unique: [],
      },
      wire: ['a30452f39788b9b6dd3f04d5d55c00', 'a30452f39788b9b6dd3f04d5d55c00'],
    },
  },
};
const nativeVersion = createRequire(import.meta.url)('avsc/package.json').version;
const toHex = (adapter, value) => Buffer.from(adapter.encode(value)).toString('hex');
const mismatch = (error) => error?.code === 'INVALID_SESSION_REPLAY';

for (const spec of cases) {
  for (const profile of spec.profiles) {
    test(`numeric defaults: ${spec.id}/${profile} preserves or rejects real beta.9 checkpoints`, () => {
      const old = historical[spec.id][profile];
      const signs = [0, -0];
      const adapters = signs.map((sign) => avroAdapter(spec.schema(sign), { profile }));
      assert.equal(adapters[0].metadata.version, nativeVersion);
      assert.equal(adapters[1].metadata.version, nativeVersion);
      assert.equal(adapters[0].identity.provider, old.snapshot.settings.provider);
      assert.equal(adapters[1].identity.provider, old.snapshot.settings.provider);
      if (spec.unaffected) {
        for (const adapter of adapters) {
          assert.equal(adapter.identity.fingerprint, old.snapshot.settings.fingerprint);
        }
      } else {
        for (const adapter of adapters) {
          assert.match(adapter.identity.fingerprint, /^avro-sha256-numeric-defaults-v1:/);
          assert.notEqual(adapter.identity.fingerprint, old.snapshot.settings.fingerprint);
          assert.throws(() => restoreSession(old.snapshot, adapter.identity), mismatch);
        }
        assert.notEqual(adapters[0].identity.fingerprint, adapters[1].identity.fingerprint);
      }
      const candidateCheckpoints = [];
      for (const [index, adapter] of adapters.entries()) {
        const run = adapter.session(42);
        adapter.create(run);
        adapter.create(run);
        const checkpoint = run.snapshot();
        candidateCheckpoints.push(checkpoint);
        const value = adapter.create(run);
        const resumed = restoreSession(checkpoint, adapter.identity);
        assert.deepEqual(adapter.create(resumed), value);
        assert.deepEqual(resumed.snapshot(), run.snapshot());
        assert.equal(adapter.check(value), true);
        const encoded = adapter.encode(value);
        const decoded = adapter.decode(encoded);
        assert.equal(adapter.check(decoded), true);
        if (spec.unaffected) {
          const restored = restoreSession(old.snapshot, adapter.identity);
          const continuation = adapter.create(restored);
          assert.deepEqual(continuation, value);
          assert.equal(toHex(adapter, continuation), old.wire[index]);
          assert.deepEqual(decoded, value);
        } else if (profile === 'defaults') {
          assert.equal(toHex(adapter, value), old.wire[index]);
          if (spec.read) {
            assert.ok(Object.is(spec.read(value), signs[index]));
            // Integer signed zero is visible in generated JavaScript but canonicalizes on the wire.
            assert.ok(Object.is(spec.read(decoded), spec.integer ? 0 : signs[index]));
            if (spec.other) {
              assert.ok(Object.is(spec.other(value), -signs[index]));
              assert.ok(Object.is(spec.other(decoded), -signs[index]));
            }
          } else {
            // An unselected union branch's reachable default still contributes to identity.
            assert.deepEqual(decoded, value);
          }
        }
        if ((spec.id === 'long' || spec.id === 'union-long') && profile === 'defaults') {
          assert.equal(spec.read(value), 0n);
          assert.equal(spec.read(decoded), 0n);
        }
      }
      if (!spec.unaffected) {
        assert.throws(
          () => restoreSession(candidateCheckpoints[0], adapters[1].identity),
          mismatch
        );
        assert.throws(
          () => restoreSession(candidateCheckpoints[1], adapters[0].identity),
          mismatch
        );
      }
    });
  }
}

// Lock representative sidecar paths so replay fingerprints remain stable. The recursive
// named Type is deliberately reached twice (and recursively), but it has one own default.
test('numeric default paths are escaped, sorted, and shared native record types are visited once', () => {
  const domain = 'avro-sha256-numeric-defaults-v1';
  const expected = (legacy, entries) => {
    const slots = entries.map(([path, kind, sign]) => [JSON.stringify(path), kind, sign]);
    slots.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `${domain}:${createHash('sha256')
      .update(JSON.stringify([domain, legacy, slots]))
      .digest('hex')}`;
  };
  const defaultsPath = (name, ...tail) => [['field', name], ['default'], ...tail];
  const known = {
    'recursive-type': [[[['field', 'first'], ['field', 'value'], ['default']], 'double', '-0']],
    'map-value': [
      [defaultsPath('values', ['map-value', mapKey]), 'double', '-0'],
      [defaultsPath('values', ['map-value', otherKey]), 'double', '+0'],
    ],
    'array-index-swap': [
      [defaultsPath('value', ['array-item', 0]), 'double', '-0'],
      [defaultsPath('value', ['array-item', 1]), 'double', '+0'],
    ],
    'union-value': [[defaultsPath('value', ['union-value', 'float']), 'float', '-0']],
    'shared-record-defaults': [
      [defaultsPath('first', ['field', 'value']), 'float', '-0'],
      [defaultsPath('second', ['field', 'value']), 'float', '+0'],
    ],
    'union-unselected': [
      [
        [['field', 'value'], ['union-type', 'SecondBranch'], ['field', 'value'], ['default']],
        'double',
        '-0',
      ],
    ],
  };
  for (const [id, entries] of Object.entries(known)) {
    const spec = cases.find((candidate) => candidate.id === id);
    const legacy = historical[id].defaults.snapshot.settings.fingerprint;
    const adapter = avroAdapter(spec.schema(-0), { profile: 'defaults' });
    assert.equal(adapter.identity.fingerprint, expected(legacy, entries), id);
    assert.equal(
      avroAdapter(spec.schema(-0), { profile: 'defaults' }).identity.fingerprint,
      adapter.identity.fingerprint
    );
  }
});

// An ordinary record with no numeric defaults also keeps the original beta.9
// fingerprint and exact saved continuation. Do not couple this control to a native SDK upgrade.
const ordinaryHistory = {
  producer: '@mimlet/avro@0.1.0-beta.9 (avsc 5.7.9)',
  schema: {
    type: 'record',
    name: 'HistoricalShipment',
    fields: [
      {
        name: 'id',
        type: 'long',
      },
      {
        name: 'name',
        type: 'string',
      },
      {
        name: 'items',
        type: {
          type: 'array',
          items: 'int',
        },
      },
      {
        name: 'status',
        type: {
          type: 'enum',
          name: 'Status',
          symbols: ['OPEN', 'COMPLETE'],
        },
      },
      {
        name: 'labels',
        type: {
          type: 'map',
          values: 'string',
        },
      },
      {
        name: 'note',
        type: ['null', 'string'],
      },
    ],
  },
  options: {
    profile: 'random',
  },
  snapshot: {
    format: 'test-builders/session',
    version: 1,
    algorithm: 'splitmix64-fnv1a64-utf16-v1',
    settings: {
      fingerprint: 'ebb77d7676ed34db950d8e271dac923ee354668c93c1ef45b7d0e370cc87b16c',
      provider: 'avsc@5.7.9/bigint-wrapped-v1',
      configuration:
        '{"profile":"random","listLength":2,"maxDepth":24,"maxNodes":10000,"maxBytes":1000000,"maxSchemaCharacters":1000000}',
      seedToken: 'n:42',
      referenceTime: '2000-01-01T00:00:00.000Z',
      maxOperations: 1000000,
      maxKeys: 10000,
      maxUniqueValues: 100000,
      maxAttempts: 100,
    },
    scope: [],
    operations: 17,
    streams: [
      ['["s64:ebb77d7676ed34db950d8e271dac923ee354668c93c1ef45b7d0e370cc87b16c","s2:id"]', 2],
      ['["s64:ebb77d7676ed34db950d8e271dac923ee354668c93c1ef45b7d0e370cc87b16c","s4:name"]', 2],
      [
        '["s64:ebb77d7676ed34db950d8e271dac923ee354668c93c1ef45b7d0e370cc87b16c","s4:note","s6:string"]',
        1,
      ],
      ['["s64:ebb77d7676ed34db950d8e271dac923ee354668c93c1ef45b7d0e370cc87b16c","s4:note"]', 2],
      [
        '["s64:ebb77d7676ed34db950d8e271dac923ee354668c93c1ef45b7d0e370cc87b16c","s5:items","n:0"]',
        2,
      ],
      [
        '["s64:ebb77d7676ed34db950d8e271dac923ee354668c93c1ef45b7d0e370cc87b16c","s5:items","n:1"]',
        2,
      ],
      [
        '["s64:ebb77d7676ed34db950d8e271dac923ee354668c93c1ef45b7d0e370cc87b16c","s6:labels","n:0"]',
        2,
      ],
      [
        '["s64:ebb77d7676ed34db950d8e271dac923ee354668c93c1ef45b7d0e370cc87b16c","s6:labels","n:1"]',
        2,
      ],
      ['["s64:ebb77d7676ed34db950d8e271dac923ee354668c93c1ef45b7d0e370cc87b16c","s6:status"]', 2],
    ],
    sequences: [],
    unique: [],
  },
  nextWireHex: [
    '2a2076616c75652d3230393530373431363604b8079402000004086b6579301e76616c75652d323631303535313239086b6579312076616c75652d313435303238383237380000',
    'e3021e76616c75652d36313137313435393504d3068808000004086b6579302076616c75652d32303938333531363430086b6579311c76616c75652d343231393232393700022076616c75652d31313138363539343834',
    'c10c1e76616c75652d38313636383738393404ae0fc807000204086b6579302076616c75652d31393738373439363735086b6579312076616c75652d3137363630383230333100021e76616c75652d393638383033343232',
  ],
};

test('ordinary beta.9 random record checkpoint retains its exact continuation', () => {
  const adapter = avroAdapter(ordinaryHistory.schema, ordinaryHistory.options);
  assert.equal(adapter.metadata.version, nativeVersion);
  const before = ordinaryHistory.snapshot;
  assert.equal(adapter.identity.provider, before.settings.provider);
  assert.equal(adapter.identity.fingerprint, before.settings.fingerprint);
  assert.equal(adapter.identity.configuration, before.settings.configuration);
  const restored = restoreSession(before, adapter.identity);
  const values = Array.from({ length: 3 }, () => adapter.create(restored));
  for (const value of values) assert.equal(adapter.check(value), true);
  assert.deepEqual(
    values.map((value) => toHex(adapter, value)),
    ordinaryHistory.nextWireHex
  );
  assert.deepEqual(
    ordinaryHistory.nextWireHex.map((hex) => adapter.decode(Buffer.from(hex, 'hex'))),
    values
  );
});
