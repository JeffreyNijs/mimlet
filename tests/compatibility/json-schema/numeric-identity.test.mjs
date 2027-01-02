import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { restoreSession } from '@mimlet/core';
import {
  clearGeneratorCache,
  configureGeneratorCache,
  jsonSchemaAdapter,
} from '@mimlet/json-schema';

// Captured from the official beta.9 tarball, seed 42, after two draws, cache disabled.
// Both signs produced identical old checkpoints for each case. The common snapshot
// settings below reconstruct those exact captured checkpoint records.
const historical = {
  const: {
    identity: {
      fingerprint: 'json-fnv1a64-v1:14bfdf203643e0ac',
      provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
      configuration: 'json-fnv1a64-v1:39abfb6d9d5533d3',
    },
    operations: 2,
    streams: [
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:14bfdf203643e0ac","s32:json-fnv1a64-v1:39abfb6d9d5533d3"]',
        2,
      ],
    ],
  },
  enum: {
    identity: {
      fingerprint: 'json-fnv1a64-v1:4ef47a34a7ae9da2',
      provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
      configuration: 'json-fnv1a64-v1:84fc212b3101f593',
    },
    operations: 2,
    streams: [
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:4ef47a34a7ae9da2","s32:json-fnv1a64-v1:84fc212b3101f593"]',
        2,
      ],
    ],
  },
  default: {
    identity: {
      fingerprint: 'json-fnv1a64-v1:5ddae2190ac7ef05',
      provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
      configuration: 'json-fnv1a64-v1:a6f088a764dd2b70',
    },
    operations: 2,
    streams: [
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:5ddae2190ac7ef05","s32:json-fnv1a64-v1:a6f088a764dd2b70"]',
        2,
      ],
    ],
  },
  defaultMinimal: {
    identity: {
      fingerprint: 'json-fnv1a64-v1:5ddae2190ac7ef05',
      provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
      configuration: 'json-fnv1a64-v1:39abfb6d9d5533d3',
    },
    operations: 2,
    streams: [
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:5ddae2190ac7ef05","s32:json-fnv1a64-v1:39abfb6d9d5533d3"]',
        2,
      ],
    ],
  },
  examples: {
    identity: {
      fingerprint: 'json-fnv1a64-v1:004ec87bf50fd5c2',
      provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
      configuration: 'json-fnv1a64-v1:d4201d941da6ddc3',
    },
    operations: 2,
    streams: [
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:004ec87bf50fd5c2","s32:json-fnv1a64-v1:d4201d941da6ddc3"]',
        2,
      ],
    ],
  },
  boundary: {
    identity: {
      fingerprint: 'json-fnv1a64-v1:c9b15770a39b802d',
      provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
      configuration: 'json-fnv1a64-v1:42fbbdcfbb8c8c84',
    },
    operations: 4,
    streams: [
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:c9b15770a39b802d","s32:json-fnv1a64-v1:42fbbdcfbb8c8c84","s8:boundary","s0:"]',
        2,
      ],
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:c9b15770a39b802d","s32:json-fnv1a64-v1:42fbbdcfbb8c8c84"]',
        2,
      ],
    ],
  },
  external: {
    identity: {
      fingerprint: 'json-fnv1a64-v1:540df222dc6481cb',
      provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
      configuration: 'json-fnv1a64-v1:39abfb6d9d5533d3',
    },
    operations: 2,
    streams: [
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:540df222dc6481cb","s32:json-fnv1a64-v1:39abfb6d9d5533d3"]',
        2,
      ],
    ],
  },
  custom: {
    identity: {
      fingerprint: 'json-fnv1a64-v1:0e881ad960149a97',
      provider: 'signed-structural/v1',
      configuration: 'json-fnv1a64-v1:39abfb6d9d5533d3',
    },
    operations: 0,
    streams: [],
  },
  structural: {
    identity: {
      fingerprint: 'json-fnv1a64-v1:d9448f4cf0191fb9',
      provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
      configuration: 'json-fnv1a64-v1:84fc212b3101f593',
    },
    operations: 2,
    streams: [
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:d9448f4cf0191fb9","s32:json-fnv1a64-v1:84fc212b3101f593"]',
        2,
      ],
    ],
    next: [
      {
        default: ['JR'],
        minimum: 'N',
      },
      {
        default: ['IPd03btJzz8e9x', 'M'],
        minimum: 'vC0',
      },
      {
        default: [],
        minimum: '9rjw',
      },
      {
        default: ['8pGr7aqMRQIo', 'GMW3Z'],
        minimum: '',
      },
      {
        default: ['i6eK5jtMIPWKXO', 'pLqbv9XpfQAGhKsN'],
        minimum: '',
      },
    ],
  },
  exclusive: {
    identity: {
      fingerprint: 'json-fnv1a64-v1:f68cfd771fbfb830',
      provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
      configuration: 'json-fnv1a64-v1:84fc212b3101f593',
    },
    operations: 2,
    streams: [
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:f68cfd771fbfb830","s32:json-fnv1a64-v1:84fc212b3101f593"]',
        2,
      ],
    ],
    next: [
      6.451805860269815, 7.1665775985457, 1.8245960865169766, 3.1310890475288033,
      1.0865848255343737,
    ],
  },
  unusedRefs: {
    identity: {
      fingerprint: 'json-fnv1a64-v1:bbd4c28e01442246',
      provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
      configuration: 'json-fnv1a64-v1:39abfb6d9d5533d3',
    },
    operations: 2,
    streams: [
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:bbd4c28e01442246","s32:json-fnv1a64-v1:39abfb6d9d5533d3"]',
        2,
      ],
    ],
    next: [1, 2, 3, 1, 7],
  },
  unusedDefs: {
    identity: {
      fingerprint: 'json-fnv1a64-v1:01d838d1b3434add',
      provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
      configuration: 'json-fnv1a64-v1:39abfb6d9d5533d3',
    },
    operations: 2,
    streams: [
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:01d838d1b3434add","s32:json-fnv1a64-v1:39abfb6d9d5533d3"]',
        2,
      ],
    ],
    next: [2, 9, 5, 5, 8],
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
const base = 'https://example.invalid/numeric/';
const rawProvider = {
  id: 'signed-structural/v1',
  generate({ schema }) {
    return Object.is(schema.minItems, -0) ? [1] : [];
  },
};
const cases = {
  const: (z) => [{ type: 'number', const: z }, {}, (value) => value],
  enum: (z) => [{ enum: [{ a: [z] }] }, { profile: 'random' }, (value) => value.a[0]],
  default: (z) => [
    { type: 'object', properties: { value: { type: 'number', default: z } }, required: ['value'] },
    { profile: 'defaults' },
    (value) => value.value,
  ],
  examples: (z) => [{ type: 'number', examples: [z] }, { profile: 'examples' }, (value) => value],
  boundary: (z) => [
    { type: 'number', minimum: z, maximum: z },
    { profile: 'boundary' },
    (value) => value,
  ],
  external: (z) => [
    { $ref: `${base}signed.json` },
    { references: { [`${base}signed.json`]: { type: 'number', const: z } } },
    (value) => value,
  ],
  custom: (z) => [
    { type: 'array', items: { type: 'integer' }, minItems: z },
    { provider: rawProvider },
    (value) => value.length,
  ],
};
const unaffected = {
  structural: (z) => [
    {
      type: 'object',
      required: ['default', 'minimum'],
      properties: {
        default: {
          type: 'array',
          items: { type: 'string', minLength: z },
          minItems: z,
          maxItems: 2,
        },
        minimum: { type: 'string', minLength: z, maxLength: 4 },
      },
      additionalProperties: false,
    },
    { profile: 'random' },
  ],
  exclusive: (z) => [{ type: 'number', exclusiveMinimum: z, maximum: 10 }, { profile: 'random' }],
  unusedRefs: (z) => [
    { type: 'integer', minimum: 1, maximum: 10 },
    { references: { [`${base}signed.json`]: { const: z } } },
  ],
  unusedDefs: (z) => [
    { type: 'integer', minimum: 1, maximum: 10, $defs: { unused: { const: z } } },
    {},
  ],
};
const create = ([schema, options]) => jsonSchemaAdapter(schema, options);
const snapshot = (session) => JSON.parse(JSON.stringify(session.snapshot()));
const native = ([schema, options]) => {
  const validator = new Ajv2020({ strict: false });
  for (const [uri, document] of Object.entries(options.references ?? {}))
    validator.addSchema(document, uri);
  return validator.compile(schema);
};
const assertReplay = (adapter, validate, checkValue) => {
  const session = adapter.session(42);
  for (let n = 0; n < 2; n++) checkValue(adapter.create(session));
  const saved = snapshot(session);
  const next = Array.from({ length: 5 }, () => adapter.create(session));
  const restored = restoreSession(saved, adapter.identity);
  assert.deepEqual(
    Array.from({ length: 5 }, () => adapter.create(restored)),
    next
  );
  assert.equal(
    next.every((value) => validate(value) && adapter.check(value)),
    true
  );
  next.forEach(checkValue);
  return saved;
};

