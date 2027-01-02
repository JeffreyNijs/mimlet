import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import protobuf from 'protobufjs';
import { restoreSession } from '@mimlet/core';
import { protobufAdapter } from '@mimlet/protobuf';

// Captured from the official beta.9 tarball (protobufjs 8.8.0), seed 42, after two draws.
// Every variant in a named case produced the same old checkpoint. Common settings
// reconstruct the exact captured record; the packed candidate uses protobufjs 8.8.1.
const historical = {
  signed: {
    identity: {
      fingerprint:
        '{"shape":{"nested":{"Defaults":{"edition":"proto2","fields":{"f":{"type":"float","id":1,"options":{"default":0}},"d":{"type":"double","id":2,"options":{"default":0}}}}}},"message":".Defaults"}',
      provider: 'test-builders/protobufjs@8.8.0/v1',
      configuration:
        '{"profile":"defaults","listLength":2,"maxDepth":16,"maxNodes":10000,"maxBytes":1000000}',
    },
    operations: 0,
    streams: [],
  },
  signedRandom: {
    identity: {
      fingerprint:
        '{"shape":{"nested":{"Defaults":{"edition":"proto2","fields":{"f":{"type":"float","id":1,"options":{"default":0}},"d":{"type":"double","id":2,"options":{"default":0}}}}}},"message":".Defaults"}',
      provider: 'test-builders/protobufjs@8.8.0/v1',
      configuration:
        '{"profile":"random","listLength":2,"maxDepth":16,"maxNodes":10000,"maxBytes":1000000}',
    },
    operations: 4,
    streams: [
      ['["s9:.Defaults","s1:d"]', 2],
      ['["s9:.Defaults","s1:f"]', 2],
    ],
  },
  special: {
    identity: {
      fingerprint:
        '{"shape":{"nested":{"Defaults":{"edition":"proto2","fields":{"f":{"type":"float","id":1,"options":{"default":null}},"d":{"type":"double","id":2,"options":{"default":null}}}}}},"message":".Defaults"}',
      provider: 'test-builders/protobufjs@8.8.0/v1',
      configuration:
        '{"profile":"defaults","listLength":2,"maxDepth":16,"maxNodes":10000,"maxBytes":1000000}',
    },
    operations: 0,
    streams: [],
  },
  reflection: {
    identity: {
      fingerprint:
        '{"shape":{"nested":{"Defaults":{"fields":{"f":{"type":"float","id":1,"options":{"default":0}},"d":{"type":"double","id":2,"options":{"default":0}}}}}},"message":".Defaults"}',
      provider: 'test-builders/protobufjs@8.8.0/v1',
      configuration:
        '{"profile":"defaults","listLength":2,"maxDepth":16,"maxNodes":10000,"maxBytes":1000000}',
    },
    operations: 0,
    streams: [],
  },
  unrelated: {
    identity: {
      fingerprint:
        '{"shape":{"nested":{"Other":{"edition":"proto2","fields":{"unused":{"type":"float","id":1,"options":{"default":0}}}},"Selected":{"edition":"proto2","fields":{"id":{"type":"int32","id":1},"name":{"type":"string","id":2}}}}},"message":".Selected"}',
      provider: 'test-builders/protobufjs@8.8.0/v1',
      configuration:
        '{"profile":"random","listLength":2,"maxDepth":16,"maxNodes":10000,"maxBytes":1000000}',
    },
    operations: 4,
    streams: [['["s9:.Selected","s2:id"]', 2]],
    sequences: [
      [
        '["s9:.Selected","s4:name"]|s6:string',
        {
          start: 0,
          step: 1,
          index: 2,
        },
      ],
    ],
    next: [
      {
        id: 635,
        name: 'value-2',
      },
      {
        id: -1,
        name: 'value-3',
      },
      {
        id: 68,
        name: 'value-4',
      },
      {
        id: 486,
        name: 'value-5',
      },
      {
        id: -90,
        name: 'value-6',
      },
    ],
  },
  integer: {
    identity: {
      fingerprint:
        '{"shape":{"nested":{"Selected":{"edition":"proto2","fields":{"i":{"type":"int32","id":1,"options":{"default":0}}}}}},"message":".Selected"}',
      provider: 'test-builders/protobufjs@8.8.0/v1',
      configuration:
        '{"profile":"defaults","listLength":2,"maxDepth":16,"maxNodes":10000,"maxBytes":1000000}',
    },
    operations: 0,
    streams: [],
    next: [
      {
        i: 0,
      },
      {
        i: 0,
      },
      {
        i: 0,
      },
      {
        i: 0,
      },
      {
        i: 0,
      },
    ],
  },
  ordinary: {
    identity: {
      fingerprint:
        '{"shape":{"nested":{"State":{"values":{"NONE":0,"READY":1}},"Selected":{"fields":{"id":{"type":"int32","id":1},"state":{"type":"State","id":2}}}}},"message":".Selected"}',
      provider: 'test-builders/protobufjs@8.8.0/v1',
      configuration:
        '{"profile":"random","listLength":2,"maxDepth":16,"maxNodes":10000,"maxBytes":1000000}',
    },
    operations: 4,
    streams: [
      ['["s9:.Selected","s2:id"]', 2],
      ['["s9:.Selected","s5:state"]', 2],
    ],
    next: [
      {
        id: 635,
      },
      {
        id: -1,
      },
      {
        id: 68,
      },
      {
        id: 486,
      },
      {
        id: -90,
        state: 1,
      },
    ],
  },
};
const checkpoint = (entry) => ({
  format: 'test-builders/session',
  version: 1,
  algorithm: 'splitmix64-fnv1a64-utf16-v1',
  settings: {
    ...entry.identity,
    seedToken: 'n:42',
    referenceTime: '2000-01-01T00:00:00.000Z',
    maxOperations: 1_000_000,
    maxKeys: 10_000,
    maxUniqueValues: 100_000,
    maxAttempts: 100,
  },
  scope: [],
  operations: entry.operations,
  streams: entry.streams,
  sequences: entry.sequences ?? [],
  unique: [],
});
const text = (value) =>
  `syntax = "proto2"; message Defaults { optional float f=1 [default=${value}]; optional double d=2 [default=${value}]; }`;
