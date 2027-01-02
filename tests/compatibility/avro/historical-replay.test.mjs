import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import avro from 'avsc';
import historicalAvro from 'avsc-5.7.9';
import { avroAdapter } from '@mimlet/avro';
import { restoreSession } from '@mimlet/core';

// Captured from the official @mimlet/avro beta.9 and avsc 5.7.9.
// Seed 42, after two draws. This is the original checkpoint and continuation
// wire data, retained rather than rewritten to match a later provider.
const schema = {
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
};
const options = {
  profile: 'random',
};
const checkpoint = {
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
};
const nextWireHex = [
  '2a2076616c75652d3230393530373431363604b8079402000004086b6579301e76616c75652d323631303535313239086b6579312076616c75652d313435303238383237380000',
  'e3021e76616c75652d36313137313435393504d3068808000004086b6579302076616c75652d32303938333531363430086b6579311c76616c75652d343231393232393700022076616c75652d31313138363539343834',
  'c10c1e76616c75652d38313636383738393404ae0fc807000204086b6579302076616c75652d31393738373439363735086b6579312076616c75652d3137363630383230333100021e76616c75652d393638383033343232',
];

const nativeVersion = createRequire(import.meta.url)('avsc/package.json').version;
const toHex = (adapter, value) => Buffer.from(adapter.encode(value)).toString('hex');

test('5.7.10 native metadata and retained generation identity restore the original beta.9 checkpoint', () => {
  const adapter = avroAdapter(schema, options);
  assert.equal(nativeVersion, '5.7.10');
  assert.equal(adapter.metadata.version, nativeVersion);
  assert.equal(adapter.identity.provider, checkpoint.settings.provider);
  assert.equal(adapter.identity.fingerprint, checkpoint.settings.fingerprint);
  assert.equal(adapter.identity.configuration, checkpoint.settings.configuration);
  const restored = restoreSession(checkpoint, adapter.identity);
  const values = Array.from({ length: 3 }, () => adapter.create(restored));
  assert.deepEqual(
    values.map((value) => toHex(adapter, value)),
    nextWireHex
  );
  assert.deepEqual(
    nextWireHex.map((hex) => adapter.decode(Buffer.from(hex, 'hex'))),
    values
  );
});

test('historical valid wire data and a new ordinary seeded continuation remain compatible', () => {
  const adapter = avroAdapter(schema, options);
  const run = adapter.session(42);
  adapter.create(run);
  adapter.create(run);
  const freshCheckpoint = run.snapshot();
  const resumed = restoreSession(freshCheckpoint, adapter.identity);
  const values = Array.from({ length: 3 }, () => adapter.create(run));
  assert.deepEqual(
    values,
    Array.from({ length: 3 }, () => adapter.create(resumed))
  );
  assert.deepEqual(
    values.map((value) => toHex(adapter, value)),
    nextWireHex
  );
  assert.deepEqual(
    nextWireHex.map((hex) => adapter.decode(Buffer.from(hex, 'hex'))),
    values
  );

  // Changing schema/configuration in the current provider remains an identity mismatch.
  const changedSchema = avroAdapter({ ...schema, name: 'DifferentShipment' }, options);
  const changedConfig = avroAdapter(schema, { ...options, listLength: 3 });
  for (const changed of [changedSchema, changedConfig]) {
    assert.throws(() => restoreSession(freshCheckpoint, changed.identity), /does not match/);
  }
});

test('current and historical native SDKs agree on ordinary records; current safe long is lossless', () => {
  const nativeSchema = {
    type: 'record',
    name: 'Parcel',
    fields: [
      { name: 'name', type: 'string' },
      { name: 'count', type: 'int' },
    ],
  };
  const value = { name: 'Parcel A', count: 3 };
  const oldType = historicalAvro.Type.forSchema(nativeSchema);
  const currentType = avro.Type.forSchema(nativeSchema);
  const adapter = avroAdapter(nativeSchema);
  assert.deepEqual(oldType.toBuffer(value), currentType.toBuffer(value));
  assert.deepEqual(Buffer.from(adapter.encode(value)), currentType.toBuffer(value));
  assert.deepEqual(adapter.decode(oldType.toBuffer(value)), value);

  const validLong = -(2 ** 52) - 1;
  const currentLong = avro.Type.forSchema('long');
  assert.equal(currentLong.fromBuffer(currentLong.toBuffer(validLong)), validLong);
  const wrapped = avroAdapter('long');
  assert.equal(wrapped.decode(wrapped.encode(BigInt(validLong))), BigInt(validLong));
});

// These exact valid wire bytes were captured from official beta.9. The patch's ordinary
// native Number behavior does not alter the adapter's wrapped BigInt default semantics.
test('historical nested long defaults preserve full signed boundaries and exact wire bytes', () => {
  const cases = [
    [
      -(2 ** 52) - 1,
      '818080808080801081808080808080100481808080808080100000020261818080808080801000008180808080808010',
    ],
    [
      Number.MIN_SAFE_INTEGER,
      'fdffffffffffff1ffdffffffffffff1f04fdffffffffffff1f0000020261fdffffffffffff1f0000fdffffffffffff1f',
    ],
    [
      '-9223372036854775808',
      'ffffffffffffffffff01ffffffffffffffffff0104ffffffffffffffffff010000020261ffffffffffffffffff010000ffffffffffffffffff01',
    ],
    [
      '9223372036854775807',
      'feffffffffffffffff01feffffffffffffffff0104feffffffffffffffff010000020261feffffffffffffffff010000feffffffffffffffff01',
    ],
  ];
  for (const [value, hex] of cases) {
    const adapter = avroAdapter(
      {
        type: 'record',
        name: 'NativeLongDefaults',
        fields: [
          { name: 'scalar', type: 'long', default: value },
          {
            name: 'nested',
            type: { type: 'record', name: 'Nested', fields: [{ name: 'value', type: 'long' }] },
            default: { value },
          },
          { name: 'array', type: { type: 'array', items: 'long' }, default: [value, 0] },
          { name: 'map', type: { type: 'map', values: 'long' }, default: { a: value } },
          { name: 'union', type: ['long', 'null'], default: value },
        ],
      },
      { profile: 'defaults' }
    );
    const n = BigInt(value);
    const expected = {
      scalar: n,
      nested: { value: n },
      array: [n, 0n],
      map: { a: n },
      union: { long: n },
    };
    assert.deepEqual(adapter.create(), expected);
    assert.equal(toHex(adapter, expected), hex);
    assert.deepEqual(adapter.decode(Buffer.from(hex, 'hex')), expected);
  }
});
