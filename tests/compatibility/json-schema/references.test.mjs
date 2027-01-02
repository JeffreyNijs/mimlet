import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { Ajv } from 'ajv';
import { Ajv2019 } from 'ajv/dist/2019.js';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { restoreSession } from '@mimlet/core';
import {
  clearGeneratorCache,
  configureGeneratorCache,
  fromJsonSchema,
  jsonSchemaAdapter,
  SchemaPreparationError,
} from '@mimlet/json-schema';

const base = 'https://example.invalid/schemas/';
const field = (name, value) => ({
  type: 'object',
  properties: { [name]: value },
  required: [name],
  additionalProperties: false,
});
const pair = (left, right) => ({
  type: 'object',
  properties: { left, right },
  required: ['left', 'right'],
  additionalProperties: false,
});
const root = (schema) => ({ $id: `${base}root.json`, ...schema });
const cases = [
  [
    'one hop',
    root(field('customer', { $ref: 'customer.json' })),
    {
      [`${base}customer.json`]: { const: 'customer' },
    },
    { customer: 'customer' },
  ],
  [
    'multiple hops and retrieval base',
    root({ $ref: 'customer.json' }),
    {
      [`${base}customer.json`]: { $ref: 'id.json' },
      [`${base}id.json`]: { const: 'id' },
    },
    'id',
  ],
  [
    'absolute control',
    root({ $ref: `${base}customer.json` }),
    {
      [`${base}customer.json`]: { $ref: `${base}id.json` },
      [`${base}id.json`]: { const: 'id' },
    },
    'id',
  ],
  [
    'two directories with equal filenames',
    root(pair({ $ref: 'a/doc.json' }, { $ref: 'b/doc.json' })),
    {
      [`${base}a/doc.json`]: { $ref: 'code.json' },
      [`${base}a/code.json`]: { const: 'LEFT' },
      [`${base}b/doc.json`]: { $id: `${base}b/doc.json`, $ref: 'code.json' },
      [`${base}b/code.json`]: { const: 'RIGHT' },
    },
    { left: 'LEFT', right: 'RIGHT' },
  ],
  [
    'own ID differs from retrieval alias',
    root({ $ref: 'alias.json#/$defs/wrapper' }),
    {
      [`${base}alias.json`]: {
        $id: `${base}nested/doc.json`,
        $defs: { wrapper: { $ref: 'code.json' } },
      },
      [`${base}nested/code.json`]: { const: 'CODE' },
      [`${base}code.json`]: { const: 'WRONG' },
    },
    'CODE',
  ],
  [
    'relative-only root ID',
    { $id: 'schemas/root.json', $ref: 'customer.json' },
    {
      'schemas/customer.json': { const: 'CUSTOMER' },
    },
    'CUSTOMER',
  ],
  [
    'relative-only parent segment',
    { $id: 'schemas/root.json', $ref: '../customer.json' },
    {
      'customer.json': { const: 'CUSTOMER' },
    },
    'CUSTOMER',
  ],
  [
    'relative document ID is its own Ajv base',
    { $ref: `${base}alias.json` },
    {
      [`${base}alias.json`]: { $id: 'b/customer.json', $ref: 'code.json' },
      'b/code.json': { const: 'RELATIVE' },
      [`${base}b/code.json`]: { const: 'ABSOLUTE' },
    },
    'RELATIVE',
  ],
  [
    'anonymous root and local fragment',
    {
      $defs: { code: { const: 'ROOT' } },
      ...pair({ $ref: `${base}defs.json#/$defs/wrapper` }, { $ref: '#/$defs/code' }),
    },
    {
      [`${base}defs.json`]: {
        $defs: { code: { const: 'EXT' }, wrapper: { $ref: '#/$defs/code' } },
      },
    },
    { left: 'EXT', right: 'ROOT' },
  ],
  [
    'supplied and root local pointers do not shadow one another',
    root({
      $defs: { code: { const: 'ROOT' } },
      ...pair({ $ref: 'defs.json#/$defs/wrapper' }, { $ref: '#/$defs/code' }),
    }),
    {
      [`${base}defs.json`]: {
        $defs: { code: { const: 'EXT' }, wrapper: { $ref: '#/$defs/code' } },
      },
    },
    { left: 'EXT', right: 'ROOT' },
  ],
  [
    'local-only root',
    root({ $defs: { code: { const: 'ROOT' } }, $ref: '#/$defs/code' }),
    {},
    'ROOT',
  ],
  [
    'root-embedded nested resource',
    root({
      $defs: { nested: { $id: 'nested.json', $defs: { code: { const: 'EMBED' } } } },
      $ref: 'nested.json#/$defs/code',
    }),
    {},
    'EMBED',
  ],
  [
    'root-embedded nested local scope',
    root({
      $defs: {
        code: { const: 'ROOT' },
        nested: {
          $id: 'nested.json',
          $defs: { code: { const: 'EMBED' } },
          ...field('child', { $ref: '#/$defs/code' }),
        },
      },
      $ref: 'nested.json',
    }),
    {},
    { child: 'EMBED' },
  ],
  [
    'nested supplied resource',
    root({ $ref: 'nested.json#/$defs/code' }),
    {
      [`${base}defs.json`]: {
        $defs: { nested: { $id: 'nested.json', $defs: { code: { const: 'EMBED' } } } },
      },
    },
    'EMBED',
  ],
  [
    'escaped and encoded pointers',
    root(pair({ $ref: 'defs.json#/$defs/a~1b~0c' }, { $ref: 'defs.json#/$defs/a%20b' })),
    {
      [`${base}defs.json`]: { $defs: { 'a/b~c': { const: 'ESCAPED' }, 'a b': { const: 'SPACE' } } },
    },
    { left: 'ESCAPED', right: 'SPACE' },
  ],
  [
    'literal percent and hash in keys',
    root(pair({ $ref: 'defs.json#/$defs/a%25b' }, { $ref: 'defs.json#/$defs/a%23b' })),
    {
      [`${base}defs.json`]: { $defs: { 'a%b': { const: 'PERCENT' }, 'a#b': { const: 'HASH' } } },
    },
    { left: 'PERCENT', right: 'HASH' },
  ],
  [
    'draft-07 encoded definitions',
    root({
      $schema: 'http://json-schema.org/draft-07/schema#',
      $ref: 'defs.json#/%64efinitions/code',
    }),
    {
      [`${base}defs.json`]: { definitions: { code: { const: 'D7' } } },
    },
    'D7',
    'draft-07',
  ],
  [
    'draft-07 nested pointer scope',
    root({
      $schema: 'http://json-schema.org/draft-07/schema#',
      $ref: 'defs.json#/definitions/wrapper',
    }),
    {
      [`${base}defs.json`]: {
        definitions: { wrapper: { $ref: '#/definitions/code' }, code: { const: 'D7' } },
      },
    },
    'D7',
    'draft-07',
  ],
  [
    'draft-07 nested definitions preserve literal map names',
    root({
      $schema: 'http://json-schema.org/draft-07/schema#',
      $ref: 'defs.json#/properties/definitions/definitions/value',
    }),
    {
      [`${base}defs.json`]: {
        properties: { definitions: { definitions: { value: { const: 'NESTED' } } } },
      },
    },
    'NESTED',
    'draft-07',
  ],
  [
    'draft-2019-09 relative definitions',
    root({
      $schema: 'https://json-schema.org/draft/2019-09/schema',
      $ref: 'defs.json#/$defs/code',
    }),
    {
      [`${base}defs.json`]: { $defs: { code: { const: 'D19' } } },
    },
    'D19',
    'draft-2019-09',
  ],
  [
    'exact registered aliases rather than guessed normalized filenames',
    { $ref: `${base}alias.json` },
    {
      'https://Example.invalid/schemas/alias.json': { const: 1 },
      [`${base}alias.json`]: { const: 2 },
    },
    2,
  ],
  [
    'relative reference for generated property names',
    root({
      type: 'object',
      additionalProperties: { const: 'value' },
      minProperties: 1,
      maxProperties: 1,
      propertyNames: { $ref: 'names.json' },
    }),
    { [`${base}names.json`]: { type: 'string', const: 'abc' } },
    { abc: 'value' },
  ],
  [
    'local reference for generated property names',
    {
      $defs: { names: { const: 'abc' } },
      type: 'object',
      additionalProperties: { const: 'value' },
      minProperties: 1,
      maxProperties: 1,
      propertyNames: { $ref: '#/$defs/names' },
    },
    {},
    { abc: 'value' },
  ],
  [
    'root ID case with a local pointer',
    {
      $id: 'https://Example.invalid/schemas/root.json',
      $defs: { code: { const: 'ROOT' } },
      ...pair({ $ref: `${base}defs.json#/$defs/wrapper` }, { $ref: '#/$defs/code' }),
    },
    { [`${base}defs.json`]: { $defs: { wrapper: { const: 'EXT' } } } },
    { left: 'EXT', right: 'ROOT' },
  ],
  ...[
    './schemas/root.json',
    'schemas/./root.json',
    'schemas/a/../root.json',
    'https://example.invalid/schemas/./root.json',
    'schemas/root.json',
  ].map((id) => [
    `root self-pointer with exact registered ID ${id}`,
    { $id: id, $defs: { a: { const: 'A' } }, $ref: 'root.json#/$defs/a' },
    {},
    'A',
  ]),
  [
    'relative pointer to a root with a differently cased ID',
    {
      $id: 'https://Example.invalid/schemas/root.json',
      $defs: { code: { const: 'ROOT' } },
      $ref: 'root.json#/$defs/code',
    },
    {},
    'ROOT',
  ],
  [
    'refer to a declared ID rather than its retrieval alias',
    { $ref: `${base}actual.json` },
    { [`${base}alias.json`]: { $id: `${base}actual.json`, const: 'ACTUAL' } },
    'ACTUAL',
  ],
  [
    'literal instance data stays untouched',
    { $id: `${base}root.json`, const: { $ref: 'relative.json', $id: 'literal.json' } },
    {},
    { $ref: 'relative.json', $id: 'literal.json' },
  ],
];