const reflect = (value, edition) => ({
  nested: {
    Defaults: {
      ...(edition ? { edition } : {}),
      fields: {
        f: { type: 'float', id: 1, options: { default: value } },
        d: { type: 'double', id: 2, options: { default: value } },
      },
    },
  },
});
const unrelated = (value) =>
  `syntax = "proto2"; message Other { optional float unused=1 [default=${value}]; } message Selected { optional int32 id=1; optional string name=2; }`;
const integer = (value) =>
  `syntax = "proto2"; message Selected { optional int32 i=1 [default=${value}]; }`;
const ordinary = `syntax = "proto3"; enum State { NONE=0; READY=1; } message Selected { int32 id=1; State state=2; }`;
const make = (source, profile = 'defaults', name = 'Defaults') =>
  protobufAdapter(source, name, { profile });
const wire = (adapter, value) => Buffer.from(adapter.encode(value)).toString('hex');
const snapshot = (session) => JSON.parse(JSON.stringify(session.snapshot()));
const native = (source, name = 'Defaults') => {
  const root =
    typeof source === 'string' ? protobuf.parse(source).root : protobuf.Root.fromJSON(source);
  root.resolveAll();
  return root.lookupType(name);
};
const assertNative = (adapter, source, expected, expectedWire, value) => {
  assert.deepEqual(value, expected);
  assert.equal(adapter.check(value), true);
  const type = native(source);
  assert.equal(type.verify(value), null);
  assert.equal(
    Buffer.from(type.encode(type.fromObject(value)).finish()).toString('hex'),
    expectedWire
  );
  assert.equal(wire(adapter, value), expectedWire);
  assert.deepEqual(adapter.decode(adapter.encode(value)), expected);
};
const variants = {
  signed: [
    [text('0.0'), { f: 0, d: 0 }, '0d00000000110000000000000000'],
    [text('-0.0'), { f: -0, d: -0 }, '0d00000080110000000000000080'],
  ],
  special: [
    [text('inf'), { f: Infinity, d: Infinity }, '0d0000807f11000000000000f07f'],
    [text('-inf'), { f: -Infinity, d: -Infinity }, '0d000080ff11000000000000f0ff'],
    [text('nan'), { f: NaN, d: NaN }, '0d0000c07f11000000000000f87f'],
    [reflect(null, 'proto2'), { f: 0, d: 0 }, '0d00000000110000000000000000'],
  ],
  reflection: [
    [reflect(0), {}, ''],
    [reflect(-0), { f: -0, d: -0 }, '0d00000080110000000000000080'],
  ],
};
describe('Protobuf signed and nonfinite default producer identities', () => {
  for (const [name, sources] of Object.entries(variants)) {
    it(`${name}: old ambiguous checkpoint rejected for every variant; new identities pairwise distinct`, () => {
      const adapters = sources.map(([source]) => make(source));
      assert.equal(new Set(adapters.map((a) => a.identity.fingerprint)).size, adapters.length);
      const checkpoints = adapters.map((adapter, index) => {
        const [source, expected, expectedWire] = sources[index];
        assert.match(adapter.identity.fingerprint, /^protobuf-numeric-defaults-v1:/);
        assert.throws(() => restoreSession(checkpoint(historical[name]), adapter.identity), {
          code: 'INVALID_SESSION_REPLAY',
        });
        const session = adapter.session(42);
        for (let n = 0; n < 2; n++)
          assertNative(adapter, source, expected, expectedWire, adapter.create(session));
        const saved = snapshot(session);
        const restored = restoreSession(saved, adapter.identity);
        const next = Array.from({ length: 5 }, () => adapter.create(session));
        assert.deepEqual(
          Array.from({ length: 5 }, () => adapter.create(restored)),
          next
        );
        next.forEach((v) => assertNative(adapter, source, expected, expectedWire, v));
        return saved;
      });
      for (let a = 0; a < adapters.length; a++)
        for (let b = 0; b < adapters.length; b++) {
          if (a !== b)
            assert.throws(() => restoreSession(checkpoints[a], adapters[b].identity), {
              code: 'INVALID_SESSION_REPLAY',
            });
        }
    });
  }
  it('keeps the affected fingerprint independent of generation profile', () => {
    const source = text('0.0');
    const adapters = ['minimal', 'random', 'boundary', 'defaults'].map((profile) =>
      make(source, profile)
    );
    assert.equal(new Set(adapters.map((a) => a.identity.fingerprint)).size, 1);
    assert.equal(new Set(adapters.map((a) => a.identity.configuration)).size, 4);
    assert.throws(() => restoreSession(checkpoint(historical.signedRandom), adapters[1].identity), {
      code: 'INVALID_SESSION_REPLAY',
    });
  });
  it('finds defaults through reachable nested and recursive message graphs, with distinct field paths', () => {
    const src = (left, right) => `syntax = "proto2";
message Outer { optional Left a=1; optional Right b=2; }
message Left { optional float value=1 [default=${left}]; optional Left next=2; }
message Right { optional float value=1 [default=${right}]; }`;
    const a = protobufAdapter(src('0.0', '-0.0'), 'Outer', { profile: 'defaults', maxDepth: 3 });
    const b = protobufAdapter(src('-0.0', '0.0'), 'Outer', { profile: 'defaults', maxDepth: 3 });
    assert.notEqual(a.identity.fingerprint, b.identity.fingerprint);
    const va = a.create(),
      vb = b.create();
    assert.equal(a.check(va), true);
    assert.equal(b.check(vb), true);
    assert.equal(Object.is(va.a.value, 0), true);
    assert.equal(Object.is(va.b.value, -0), true);
    assert.equal(Object.is(vb.a.value, -0), true);
    assert.equal(Object.is(vb.b.value, 0), true);
    assert.deepEqual(a.decode(a.encode(va)), va);
    assert.deepEqual(b.decode(b.encode(vb)), vb);
    const saved = snapshot(a.session(42));
    assert.throws(() => restoreSession(saved, b.identity), { code: 'INVALID_SESSION_REPLAY' });
  });
  for (const [name, sources, profile] of [
    ['unrelated', [unrelated('0.0'), unrelated('-0.0')], 'random'],
    ['integer', [integer('0'), integer('-0')], 'defaults'],
    ['ordinary', [ordinary], 'random'],
  ]) {
    it(`${name}: preserves unaffected official identity and continuation`, () => {
      for (const source of sources) {
        const adapter = make(source, profile, 'Selected');
        assert.deepEqual(adapter.identity, historical[name].identity);
        const restored = restoreSession(checkpoint(historical[name]), adapter.identity);
        const next = Array.from({ length: 5 }, () => adapter.create(restored));
        assert.deepEqual(next, historical[name].next);
        assert.equal(next.every(adapter.check), true);
      }
    });
  }
});