describe('signed numeric schema producer identity', () => {
  afterEach(() => {
    clearGeneratorCache();
    configureGeneratorCache({ maxEntries: 256 });
  });
  for (const [name, make] of Object.entries(cases)) {
    it(`${name}: old ambiguous checkpoint rejected for both signs; new replay stays exact`, () => {
      for (const maxEntries of [0, 256]) {
        configureGeneratorCache({ maxEntries });
        const schemas = [make(0), make(-0)];
        const adapters = schemas.map(create);
        assert.notDeepEqual(adapters[0].identity, adapters[1].identity);
        const saved = adapters.map((adapter, index) => {
          if (['default', 'examples', 'boundary'].includes(name)) {
            assert.equal(adapter.identity.fingerprint, historical[name].identity.fingerprint);
            assert.match(adapter.identity.configuration, /^json-signed-zero-hints-v1:/);
          } else {
            assert.match(adapter.identity.fingerprint, /^json-signed-zero-v1:/);
          }
          assert.throws(() => restoreSession(checkpoint(historical[name]), adapter.identity), {
            code: 'INVALID_SESSION_REPLAY',
          });
          const validate = native(schemas[index]);
          return assertReplay(adapter, validate, (value) => {
            assert.equal(validate(value), true);
            assert.equal(adapter.check(value), true);
            if (name === 'custom') assert.equal(schemas[index][2](value), index);
            else assert.equal(Object.is(schemas[index][2](value), index === 0 ? 0 : -0), true);
          });
        });
        assert.throws(() => restoreSession(saved[0], adapters[1].identity), {
          code: 'INVALID_SESSION_REPLAY',
        });
        assert.throws(() => restoreSession(saved[1], adapters[0].identity), {
          code: 'INVALID_SESSION_REPLAY',
        });
        // A fresh cache hit must not borrow the other sign's prepared identity/candidate.
        assert.deepEqual(
          schemas.map(create).map((a) => a.identity),
          adapters.map((a) => a.identity)
        );
      }
    });
  }
  for (const [name, make] of Object.entries(unaffected)) {
    it(`${name}: unaffected official checkpoint/seed sequence preserved for both signs`, () => {
      for (const maxEntries of [0, 256]) {
        configureGeneratorCache({ maxEntries });
        for (const z of [0, -0]) {
          const adapter = create(make(z));
          assert.deepEqual(adapter.identity, historical[name].identity);
          const restored = restoreSession(checkpoint(historical[name]), adapter.identity);
          const values = Array.from({ length: 5 }, () => adapter.create(restored));
          assert.deepEqual(values, historical[name].next);
          assert.equal(values.every(adapter.check), true);
        }
      }
    });
  }
  it('versions only the profile that observes a default annotation', () => {
    const profiles = ['minimal', 'random', 'boundary', 'defaults', 'examples', 'realistic'];
    const adapters = [0, -0].map((z) =>
      profiles.map((profile) => jsonSchemaAdapter(cases.default(z)[0], { profile }))
    );
    for (const [index, profile] of profiles.entries()) {
      const [a, b] = adapters.map((list) => list[index]);
      assert.equal(a.identity.fingerprint, historical.default.identity.fingerprint);
      assert.equal(b.identity.fingerprint, historical.default.identity.fingerprint);
      if (profile === 'defaults') {
        assert.notEqual(a.identity.configuration, b.identity.configuration);
      } else {
        assert.deepEqual(a.identity, b.identity);
      }
    }
  });
  it('escapes schema/data paths, ignores insertion order in the fingerprint, and uses an unambiguous domain', () => {
    const first = { const: { 'a/b': -0, 'a~b': 0, nested: [{ default: -0, minimum: 0 }] } };
    const reordered = { const: { nested: [{ minimum: 0, default: -0 }], 'a~b': 0, 'a/b': -0 } };
    const swapped = { const: { 'a/b': 0, 'a~b': -0, nested: [{ default: -0, minimum: 0 }] } };
    const a = jsonSchemaAdapter(first),
      b = jsonSchemaAdapter(reordered),
      c = jsonSchemaAdapter(swapped);
    assert.equal(a.identity.fingerprint, b.identity.fingerprint);
    assert.notEqual(a.identity.fingerprint, c.identity.fingerprint);
    assert.equal(Object.is(a.create()['a/b'], -0), true);
    assert.equal(Object.is(c.create()['a~b'], -0), true);
    const ordinary = jsonSchemaAdapter({
      const: { 'a/b': 'negative-zero', 'a~b': 'positive-zero', numeric: 'json-signed-zero-v1:' },
    });
    assert.match(ordinary.identity.fingerprint, /^json-fnv1a64-v1:/);
  });
  it('includes otherwise-unused raw reference values when an explicit provider observes them', () => {
    const provider = {
      id: 'signed-reference/v1',
      generate({ references }) {
        return references[`${base}signed.json`].const;
      },
    };
    const make = (z) =>
      jsonSchemaAdapter(
        { type: 'number' },
        { provider, references: { [`${base}signed.json`]: { const: z } } }
      );
    const plus = make(0),
      minus = make(-0);
    assert.notEqual(plus.identity.fingerprint, minus.identity.fingerprint);
    assert.equal(Object.is(plus.create(), 0), true);
    assert.equal(Object.is(minus.create(), -0), true);
    assert.throws(() => restoreSession(snapshot(plus.session()), minus.identity), {
      code: 'INVALID_SESSION_REPLAY',
    });
  });
  it('detects signed data in recursive definitions and nested supplied reference scopes', () => {
    const recursive = (z) =>
      jsonSchemaAdapter({
        $defs: {
          node: {
            type: 'object',
            properties: { value: { const: z }, next: { $ref: '#/$defs/node' } },
            required: ['value'],
          },
        },
        $ref: '#/$defs/node',
      });
    const external = (z) =>
      jsonSchemaAdapter(
        { $id: `${base}root.json`, $ref: 'sub/container.json' },
        {
          references: {
            [`${base}sub/container.json`]: {
              $id: `${base}sub/container.json`,
              $defs: { value: { const: z } },
              $ref: '#/$defs/value',
            },
          },
        }
      );
    for (const [make, inspect] of [
      [recursive, (v) => v.value],
      [external, (v) => v],
    ]) {
      const plus = make(0),
        minus = make(-0);
      assert.notEqual(plus.identity.fingerprint, minus.identity.fingerprint);
      const a = plus.create(),
        b = minus.create();
      assert.equal(plus.check(a), true);
      assert.equal(minus.check(b), true);
      assert.equal(Object.is(inspect(a), 0), true);
      assert.equal(Object.is(inspect(b), -0), true);
    }
  });
});