const native = (schema, references, dialect) => {
  const Validator = dialect === 'draft-07' ? Ajv : dialect === 'draft-2019-09' ? Ajv2019 : Ajv2020;
  const validator = new Validator({ strict: false });
  for (const [uri, document] of Object.entries(references)) validator.addSchema(document, uri);
  return validator.compile(schema);
};

describe('offline reference scopes in the packed package', () => {
  afterEach(() => {
    clearGeneratorCache();
    configureGeneratorCache({ maxEntries: 256 });
  });
  for (const [name, schema, references, expected, dialect = 'draft-2020-12'] of cases) {
    it(name, (t) => {
      const fetch = t.mock.method(globalThis, 'fetch', () => {
        throw new Error('Offline only');
      });
      const original = globalThis.structuredClone({ schema, references });
      const validate = native(schema, references, dialect);
      assert.equal(validate(expected), true);
      for (const profile of [
        'minimal',
        'random',
        'realistic',
        'boundary',
        'defaults',
        'examples',
      ]) {
        const options = { references, profile, dialect };
        let identity;
        for (const maxEntries of [0, 256, 256]) {
          configureGeneratorCache({ maxEntries });
          const adapter = jsonSchemaAdapter(schema, options);
          if (identity) assert.deepEqual(adapter.identity, identity);
          identity = adapter.identity;
          const values = fromJsonSchema(schema, options).buildValidatedList(2, adapter.session(42));
          assert.deepEqual(values, [expected, expected]);
          assert.equal(
            values.every((value) => validate(value) && adapter.check(value)),
            true
          );
        }
      }
      assert.deepEqual({ schema, references }, original);
      assert.equal(fetch.mock.callCount(), 0);
    });
  }
  it('preserves lazy invalid reference handling and reports resolved missing URIs', () => {
    const invalid = { $ref: 'defs.json#/$defs/a%ZZ' };
    const options = { references: { 'schemas/broken.json': invalid } };
    assert.equal(jsonSchemaAdapter({ const: 1 }, options).create(), 1);
    assert.throws(
      () => jsonSchemaAdapter({ $id: 'schemas/root.json', $ref: 'broken.json' }, options),
      {
        name: 'SchemaPreparationError',
        code: 'SCHEMA_PREPARATION_FAILED',
        reference: 'schemas/broken.json',
        schemaPath: '/$ref',
      }
    );
    assert.throws(
      () =>
        jsonSchemaAdapter({ $id: 'schemas/root.json', ...field('x', { $ref: 'missing.json' }) }),
      {
        name: 'SchemaPreparationError',
        code: 'SCHEMA_PREPARATION_FAILED',
        missingReference: 'schemas/missing.json',
        schemaPath: '/properties/x/$ref',
      }
    );
    assert.throws(() => jsonSchemaAdapter(root(field('x', invalid))), {
      name: 'SchemaPreparationError',
      code: 'SCHEMA_PREPARATION_FAILED',
      schemaPath: '/properties/x/$ref',
    });
    assert.throws(
      () =>
        jsonSchemaAdapter(
          root({
            $defs: { a: { $id: 'duplicate.json' }, b: { $id: 'duplicate.json' } },
            $ref: 'duplicate.json',
          })
        ),
      SchemaPreparationError
    );
    assert.throws(
      () => jsonSchemaAdapter({ $anchor: 'unsupported', const: 1 }),
      /Unsupported schema keyword/
    );
  });
  it('keeps realistic recursion finite through relative references and replay deterministic', () => {
    const schema = root({ $ref: 'deal.json' });
    const references = {
      [`${base}deal.json`]: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          company: { $ref: 'company.json' },
          owner: { $ref: 'owner.json' },
        },
      },
      [`${base}company.json`]: {
        type: 'object',
        properties: { deals: { type: 'array', items: { $ref: 'deal.json' } } },
      },
      [`${base}owner.json`]: { type: 'object', properties: { name: { type: 'string' } } },
    };
    const adapter = jsonSchemaAdapter(schema, { references, profile: 'realistic' });
    const session = adapter.session(42);
    const value = adapter.create(session);
    assert.deepEqual(Object.keys(value).sort(), ['owner', 'title']);
    assert.equal(typeof value.owner.name, 'string');
    const checkpoint = JSON.parse(JSON.stringify(session.snapshot()));
    const next = Array.from({ length: 5 }, () => adapter.create(session));
    const restored = restoreSession(checkpoint, adapter.identity);
    assert.deepEqual(
      Array.from({ length: 5 }, () => adapter.create(restored)),
      next
    );
  });
  it('keeps root-only resources separate when sharing the same reference validator context', () => {
    configureGeneratorCache({ maxEntries: 256 });
    const references = {
      [`${base}defs.json`]: {
        $defs: { code: { const: 'EXT' }, wrapper: { $ref: '#/$defs/code' } },
      },
    };
    const a = jsonSchemaAdapter(
      {
        $defs: { code: { const: 'A' } },
        ...pair({ $ref: `${base}defs.json#/$defs/wrapper` }, { $ref: '#/$defs/code' }),
      },
      { references }
    );
    const b = jsonSchemaAdapter(
      {
        $defs: { code: { const: 'B' } },
        ...pair({ $ref: `${base}defs.json#/$defs/wrapper` }, { $ref: '#/$defs/code' }),
      },
      { references }
    );
    assert.deepEqual(a.create(), { left: 'EXT', right: 'A' });
    assert.deepEqual(b.create(), { left: 'EXT', right: 'B' });
    assert.deepEqual(a.create(), { left: 'EXT', right: 'A' });
  });
  it('custom providers still receive the original source and reference dictionary', () => {
    const schema = root({ $ref: 'customer.json' });
    const references = { [`${base}customer.json`]: { const: 'CUSTOMER' } };
    const adapter = jsonSchemaAdapter(schema, {
      references,
      provider: {
        id: 'test-provider-v1',
        generate(request) {
          assert.deepEqual(request.schema, schema);
          assert.deepEqual(request.references, references);
          return 'CUSTOMER';
        },
      },
    });
    assert.equal(adapter.create(), 'CUSTOMER');
  });
  it('does not version a root without references because unused documents need projection changes', () => {
    // Captured from the official beta.9 tarball, cache disabled, seed 42.
    const schema = { type: 'integer', minimum: 1, maximum: 10 };
    const references = {
      [`${base}one.json`]: { $ref: 'two.json' },
      [`${base}two.json`]: { const: 'TWO' },
    };
    const cases = [
      ['minimal', '39abfb6d9d5533d3', [6, 10, 5, 2, 6]],
      ['random', '84fc212b3101f593', [9, 1, 10, 8, 8]],
      ['realistic', '1bb050fbc57426fe', [5, 8, 5, 2, 9]],
      ['boundary', '42fbbdcfbb8c8c84', [10, 1, 1, 1, 1]],
      ['defaults', 'a6f088a764dd2b70', [8, 2, 4, 8, 7]],
      ['examples', 'd4201d941da6ddc3', [2, 8, 5, 6, 1]],
    ];
    for (const [profile, configuration, expected] of cases) {
      for (const maxEntries of [0, 256]) {
        configureGeneratorCache({ maxEntries });
        const adapter = jsonSchemaAdapter(schema, { references, profile });
        assert.deepEqual(adapter.identity, {
          fingerprint: 'json-fnv1a64-v1:ab7b4a662de90f28',
          provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
          configuration: `json-fnv1a64-v1:${configuration}`,
        });
        const session = adapter.session(42);
        assert.deepEqual(
          Array.from({ length: 5 }, () => adapter.create(session)),
          expected
        );
      }
    }
  });
  it('continues a published beta.9 checkpoint for unchanged absolute references', () => {
    // Captured from the official beta.9 tarball in a fresh cache-disabled process.
    const old = {
      schema: {
        type: 'object',
        properties: {
          customer: {
            $ref: 'https://example.invalid/replay/customer.json',
          },
        },
        required: ['customer'],
      },
      references: {
        'https://example.invalid/replay/customer.json': {
          type: 'object',
          properties: {
            id: {
              $ref: 'https://example.invalid/replay/id.json',
            },
            name: {
              type: 'string',
              minLength: 3,
              maxLength: 12,
            },
            units: {
              type: 'integer',
              minimum: 1,
              maximum: 99,
            },
          },
          required: ['id', 'name', 'units'],
        },
        'https://example.invalid/replay/id.json': {
          type: 'string',
          pattern: '^[A-Z]{2}[0-9]{2}$',
        },
      },
      identity: {
        fingerprint: 'json-fnv1a64-v1:3564dbae6845fabd',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:39abfb6d9d5533d3',
      },
      first: [
        {
          customer: {
            id: 'RC40',
            name: '82BOfn',
            units: 1,
          },
        },
        {
          customer: {
            id: 'CQ33',
            name: 'P6Cm6bqK',
            units: 94,
          },
        },
      ],
      checkpoint: {
        format: 'test-builders/session',
        version: 1,
        algorithm: 'splitmix64-fnv1a64-utf16-v1',
        settings: {
          fingerprint: 'json-fnv1a64-v1:3564dbae6845fabd',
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
            '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:3564dbae6845fabd","s32:json-fnv1a64-v1:39abfb6d9d5533d3"]',
            2,
          ],
        ],
        sequences: [],
        unique: [],
      },
      next: [
        {
          customer: {
            id: 'IZ40',
            name: 'JaI5ZHe',
            units: 65,
          },
        },
        {
          customer: {
            id: 'CG21',
            name: 'N67YZzb',
            units: 35,
          },
        },
        {
          customer: {
            id: 'TN41',
            name: 'aDw2',
            units: 55,
          },
        },
        {
          customer: {
            id: 'QY04',
            name: 'xhF1YaXhv',
            units: 44,
          },
        },
        {
          customer: {
            id: 'VO70',
            name: 'sTvQp',
            units: 1,
          },
        },
      ],
    };
    const adapter = jsonSchemaAdapter(old.schema, { references: old.references });
    assert.deepEqual(adapter.identity, old.identity);
    const sequential = adapter.session(42);
    assert.deepEqual(
      Array.from({ length: 2 }, () => adapter.create(sequential)),
      old.first
    );
    assert.deepEqual(
      Array.from({ length: 5 }, () => adapter.create(sequential)),
      old.next
    );
    const restored = restoreSession(old.checkpoint, adapter.identity);
    assert.deepEqual(
      Array.from({ length: 5 }, () => adapter.create(restored)),
      old.next
    );
  });
  it('rejects a published checkpoint when a formerly shadowed reference changes semantics', () => {
    // The beta.9 provider returned ONE for both fields every time. The root enum admits
    // both ONE and TWO, so native validation alone couldn't reveal the shadowed pointer.
    const old = {
      schema: {
        $defs: {
          code: {
            enum: ['ONE', 'TWO'],
          },
        },
        type: 'object',
        properties: {
          left: {
            $ref: 'https://example.invalid/replay/defs.json',
          },
          right: {
            $ref: '#/$defs/code',
          },
        },
        required: ['left', 'right'],
      },
      references: {
        'https://example.invalid/replay/defs.json': {
          $defs: {
            code: {
              const: 'ONE',
            },
          },
          const: 'ONE',
        },
      },
      identity: {
        fingerprint: 'json-fnv1a64-v1:3fde41941d3177e0',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:39abfb6d9d5533d3',
      },
      checkpoint: {
        format: 'test-builders/session',
        version: 1,
        algorithm: 'splitmix64-fnv1a64-utf16-v1',
        settings: {
          fingerprint: 'json-fnv1a64-v1:3fde41941d3177e0',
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
            '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:3fde41941d3177e0","s32:json-fnv1a64-v1:39abfb6d9d5533d3"]',
            2,
          ],
        ],
        sequences: [],
        unique: [],
      },
    };
    const adapter = jsonSchemaAdapter(old.schema, { references: old.references });
    assert.equal(adapter.identity.provider, old.identity.provider);
    assert.equal(adapter.identity.fingerprint, old.identity.fingerprint);
    assert.notEqual(adapter.identity.configuration, old.identity.configuration);
    assert.throws(() => restoreSession(old.checkpoint, adapter.identity), /configuration/);
    const session = adapter.session(42);
    const values = Array.from({ length: 30 }, () => adapter.create(session));
    assert.deepEqual(new Set(values.map((value) => value.left)), new Set(['ONE']));
    assert.deepEqual(new Set(values.map((value) => value.right)), new Set(['ONE', 'TWO']));
    assert.equal(values.every(adapter.check), true);
  });
});