// Captured from official beta.9: native accepts these scalar collection default options
// but collection elements are drawn independently of them.
const ignoredCollectionHistorical = {
  identity: {
    fingerprint:
      '{"shape":{"nested":{"Defaults":{"edition":"proto2","fields":{"f":{"rule":"repeated","type":"float","id":1,"options":{"default":0}},"d":{"keyType":"string","type":"double","id":2,"options":{"default":0}}}}}},"message":".Defaults"}',
    provider: 'test-builders/protobufjs@8.8.0/v1',
    configuration:
      '{"profile":"defaults","listLength":2,"maxDepth":16,"maxNodes":10000,"maxBytes":1000000}',
  },
  operations: 8,
  streams: [
    ['["s9:.Defaults","s1:d","n:0"]', 2],
    ['["s9:.Defaults","s1:d","n:1"]', 2],
    ['["s9:.Defaults","s1:f","n:0"]', 2],
    ['["s9:.Defaults","s1:f","n:1"]', 2],
  ],
  next: [
    {
      f: [0.40792202949523926, 0.49080565571784973],
      d: {
        key0: 0.5340637025018473,
        key1: 0.36885427195135423,
      },
    },
    {
      f: [0.7202779054641724, 0.35082587599754333],
      d: {
        key0: 0.4891470401064386,
        key1: 0.24755867603555115,
      },
    },
    {
      f: [0.4064770042896271, 0.6035488843917847],
      d: {
        key0: 0.22311022895632526,
        key1: 0.5251702708903985,
      },
    },
    {
      f: [0.5721763968467712, 0.653454601764679],
      d: {
        key0: 0.4526310752144529,
        key1: 0.9259279507007167,
      },
    },
    {
      f: [0.45977583527565, 0.33254584670066833],
      d: {
        key0: 0.7951350055433006,
        key1: 0.6428101632154998,
      },
    },
  ],
};

it('preserves ignored direct scalar repeated/map defaults, while preserving collection draws and native validation', () => {
  for (const z of [0, -0]) {
    const source = {
      nested: {
        Defaults: {
          edition: 'proto2',
          fields: {
            f: { rule: 'repeated', type: 'float', id: 1, options: { default: z } },
            d: { keyType: 'string', type: 'double', id: 2, options: { default: z } },
          },
        },
      },
    };
    const adapter = make(source);
    assert.deepEqual(adapter.identity, ignoredCollectionHistorical.identity);
    const restored = restoreSession(checkpoint(ignoredCollectionHistorical), adapter.identity);
    const values = Array.from({ length: 5 }, () => adapter.create(restored));
    assert.deepEqual(values, ignoredCollectionHistorical.next);
    for (const value of values) {
      assert.equal(adapter.check(value), true);
      assert.equal(native(source).verify(value), null);
      assert.deepEqual(adapter.decode(adapter.encode(value)), value);
    }
  }
});