// Additional captured official beta.9 checkpoints for custom assertion constraints and annotations.
const assertionHistorical = {
  assertion: [
    {
      identity: {
        fingerprint: 'json-fnv1a64-v1:266b728feebd0e4e',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:813442845760e1d0',
      },
      operations: 2,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:266b728feebd0e4e","s32:json-fnv1a64-v1:813442845760e1d0"]',
          2,
        ],
      ],
      next: [2, 2, 2, 2, 2],
    },
    {
      identity: {
        fingerprint: 'json-fnv1a64-v1:266b728feebd0e4e',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:813442845760e1d0',
      },
      operations: 10,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:266b728feebd0e4e","s32:json-fnv1a64-v1:813442845760e1d0"]',
          10,
        ],
      ],
      next: [1, 1, 1, 1, 1],
    },
  ],
  referenceAssertion: [
    {
      identity: {
        fingerprint: 'json-fnv1a64-v1:06b36464a0dae1c7',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:813442845760e1d0',
      },
      operations: 4,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:06b36464a0dae1c7","s32:json-fnv1a64-v1:813442845760e1d0"]',
          4,
        ],
      ],
      next: [2, 2, 2, 2, 2],
    },
    {
      identity: {
        fingerprint: 'json-fnv1a64-v1:06b36464a0dae1c7',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:813442845760e1d0',
      },
      operations: 3,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:06b36464a0dae1c7","s32:json-fnv1a64-v1:813442845760e1d0"]',
          3,
        ],
      ],
      next: [1, 1, 1, 1, 1],
    },
  ],
  annotation: [
    {
      identity: {
        fingerprint: 'json-fnv1a64-v1:9561f874e727539b',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:f739ed04afd4f071',
      },
      operations: 2,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:9561f874e727539b","s32:json-fnv1a64-v1:f739ed04afd4f071"]',
          2,
        ],
      ],
      next: [
        {
          'x-sign': 1,
          other: 1,
        },
        {
          'x-sign': 1,
          other: 2,
        },
        {
          'x-sign': 1,
          other: 2,
        },
        {
          'x-sign': 2,
          other: 1,
        },
        {
          'x-sign': 2,
          other: 2,
        },
      ],
    },
    {
      identity: {
        fingerprint: 'json-fnv1a64-v1:9561f874e727539b',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:f739ed04afd4f071',
      },
      operations: 2,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:9561f874e727539b","s32:json-fnv1a64-v1:f739ed04afd4f071"]',
          2,
        ],
      ],
      next: [
        {
          'x-sign': 1,
          other: 1,
        },
        {
          'x-sign': 1,
          other: 2,
        },
        {
          'x-sign': 1,
          other: 2,
        },
        {
          'x-sign': 2,
          other: 1,
        },
        {
          'x-sign': 2,
          other: 2,
        },
      ],
    },
  ],
};

describe('custom assertion signed constraints', () => {
  const keyword = (constraint, value) =>
    Object.is(constraint.zero, -0) ? value === 1 : value === 2;
  const options = {
    keywords: { 'x-sign': keyword },
    extensionIdentity: 'sign-validator/v1',
    maxAttempts: 100,
  };
  const doc = (z) => ({ type: 'integer', enum: [1, 2], 'x-sign': { zero: z } });
  const uri = `${base}assertion.json`;
  afterEach(() => {
    clearGeneratorCache();
    configureGeneratorCache({ maxEntries: 256 });
  });
  for (const [name, make] of [
    ['assertion', (z) => jsonSchemaAdapter(doc(z), options)],
    [
      'referenceAssertion',
      (z) => jsonSchemaAdapter({ $ref: uri }, { ...options, references: { [uri]: doc(z) } }),
    ],
  ]) {
    it(`${name}: rejects both historical constraints and replays its own value`, () => {
      for (const maxEntries of [0, 256]) {
        configureGeneratorCache({ maxEntries });
        const adapters = [make(0), make(-0)];
        assert.notEqual(adapters[0].identity.fingerprint, adapters[1].identity.fingerprint);
        for (const [index, adapter] of adapters.entries()) {
          const expected = index === 0 ? 2 : 1;
          assert.equal(adapter.check(expected), true);
          assert.equal(adapter.check(3 - expected), false);
          for (const entry of assertionHistorical[name]) {
            assert.throws(() => restoreSession(checkpoint(entry), adapter.identity), {
              code: 'INVALID_SESSION_REPLAY',
            });
          }
          const saved = assertReplay(
            adapter,
            (v) => v === expected,
            (v) => assert.equal(v, expected)
          );
          assert.throws(() => restoreSession(saved, adapters[1 - index].identity), {
            code: 'INVALID_SESSION_REPLAY',
          });
        }
      }
    });
  }
  it('uses the raw nested assertion, beyond ordinary annotations and property-name data', () => {
    const make = (z) =>
      jsonSchemaAdapter(
        {
          type: 'object',
          properties: {
            'x-sign': { type: 'integer', enum: [1, 2] },
            other: { type: 'integer', enum: [1, 2], 'x-note': { 'x-sign': { zero: z } } },
          },
          required: ['x-sign', 'other'],
          additionalProperties: false,
        },
        { ...options, annotations: ['x-note'] }
      );
    for (const maxEntries of [0, 256]) {
      configureGeneratorCache({ maxEntries });
      for (const [index, z] of [0, -0].entries()) {
        const adapter = make(z),
          historical = assertionHistorical.annotation[index];
        assert.deepEqual(adapter.identity, historical.identity);
        const restored = restoreSession(checkpoint(historical), adapter.identity);
        assert.deepEqual(
          Array.from({ length: 5 }, () => adapter.create(restored)),
          historical.next
        );
      }
    }
  });
  it('ignores inactive custom annotations, property names and unreachable assertions without references', () => {
    const make = (z) =>
      jsonSchemaAdapter(
        {
          type: 'object',
          properties: { 'x-sign': { type: 'string', minLength: z } },
          required: ['x-sign'],
          $defs: { unused: doc(z) },
          contentSchema: doc(z),
        },
        { ...options, references: { [uri]: doc(z) } }
      );
    const [a, b] = [make(0), make(-0)];
    assert.deepEqual(a.identity, b.identity);
    assert.match(a.identity.fingerprint, /^json-fnv1a64-v1:/);
    assert.deepEqual(a.create(a.session(42)), b.create(b.session(42)));
  });
  it('tracks a custom assertion beneath a contentSchema when expressly referenced', () => {
    const make = (z) =>
      jsonSchemaAdapter({ contentSchema: doc(z), $ref: '#/contentSchema' }, options);
    const [a, b] = [make(0), make(-0)];
    assert.notEqual(a.identity.fingerprint, b.identity.fingerprint);
    assert.equal(a.create(), 2);
    assert.equal(b.create(), 1);
    assert.equal(a.check(1), false);
    assert.equal(b.check(2), false);
  });
  it('visits local definitions, nested property assertions and older tuple/dependency positions', () => {
    const cases = [
      (z) => jsonSchemaAdapter({ $defs: { child: doc(z) }, $ref: '#/$defs/child' }, options),
      (z) =>
        jsonSchemaAdapter(
          { type: 'object', properties: { child: doc(z) }, required: ['child'] },
          options
        ),
      (z) =>
        jsonSchemaAdapter(
          {
            $schema: 'http://json-schema.org/draft-07/schema#',
            type: 'array',
            items: [doc(z)],
            minItems: 1,
            maxItems: 1,
          },
          options
        ),
      (z) =>
        jsonSchemaAdapter(
          {
            $schema: 'http://json-schema.org/draft-07/schema#',
            type: 'object',
            properties: { child: { enum: [1, 2] } },
            required: ['child'],
            dependencies: { child: { properties: { child: doc(z) } } },
          },
          options
        ),
    ];
    for (const make of cases) {
      const [a, b] = [make(0), make(-0)];
      assert.notEqual(a.identity.fingerprint, b.identity.fingerprint);
      for (const [index, adapter] of [a, b].entries()) {
        const value = adapter.create();
        const actual = Array.isArray(value)
          ? value[0]
          : typeof value === 'object'
            ? value.child
            : value;
        assert.equal(actual, index === 0 ? 2 : 1);
        assert.equal(adapter.check(value), true);
      }
    }
  });
});

// Additional actual official beta.9 snapshots captured with seed 42, after two draws.
const profileHistorical = {
  defaultMinimal: {
    identity: {
      fingerprint: 'json-fnv1a64-v1:5ddae2190ac7ef05',
      provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
      configuration: 'json-fnv1a64-v1:39abfb6d9d5533d3',
    },
    operations: 2,
    streams: [
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:5ddae2190ac7ef05","s32:json-fnv1a64-v1:39abfb6d9d5533d3"]',
        2,
      ],
    ],
    next: [
      {
        value: 542.2005103901029,
      },
      {
        value: 109.8589850589633,
      },
      {
        value: -625.044365413487,
      },
      {
        value: -66.24307157471776,
      },
      {
        value: 213.82376179099083,
      },
    ],
  },
  exampleRandom: {
    identity: {
      fingerprint: 'json-fnv1a64-v1:004ec87bf50fd5c2',
      provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
      configuration: 'json-fnv1a64-v1:84fc212b3101f593',
    },
    operations: 2,
    streams: [
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:004ec87bf50fd5c2","s32:json-fnv1a64-v1:84fc212b3101f593"]',
        2,
      ],
    ],
    next: [
      -946.9372518360615, 525.4344665445387, 982.7118068933487, -458.1746975891292,
      648.1687077321112,
    ],
  },
  exampleRealistic: {
    identity: {
      fingerprint: 'json-fnv1a64-v1:004ec87bf50fd5c2',
      provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
      configuration: 'json-fnv1a64-v1:1bb050fbc57426fe',
    },
    operations: 2,
    streams: [
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:004ec87bf50fd5c2","s32:json-fnv1a64-v1:1bb050fbc57426fe"]',
        2,
      ],
    ],
    next: [0, 0, 0, 0, 0],
  },
  boundRandom: {
    identity: {
      fingerprint: 'json-fnv1a64-v1:f9f79dc161a8116f',
      provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
      configuration: 'json-fnv1a64-v1:84fc212b3101f593',
    },
    operations: 2,
    streams: [
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:f9f79dc161a8116f","s32:json-fnv1a64-v1:84fc212b3101f593"]',
        2,
      ],
    ],
    next: [65, 74, 104, 4, 101],
  },
  boundExternal: {
    identity: {
      fingerprint: 'json-fnv1a64-v1:61789bd6f6c05317',
      provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
      configuration: 'json-fnv1a64-v1:42fbbdcfbb8c8c84',
    },
    operations: 4,
    streams: [
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:61789bd6f6c05317","s32:json-fnv1a64-v1:42fbbdcfbb8c8c84","s8:boundary","s0:"]',
        2,
      ],
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:61789bd6f6c05317","s32:json-fnv1a64-v1:42fbbdcfbb8c8c84"]',
        2,
      ],
    ],
    next: [0, 0, 0, 0, 0],
  },
  boundExcluded: {
    identity: {
      fingerprint: 'json-fnv1a64-v1:2d7d43595e0eaaa0',
      provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
      configuration: 'json-fnv1a64-v1:42fbbdcfbb8c8c84',
    },
    operations: 5,
    streams: [
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:2d7d43595e0eaaa0","s32:json-fnv1a64-v1:42fbbdcfbb8c8c84","s8:boundary","s0:"]',
        2,
      ],
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:2d7d43595e0eaaa0","s32:json-fnv1a64-v1:42fbbdcfbb8c8c84"]',
        3,
      ],
    ],
    next: [1, 1, 1, 1, 0.21118493610993044],
  },
  boundMultiple: {
    identity: {
      fingerprint: 'json-fnv1a64-v1:cdb3292702bc44dd',
      provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
      configuration: 'json-fnv1a64-v1:42fbbdcfbb8c8c84',
    },
    operations: 4,
    streams: [
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:cdb3292702bc44dd","s32:json-fnv1a64-v1:42fbbdcfbb8c8c84","s8:boundary","s0:"]',
        2,
      ],
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:cdb3292702bc44dd","s32:json-fnv1a64-v1:42fbbdcfbb8c8c84"]',
        2,
      ],
    ],
    next: [2, 4, 6, 4, 8],
  },
  boundTypeUnion: {
    identity: {
      fingerprint: 'json-fnv1a64-v1:f8bd45db5c777f99',
      provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
      configuration: 'json-fnv1a64-v1:42fbbdcfbb8c8c84',
    },
    operations: 4,
    streams: [
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:f8bd45db5c777f99","s32:json-fnv1a64-v1:42fbbdcfbb8c8c84","s8:boundary","s0:"]',
        2,
      ],
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:f8bd45db5c777f99","s32:json-fnv1a64-v1:42fbbdcfbb8c8c84"]',
        2,
      ],
    ],
    next: [4.2792317806743085, null, 6.1522477911785245, 7.872763290069997, 6.171407417859882],
  },
  defaultWithConst: {
    identity: {
      fingerprint: 'json-fnv1a64-v1:ce2f0631a7b3d806',
      provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
      configuration: 'json-fnv1a64-v1:a6f088a764dd2b70',
    },
    operations: 2,
    streams: [
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:ce2f0631a7b3d806","s32:json-fnv1a64-v1:a6f088a764dd2b70"]',
        2,
      ],
    ],
    next: [1, 1, 1, 1, 1],
  },
  examplesWithEnum: {
    identity: {
      fingerprint: 'json-fnv1a64-v1:08b65b301710fab2',
      provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
      configuration: 'json-fnv1a64-v1:d4201d941da6ddc3',
    },
    operations: 2,
    streams: [
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:08b65b301710fab2","s32:json-fnv1a64-v1:d4201d941da6ddc3"]',
        2,
      ],
    ],
    next: [1, 2, 2, 2, 2],
  },
  boundLocal: {
    identity: {
      fingerprint: 'json-fnv1a64-v1:d7cb5b6d89f4c715',
      provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
      configuration: 'json-fnv1a64-v1:42fbbdcfbb8c8c84',
    },
    operations: 6,
    streams: [
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:d7cb5b6d89f4c715","s32:json-fnv1a64-v1:42fbbdcfbb8c8c84","s8:boundary","s0:"]',
        2,
      ],
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:d7cb5b6d89f4c715","s32:json-fnv1a64-v1:42fbbdcfbb8c8c84","s8:boundary","s8:/$defs/n"]',
        2,
      ],
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:d7cb5b6d89f4c715","s32:json-fnv1a64-v1:42fbbdcfbb8c8c84"]',
        2,
      ],
    ],
    next: [0, 0, 0, 0, 0],
  },
  contentConst: {
    identity: {
      fingerprint: 'json-fnv1a64-v1:4f12b91bb5daf121',
      provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
      configuration: 'json-fnv1a64-v1:84fc212b3101f593',
    },
    operations: 2,
    streams: [
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:4f12b91bb5daf121","s32:json-fnv1a64-v1:84fc212b3101f593"]',
        2,
      ],
    ],
    next: [6, 8, 5, 7, 8],
  },
  contentDefault: {
    identity: {
      fingerprint: 'json-fnv1a64-v1:3f04108f66449884',
      provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
      configuration: 'json-fnv1a64-v1:a6f088a764dd2b70',
    },
    operations: 2,
    streams: [
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:3f04108f66449884","s32:json-fnv1a64-v1:a6f088a764dd2b70"]',
        2,
      ],
    ],
    next: [1, 3, 3, 1, 2],
  },
  contentBounds: {
    identity: {
      fingerprint: 'json-fnv1a64-v1:84af0a044e9b5d99',
      provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
      configuration: 'json-fnv1a64-v1:42fbbdcfbb8c8c84',
    },
    operations: 6,
    streams: [
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:84af0a044e9b5d99","s32:json-fnv1a64-v1:42fbbdcfbb8c8c84","s8:boundary","s0:"]',
        2,
      ],
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:84af0a044e9b5d99","s32:json-fnv1a64-v1:42fbbdcfbb8c8c84","s8:boundary","s14:/contentSchema"]',
        2,
      ],
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:84af0a044e9b5d99","s32:json-fnv1a64-v1:42fbbdcfbb8c8c84"]',
        2,
      ],
    ],
    next: [1, 1, 10, 10, 1],
  },
  contentRefConst: {
    identity: {
      fingerprint: 'json-fnv1a64-v1:80311881bf6eb2d0',
      provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
      configuration: 'json-fnv1a64-v1:84fc212b3101f593',
    },
    operations: 2,
    streams: [
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:80311881bf6eb2d0","s32:json-fnv1a64-v1:84fc212b3101f593"]',
        2,
      ],
    ],
    next: [0, 0, 0, 0, 0],
  },
  contentRefDefault: {
    identity: {
      fingerprint: 'json-fnv1a64-v1:4b591e70108c3de9',
      provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
      configuration: 'json-fnv1a64-v1:a6f088a764dd2b70',
    },
    operations: 2,
    streams: [
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:4b591e70108c3de9","s32:json-fnv1a64-v1:a6f088a764dd2b70"]',
        2,
      ],
    ],
    next: [0, 0, 0, 0, 0],
  },
  contentRefBounds: {
    identity: {
      fingerprint: 'json-fnv1a64-v1:56dc4a5d3c984088',
      provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
      configuration: 'json-fnv1a64-v1:42fbbdcfbb8c8c84',
    },
    operations: 6,
    streams: [
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:56dc4a5d3c984088","s32:json-fnv1a64-v1:42fbbdcfbb8c8c84","s8:boundary","s0:"]',
        2,
      ],
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:56dc4a5d3c984088","s32:json-fnv1a64-v1:42fbbdcfbb8c8c84","s8:boundary","s14:/contentSchema"]',
        2,
      ],
      [
        '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:56dc4a5d3c984088","s32:json-fnv1a64-v1:42fbbdcfbb8c8c84"]',
        2,
      ],
    ],
    next: [0, 0, 0, 0, 0],
  },
};

describe('profile-active signed hint identity', () => {
  const cases = {
    defaultMinimal: (z) => [
      {
        type: 'object',
        properties: { value: { type: 'number', default: z } },
        required: ['value'],
      },
      { profile: 'minimal' },
    ],
    exampleRandom: (z) => [{ type: 'number', examples: [z] }, { profile: 'random' }],
    exampleRealistic: (z) => [{ type: 'number', examples: [z] }, { profile: 'realistic' }],
    boundRandom: (z) => [{ type: 'integer', minimum: z, maximum: 120 }, { profile: 'random' }],
    boundExternal: (z) => [
      { $ref: base + 'bound.json' },
      {
        profile: 'boundary',
        references: { [base + 'bound.json']: { type: 'integer', minimum: z, maximum: z } },
      },
    ],
    boundExcluded: (z) => [
      { type: 'number', minimum: z, exclusiveMinimum: 0, maximum: 1 },
      { profile: 'boundary' },
    ],
    boundMultiple: (z) => [
      { type: 'number', minimum: z, maximum: 10, multipleOf: 2 },
      { profile: 'boundary' },
    ],
    boundTypeUnion: (z) => [
      { type: ['number', 'null'], minimum: z, maximum: 10 },
      { profile: 'boundary' },
    ],
    defaultWithConst: (z) => [{ type: 'number', const: 1, default: z }, { profile: 'defaults' }],
    examplesWithEnum: (z) => [
      { type: 'number', enum: [1, 2], examples: [z] },
      { profile: 'examples' },
    ],
    boundLocal: (z) => [
      { $defs: { n: { type: 'number', minimum: z, maximum: z } }, $ref: '#/$defs/n' },
      { profile: 'boundary' },
    ],
    contentConst: (z) => [
      { type: 'integer', minimum: 1, maximum: 10, contentSchema: { const: z } },
      { profile: 'random' },
    ],
    contentDefault: (z) => [
      { type: 'integer', minimum: 1, maximum: 10, contentSchema: { type: 'number', default: z } },
      { profile: 'defaults' },
    ],
    contentBounds: (z) => [
      {
        type: 'integer',
        minimum: 1,
        maximum: 10,
        contentSchema: { type: 'number', minimum: z, maximum: z },
      },
      { profile: 'boundary' },
    ],
    contentRefConst: (z) => [
      { contentSchema: { const: z }, $ref: '#/contentSchema' },
      { profile: 'random' },
    ],
    contentRefDefault: (z) => [
      { contentSchema: { type: 'number', default: z }, $ref: '#/contentSchema' },
      { profile: 'defaults' },
    ],
    contentRefBounds: (z) => [
      { contentSchema: { type: 'number', minimum: z, maximum: z }, $ref: '#/contentSchema' },
      { profile: 'boundary' },
    ],
  };
  afterEach(() => {
    clearGeneratorCache();
    configureGeneratorCache({ maxEntries: 256 });
  });
  for (const [name, make] of Object.entries(cases)) {
    const fingerprinted = name === 'contentRefConst';
    const affected =
      fingerprinted ||
      ['exampleRealistic', 'boundLocal', 'contentRefDefault', 'contentRefBounds'].includes(name);
    it(`${name}: ${affected ? 'rejects ambiguous historical hint' : 'retains historical identity and exact continuation'}`, () => {
      for (const maxEntries of [0, 256]) {
        configureGeneratorCache({ maxEntries });
        for (const order of [
          [0, -0],
          [-0, 0],
        ]) {
          clearGeneratorCache();
          const adapters = order.map((z) => jsonSchemaAdapter(...make(z)));
          const record = profileHistorical[name];
          for (const [index, a] of adapters.entries()) {
            if (fingerprinted) {
              assert.match(a.identity.fingerprint, /^json-signed-zero-v1:/);
              assert.notEqual(a.identity.fingerprint, adapters[1 - index].identity.fingerprint);
            } else {
              assert.equal(a.identity.fingerprint, record.identity.fingerprint);
            }
            if (affected) {
              if (!fingerprinted) {
                assert.notEqual(
                  a.identity.configuration,
                  adapters[1 - index].identity.configuration
                );
                assert.match(a.identity.configuration, /^json-signed-zero-hints-v1:/);
              }
              assert.throws(() => restoreSession(checkpoint(record), a.identity), {
                code: 'INVALID_SESSION_REPLAY',
              });
              assertReplay(a, a.check, (v) => assert.equal(Object.is(v, order[index]), true));
            } else {
              assert.deepEqual(a.identity, record.identity);
              const restored = restoreSession(checkpoint(record), a.identity);
              assert.deepEqual(
                Array.from({ length: 5 }, () => a.create(restored)),
                record.next
              );
            }
          }
        }
      }
    });
  }
});
