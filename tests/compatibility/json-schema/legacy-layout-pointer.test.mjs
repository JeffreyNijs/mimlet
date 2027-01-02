import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import Ajv from 'ajv';
import Ajv2019 from 'ajv/dist/2019.js';
import Ajv2020 from 'ajv/dist/2020.js';
import { restoreSession } from '@mimlet/core';
import {
  clearGeneratorCache,
  configureGeneratorCache,
  jsonSchemaAdapter,
} from '@mimlet/json-schema';

const draft7 = 'http://json-schema.org/draft-07/schema#';
const draft19 = 'https://json-schema.org/draft/2019-09/schema';
const draft20 = 'https://json-schema.org/draft/2020-12/schema';
const d7 = draft7,
  d19 = draft19,
  d20 = draft20;
const base = 'https://example.invalid/review/';
const box = { type: 'array', items: [{ const: 'TUPLE' }] };
const ref = base + 'safe.json',
  unused = base + 'unused.json',
  root = base + 'root.json',
  inter = base + 'intermediate.json',
  alias = base + 'alias.json',
  canonical = base + 'actual.json',
  nested = base + 'sub/nested.json';
const cases = [];
function add(name, definitions, fragment, wanted, changed) {
  cases.push([
    name + ' local',
    { $schema: d7, definitions, $ref: '#' + fragment },
    {},
    wanted,
    changed,
  ]);
  cases.push([
    name + ' external',
    { $schema: d7, $ref: alias + '#' + fragment },
    { [alias]: { $schema: d7, $id: alias, definitions } },
    wanted,
    changed,
  ]);
}
add('tuple item', { box }, '/definitions/box/items/0', 'TUPLE', true);
add(
  'tuple tail',
  { box: { type: 'array', items: [{ const: 'FIRST' }], additionalItems: { const: 'TAIL' } } },
  '/definitions/box/additionalItems',
  'TAIL',
  true
);
add(
  'schema dependency',
  { box: { type: 'object', dependencies: { flag: { const: 'DEPENDENCY' } } } },
  '/definitions/box/dependencies/flag',
  'DEPENDENCY',
  true
);
add(
  'escaped dependency key',
  { box: { type: 'object', dependencies: { 'a/b~c': { const: 'ESCAPED' } } } },
  '/definitions/box/dependencies/a~1b~0c',
  'ESCAPED',
  true
);
add(
  'scalar items control',
  { box: { type: 'array', items: { const: 'SINGLE' } } },
  '/definitions/box/items',
  'SINGLE',
  false
);
add(
  'literal items property control',
  { box: { type: 'object', properties: { items: { const: 'LITERAL_ITEMS' } } } },
  '/definitions/box/properties/items',
  'LITERAL_ITEMS',
  false
);
add(
  'literal dependency property control',
  { box: { type: 'object', properties: { dependencies: { const: 'LITERAL_DEP' } } } },
  '/definitions/box/properties/dependencies',
  'LITERAL_DEP',
  false
);
add(
  'literal definitions property control',
  { box: { type: 'object', properties: { definitions: { const: 'LITERAL_DEFS' } } } },
  '/definitions/box/properties/definitions',
  'LITERAL_DEFS',
  false
);
add(
  'literal additionalItems property control',
  { box: { type: 'object', properties: { additionalItems: { const: 'LITERAL_TAIL' } } } },
  '/definitions/box/properties/additionalItems',
  'LITERAL_TAIL',
  false
);
add(
  'literal numeric property control',
  { box: { type: 'object', properties: { 0: { const: 'NUMERIC' } } } },
  '/definitions/box/properties/0',
  'NUMERIC',
  false
);
cases.push(
  [
    'alias root ref',
    { $schema: d7, $ref: alias + '#/definitions/box/items/0' },
    { [alias]: { $id: canonical, definitions: { box } } },
    'TUPLE',
    true,
  ],
  [
    'canonical root ref',
    { $schema: d7, $ref: canonical + '#/definitions/box/items/0' },
    { [alias]: { $id: canonical, definitions: { box } } },
    'TUPLE',
    true,
  ],
  [
    'embedded nested id',
    {
      $schema: d7,
      $id: root,
      definitions: { nested: { $id: 'sub/nested.json', definitions: { box } } },
      $ref: nested + '#/definitions/box/items/0',
    },
    {},
    'TUPLE',
    true,
  ],
  [
    'embedded nested full pointer',
    {
      $schema: d7,
      $id: root,
      definitions: { nested: { $id: 'sub/nested.json', definitions: { box } } },
      $ref: '#/definitions/nested/definitions/box/items/0',
    },
    {},
    'TUPLE',
    true,
  ],
  [
    'external nested id',
    { $schema: d7, $ref: nested + '#/definitions/box/items/0' },
    {
      [alias]: {
        $id: root,
        definitions: { nested: { $id: 'sub/nested.json', definitions: { box } } },
      },
    },
    'TUPLE',
    true,
  ],
  [
    'external-to-root',
    { $schema: d7, $id: root, definitions: { box }, $ref: alias },
    { [alias]: { $ref: root + '#/definitions/box/items/0' } },
    'TUPLE',
    true,
  ],
  [
    'deep escaped',
    {
      $schema: d7,
      definitions: {
        'a/b~c': {
          type: 'object',
          properties: {
            items: {
              type: 'array',
              items: [{ type: 'object', dependencies: { 'a b#%': { const: 'DEEP' } } }],
            },
          },
        },
      },
      $ref: '#/definitions/a~1b~0c/properties/items/items/0/dependencies/a%20b%23%25',
    },
    {},
    'DEEP',
    true,
  ],
  [
    '2019 mixed',
    {
      $schema: d19,
      $defs: {
        box: {
          type: 'array',
          items: [
            {
              type: 'object',
              dependentSchemas: { 'a/b': { definitions: { x: { const: 'MIXED' } } } },
            },
          ],
        },
      },
      $ref: '#/$defs/box/items/0/dependentSchemas/a~1b/definitions/x',
    },
    {},
    'MIXED',
    true,
  ],
  [
    'literal property',
    {
      $schema: d7,
      definitions: {
        box: {
          type: 'object',
          properties: { items: { type: 'object', properties: { 0: { const: 'LITERAL' } } } },
        },
      },
      $ref: '#/definitions/box/properties/items/properties/0',
    },
    {},
    'LITERAL',
    false,
  ],
  [
    'const data pointer',
    {
      $schema: d7,
      definitions: { box: { const: { items: [{ definitions: { a: { const: 'DATA' } } }] } } },
      $ref: '#/definitions/box/const/items/0/definitions/a',
    },
    {},
    'DATA',
    false,
  ],
  [
    '2019 scalar items',
    {
      $schema: d19,
      $defs: { box: { type: 'array', items: { const: 'SCALAR' } } },
      $ref: '#/$defs/box/items',
    },
    {},
    'SCALAR',
    false,
  ],
  [
    '2020 native tuple',
    {
      $schema: d20,
      $defs: { box: { type: 'array', prefixItems: [{ const: 'MODERN' }] } },
      $ref: '#/$defs/box/prefixItems/0',
    },
    {},
    'MODERN',
    false,
  ],
  [
    'unused dictionary',
    { $schema: d7, $ref: ref },
    {
      [ref]: { type: 'integer', minimum: 1, maximum: 10 },
      [unused]: { $id: unused, definitions: { box }, $ref: '#/definitions/box/items/0' },
    },
    2,
    false,
  ],
  [
    'no root refs',
    { $schema: d7, type: 'integer', minimum: 1, maximum: 10 },
    { [unused]: { $id: unused, definitions: { box }, $ref: '#/definitions/box/items/0' } },
    2,
    false,
  ],
  [
    'transitive corrected',
    { $schema: d7, $ref: inter },
    {
      [ref]: { type: 'integer', minimum: 1, maximum: 10 },
      [unused]: { $id: unused, definitions: { box }, $ref: '#/definitions/box/items/0' },
      [inter]: { $ref: unused },
    },
    'TUPLE',
    true,
  ],
  [
    'unused root definition',
    {
      $schema: d7,
      definitions: {
        box,
        unused: { $ref: '#/definitions/box/items/0' },
        safe: { type: 'integer', minimum: 1, maximum: 10 },
      },
      $ref: '#/definitions/safe',
    },
    {},
    2,
    false,
  ]
);

cases.push(
  ...[
    [
      'shifted data suffix local',
      {
        $schema: 'http://json-schema.org/draft-07/schema#',
        definitions: {
          box: {
            type: 'array',
            items: [
              {
                const: {
                  items: [
                    {
                      definitions: {
                        a: {
                          const: 'DATA',
                        },
                      },
                    },
                  ],
                },
              },
            ],
          },
        },
        $ref: '#/definitions/box/items/0/const/items/0/definitions/a',
      },
      {},
      'DATA',
      true,
    ],
    [
      'shifted data suffix external',
      {
        $schema: 'http://json-schema.org/draft-07/schema#',
        $ref: 'https://example.invalid/review/alias.json#/definitions/box/items/0/const/items/0/definitions/a',
      },
      {
        'https://example.invalid/review/alias.json': {
          $id: 'https://example.invalid/review/alias.json',
          definitions: {
            box: {
              type: 'array',
              items: [
                {
                  const: {
                    items: [
                      {
                        definitions: {
                          a: {
                            const: 'DATA',
                          },
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        },
      },
      'DATA',
      true,
    ],
    [
      'unshifted data with unused legacy doc',
      {
        $schema: 'http://json-schema.org/draft-07/schema#',
        definitions: {
          box: {
            const: {
              items: [
                {
                  definitions: {
                    a: {
                      const: 'DATA',
                    },
                  },
                },
              ],
            },
          },
        },
        $ref: '#/definitions/box/const/items/0/definitions/a',
      },
      {
        'https://example.invalid/review/unused.json': {
          $id: 'https://example.invalid/review/unused.json',
          definitions: {
            box: {
              type: 'array',
              items: [
                {
                  const: 'TUPLE',
                },
              ],
            },
          },
          $ref: '#/definitions/box/items/0',
        },
      },
      'DATA',
      false,
    ],
    [
      'raw data reference to corrected document',
      {
        $schema: 'http://json-schema.org/draft-07/schema#',
        definitions: {
          box: {
            const: {
              $ref: 'https://example.invalid/review/unused.json',
            },
          },
        },
        $ref: '#/definitions/box/const',
      },
      {
        'https://example.invalid/review/unused.json': {
          $id: 'https://example.invalid/review/unused.json',
          definitions: {
            box: {
              type: 'array',
              items: [
                {
                  const: 'TUPLE',
                },
              ],
            },
          },
          $ref: '#/definitions/box/items/0',
        },
      },
      'TUPLE',
      true,
    ],
  ]
);
const conflicts = (reverse) => {
  const a = base + 'conflict-a.json',
    b = base + 'conflict-b.json',
    c = base + 'conflict-c.json';
  const docs = [
    [a, { $id: b, definitions: { box: { type: 'array', items: [{ const: 'DECLARED' }] } } }],
    [b, { $id: c, definitions: { box: { type: 'array', items: [{ const: 'ALIAS' }] } } }],
  ];
  return [
    { $schema: d7, $ref: b + '#/definitions/box/items/0' },
    Object.fromEntries(reverse ? docs.reverse() : docs),
    reverse ? 'ALIAS' : 'DECLARED',
  ];
};

// Captured from actual exact main ef049566 and official beta.9. The fixture
// records the real identity, stream counters, and draw continuations; fixed
// session settings reconstruct the original version-1 checkpoint exactly.
const history = {
  'tuple item local': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:5f0f1e5223b98698',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:36ad6c35775921ee',
      },
      operations: 20,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:5f0f1e5223b98698","s32:json-fnv1a64-v1:36ad6c35775921ee"]',
          20,
        ],
      ],
      failure: 'SCHEMA_GENERATION_FAILED',
    },
    published: 'same',
  },
  'tuple item external': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:5f5e250365881373',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:6107f7e3913a11ac',
      },
      operations: 20,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:5f5e250365881373","s32:json-fnv1a64-v1:6107f7e3913a11ac"]',
          20,
        ],
      ],
      failure: 'SCHEMA_GENERATION_FAILED',
    },
    published: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:5f5e250365881373',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:36ad6c35775921ee',
      },
      operations: 20,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:5f5e250365881373","s32:json-fnv1a64-v1:36ad6c35775921ee"]',
          20,
        ],
      ],
      failure: 'SCHEMA_GENERATION_FAILED',
    },
  },
  'tuple tail local': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:5f6a99a3d14a940c',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:36ad6c35775921ee',
      },
      operations: 20,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:5f6a99a3d14a940c","s32:json-fnv1a64-v1:36ad6c35775921ee"]',
          20,
        ],
      ],
      failure: 'SCHEMA_GENERATION_FAILED',
    },
  },
  'tuple tail external': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:33529d36f9bb9fef',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:6107f7e3913a11ac',
      },
      operations: 20,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:33529d36f9bb9fef","s32:json-fnv1a64-v1:6107f7e3913a11ac"]',
          20,
        ],
      ],
      failure: 'SCHEMA_GENERATION_FAILED',
    },
  },
  'schema dependency local': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:1d579a7dd0d11701',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:36ad6c35775921ee',
      },
      operations: 20,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:1d579a7dd0d11701","s32:json-fnv1a64-v1:36ad6c35775921ee"]',
          20,
        ],
      ],
      failure: 'SCHEMA_GENERATION_FAILED',
    },
    published: 'same',
  },
  'schema dependency external': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:fe92c51f52dc2d04',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:6107f7e3913a11ac',
      },
      operations: 20,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:fe92c51f52dc2d04","s32:json-fnv1a64-v1:6107f7e3913a11ac"]',
          20,
        ],
      ],
      failure: 'SCHEMA_GENERATION_FAILED',
    },
  },
  'escaped dependency key local': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:6bca7b058927f6d3',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:36ad6c35775921ee',
      },
      operations: 20,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:6bca7b058927f6d3","s32:json-fnv1a64-v1:36ad6c35775921ee"]',
          20,
        ],
      ],
      failure: 'SCHEMA_GENERATION_FAILED',
    },
  },
  'escaped dependency key external': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:bcc5560a3d8d84a2',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:6107f7e3913a11ac',
      },
      operations: 20,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:bcc5560a3d8d84a2","s32:json-fnv1a64-v1:6107f7e3913a11ac"]',
          20,
        ],
      ],
      failure: 'SCHEMA_GENERATION_FAILED',
    },
  },
  'scalar items control local': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:4b5b47ca8a168687',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:36ad6c35775921ee',
      },
      operations: 2,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:4b5b47ca8a168687","s32:json-fnv1a64-v1:36ad6c35775921ee"]',
          2,
        ],
      ],
      first: ['SINGLE', 'SINGLE'],
      next: ['SINGLE', 'SINGLE', 'SINGLE', 'SINGLE', 'SINGLE'],
    },
    published: 'same',
  },
  'scalar items control external': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:11efd6a2a093cb8c',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:6107f7e3913a11ac',
      },
      operations: 2,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:11efd6a2a093cb8c","s32:json-fnv1a64-v1:6107f7e3913a11ac"]',
          2,
        ],
      ],
      first: ['SINGLE', 'SINGLE'],
      next: ['SINGLE', 'SINGLE', 'SINGLE', 'SINGLE', 'SINGLE'],
    },
  },
  'literal items property control local': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:91755628e4a280ce',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:36ad6c35775921ee',
      },
      operations: 2,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:91755628e4a280ce","s32:json-fnv1a64-v1:36ad6c35775921ee"]',
          2,
        ],
      ],
      first: ['LITERAL_ITEMS', 'LITERAL_ITEMS'],
      next: ['LITERAL_ITEMS', 'LITERAL_ITEMS', 'LITERAL_ITEMS', 'LITERAL_ITEMS', 'LITERAL_ITEMS'],
    },
    published: 'same',
  },
  'literal items property control external': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:5e7b0a3fe80d6449',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:6107f7e3913a11ac',
      },
      operations: 2,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:5e7b0a3fe80d6449","s32:json-fnv1a64-v1:6107f7e3913a11ac"]',
          2,
        ],
      ],
      first: ['LITERAL_ITEMS', 'LITERAL_ITEMS'],
      next: ['LITERAL_ITEMS', 'LITERAL_ITEMS', 'LITERAL_ITEMS', 'LITERAL_ITEMS', 'LITERAL_ITEMS'],
    },
  },
  'literal dependency property control local': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:5aa8d1d3cfe41995',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:36ad6c35775921ee',
      },
      operations: 2,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:5aa8d1d3cfe41995","s32:json-fnv1a64-v1:36ad6c35775921ee"]',
          2,
        ],
      ],
      first: ['LITERAL_DEP', 'LITERAL_DEP'],
      next: ['LITERAL_DEP', 'LITERAL_DEP', 'LITERAL_DEP', 'LITERAL_DEP', 'LITERAL_DEP'],
    },
    published: 'same',
  },
  'literal dependency property control external': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:38665200e1e10dd6',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:6107f7e3913a11ac',
      },
      operations: 2,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:38665200e1e10dd6","s32:json-fnv1a64-v1:6107f7e3913a11ac"]',
          2,
        ],
      ],
      first: ['LITERAL_DEP', 'LITERAL_DEP'],
      next: ['LITERAL_DEP', 'LITERAL_DEP', 'LITERAL_DEP', 'LITERAL_DEP', 'LITERAL_DEP'],
    },
  },
  'literal definitions property control local': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:a17a96b4e850dd04',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:36ad6c35775921ee',
      },
      operations: 2,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:a17a96b4e850dd04","s32:json-fnv1a64-v1:36ad6c35775921ee"]',
          2,
        ],
      ],
      first: ['LITERAL_DEFS', 'LITERAL_DEFS'],
      next: ['LITERAL_DEFS', 'LITERAL_DEFS', 'LITERAL_DEFS', 'LITERAL_DEFS', 'LITERAL_DEFS'],
    },
    published: 'same',
  },
  'literal definitions property control external': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:33607004d351e721',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:6107f7e3913a11ac',
      },
      operations: 2,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:33607004d351e721","s32:json-fnv1a64-v1:6107f7e3913a11ac"]',
          2,
        ],
      ],
      first: ['LITERAL_DEFS', 'LITERAL_DEFS'],
      next: ['LITERAL_DEFS', 'LITERAL_DEFS', 'LITERAL_DEFS', 'LITERAL_DEFS', 'LITERAL_DEFS'],
    },
  },
  'literal additionalItems property control local': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:a677ddf20f18fb66',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:36ad6c35775921ee',
      },
      operations: 2,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:a677ddf20f18fb66","s32:json-fnv1a64-v1:36ad6c35775921ee"]',
          2,
        ],
      ],
      first: ['LITERAL_TAIL', 'LITERAL_TAIL'],
      next: ['LITERAL_TAIL', 'LITERAL_TAIL', 'LITERAL_TAIL', 'LITERAL_TAIL', 'LITERAL_TAIL'],
    },
    published: 'same',
  },
  'literal additionalItems property control external': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:b9af1dc46cb69b61',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:6107f7e3913a11ac',
      },
      operations: 2,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:b9af1dc46cb69b61","s32:json-fnv1a64-v1:6107f7e3913a11ac"]',
          2,
        ],
      ],
      first: ['LITERAL_TAIL', 'LITERAL_TAIL'],
      next: ['LITERAL_TAIL', 'LITERAL_TAIL', 'LITERAL_TAIL', 'LITERAL_TAIL', 'LITERAL_TAIL'],
    },
  },
  'literal numeric property control local': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:29d486cbeeeda74f',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:36ad6c35775921ee',
      },
      operations: 2,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:29d486cbeeeda74f","s32:json-fnv1a64-v1:36ad6c35775921ee"]',
          2,
        ],
      ],
      first: ['NUMERIC', 'NUMERIC'],
      next: ['NUMERIC', 'NUMERIC', 'NUMERIC', 'NUMERIC', 'NUMERIC'],
    },
    published: 'same',
  },
  'literal numeric property control external': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:77d7dbb8a7c4ec5e',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:6107f7e3913a11ac',
      },
      operations: 2,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:77d7dbb8a7c4ec5e","s32:json-fnv1a64-v1:6107f7e3913a11ac"]',
          2,
        ],
      ],
      first: ['NUMERIC', 'NUMERIC'],
      next: ['NUMERIC', 'NUMERIC', 'NUMERIC', 'NUMERIC', 'NUMERIC'],
    },
  },
  'alias root ref': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:c8f8366fa896c70d',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:6107f7e3913a11ac',
      },
      operations: 20,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:c8f8366fa896c70d","s32:json-fnv1a64-v1:6107f7e3913a11ac"]',
          20,
        ],
      ],
      failure: 'SCHEMA_GENERATION_FAILED',
    },
  },
  'canonical root ref': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:21a64da39ebf13ed',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:6107f7e3913a11ac',
      },
      operations: 20,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:21a64da39ebf13ed","s32:json-fnv1a64-v1:6107f7e3913a11ac"]',
          20,
        ],
      ],
      failure: 'SCHEMA_GENERATION_FAILED',
    },
  },
  'embedded nested id': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:33f2c383f90a2d9d',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:6107f7e3913a11ac',
      },
      operations: 20,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:33f2c383f90a2d9d","s32:json-fnv1a64-v1:6107f7e3913a11ac"]',
          20,
        ],
      ],
      failure: 'SCHEMA_GENERATION_FAILED',
    },
  },
  'embedded nested full pointer': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:8c5c396728c6f3ac',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:6107f7e3913a11ac',
      },
      operations: 20,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:8c5c396728c6f3ac","s32:json-fnv1a64-v1:6107f7e3913a11ac"]',
          20,
        ],
      ],
      failure: 'SCHEMA_GENERATION_FAILED',
    },
  },
  'external nested id': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:3acc543cc0c865b9',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:6107f7e3913a11ac',
      },
      operations: 20,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:3acc543cc0c865b9","s32:json-fnv1a64-v1:6107f7e3913a11ac"]',
          20,
        ],
      ],
      failure: 'SCHEMA_GENERATION_FAILED',
    },
  },
  'external-to-root': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:3e3a32c91198b732',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:6107f7e3913a11ac',
      },
      operations: 20,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:3e3a32c91198b732","s32:json-fnv1a64-v1:6107f7e3913a11ac"]',
          20,
        ],
      ],
      failure: 'SCHEMA_GENERATION_FAILED',
    },
  },
  'deep escaped': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:449f89d1ee3080ff',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:6107f7e3913a11ac',
      },
      operations: 20,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:449f89d1ee3080ff","s32:json-fnv1a64-v1:6107f7e3913a11ac"]',
          20,
        ],
      ],
      failure: 'SCHEMA_GENERATION_FAILED',
    },
  },
  '2019 mixed': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:1eb0c6311dd0ccb9',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:b9319bf59ed02759',
      },
      operations: 20,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:1eb0c6311dd0ccb9","s32:json-fnv1a64-v1:b9319bf59ed02759"]',
          20,
        ],
      ],
      failure: 'SCHEMA_GENERATION_FAILED',
    },
  },
  'literal property': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:25fc8fd559ed7876',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:36ad6c35775921ee',
      },
      operations: 2,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:25fc8fd559ed7876","s32:json-fnv1a64-v1:36ad6c35775921ee"]',
          2,
        ],
      ],
      first: ['LITERAL', 'LITERAL'],
      next: ['LITERAL', 'LITERAL', 'LITERAL', 'LITERAL', 'LITERAL'],
    },
    published: 'same',
  },
  'const data pointer': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:d63547066aab52d8',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:36ad6c35775921ee',
      },
      operations: 2,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:d63547066aab52d8","s32:json-fnv1a64-v1:36ad6c35775921ee"]',
          2,
        ],
      ],
      first: ['DATA', 'DATA'],
      next: ['DATA', 'DATA', 'DATA', 'DATA', 'DATA'],
    },
    published: 'same',
  },
  '2019 scalar items': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:217d22d3a3bd2492',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:e24d4f800d397dcf',
      },
      operations: 2,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:217d22d3a3bd2492","s32:json-fnv1a64-v1:e24d4f800d397dcf"]',
          2,
        ],
      ],
      first: ['SCALAR', 'SCALAR'],
      next: ['SCALAR', 'SCALAR', 'SCALAR', 'SCALAR', 'SCALAR'],
    },
    published: 'same',
  },
  '2020 native tuple': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:75702eb9ef993c68',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:39abfb6d9d5533d3',
      },
      operations: 2,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:75702eb9ef993c68","s32:json-fnv1a64-v1:39abfb6d9d5533d3"]',
          2,
        ],
      ],
      first: ['MODERN', 'MODERN'],
      next: ['MODERN', 'MODERN', 'MODERN', 'MODERN', 'MODERN'],
    },
    published: 'same',
  },
  'unused dictionary': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:fa28c7e7d2f2c76c',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:6107f7e3913a11ac',
      },
      operations: 2,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:fa28c7e7d2f2c76c","s32:json-fnv1a64-v1:6107f7e3913a11ac"]',
          2,
        ],
      ],
      first: [2, 3],
      next: [2, 7, 8, 8, 3],
    },
  },
  'no root refs': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:edb2317a9dea6273',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:36ad6c35775921ee',
      },
      operations: 2,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:edb2317a9dea6273","s32:json-fnv1a64-v1:36ad6c35775921ee"]',
          2,
        ],
      ],
      first: [7, 8],
      next: [5, 9, 4, 6, 3],
    },
    published: 'same',
  },
  'transitive corrected': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:0fcaf030bd477270',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:6107f7e3913a11ac',
      },
      operations: 20,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:0fcaf030bd477270","s32:json-fnv1a64-v1:6107f7e3913a11ac"]',
          20,
        ],
      ],
      failure: 'SCHEMA_GENERATION_FAILED',
    },
  },
  'unused root definition': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:42889416ea1dcf28',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:36ad6c35775921ee',
      },
      operations: 2,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:42889416ea1dcf28","s32:json-fnv1a64-v1:36ad6c35775921ee"]',
          2,
        ],
      ],
      first: [4, 2],
      next: [5, 2, 8, 4, 2],
    },
    published: 'same',
  },
  'shifted data suffix local': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:331cc765c3401303',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:36ad6c35775921ee',
      },
      operations: 20,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:331cc765c3401303","s32:json-fnv1a64-v1:36ad6c35775921ee"]',
          20,
        ],
      ],
      failure: 'SCHEMA_GENERATION_FAILED',
    },
  },
  'shifted data suffix external': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:054e1ef1e8bc469e',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:6107f7e3913a11ac',
      },
      operations: 20,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:054e1ef1e8bc469e","s32:json-fnv1a64-v1:6107f7e3913a11ac"]',
          20,
        ],
      ],
      failure: 'SCHEMA_GENERATION_FAILED',
    },
  },
  'unshifted data with unused legacy doc': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:71f53b18c19980cb',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:6107f7e3913a11ac',
      },
      operations: 2,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:71f53b18c19980cb","s32:json-fnv1a64-v1:6107f7e3913a11ac"]',
          2,
        ],
      ],
      first: ['DATA', 'DATA'],
      next: ['DATA', 'DATA', 'DATA', 'DATA', 'DATA'],
    },
  },
  'raw data reference to corrected document': {
    main: {
      identity: {
        fingerprint: 'json-fnv1a64-v1:1f5703d3f0626193',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:6107f7e3913a11ac',
      },
      operations: 20,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:1f5703d3f0626193","s32:json-fnv1a64-v1:6107f7e3913a11ac"]',
          20,
        ],
      ],
      failure: 'SCHEMA_GENERATION_FAILED',
    },
  },
  conflicts: [
    {
      identity: {
        fingerprint: 'json-fnv1a64-v1:8f2d3eea6c8b4494',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:6107f7e3913a11ac',
      },
      operations: 20,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:8f2d3eea6c8b4494","s32:json-fnv1a64-v1:6107f7e3913a11ac"]',
          20,
        ],
      ],
      failure: 'SCHEMA_GENERATION_FAILED',
    },
    {
      identity: {
        fingerprint: 'json-fnv1a64-v1:8f2d3eea6c8b4494',
        provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
        configuration: 'json-fnv1a64-v1:6107f7e3913a11ac',
      },
      operations: 20,
      streams: [
        [
          '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:8f2d3eea6c8b4494","s32:json-fnv1a64-v1:6107f7e3913a11ac"]',
          20,
        ],
      ],
      failure: 'SCHEMA_GENERATION_FAILED',
    },
  ],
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
  sequences: [],
  unique: [],
});
const native = (schema, references) => {
  const ajv = new { [draft7]: Ajv, [draft19]: Ajv2019, [draft20]: Ajv2020 }[schema.$schema]({
    strict: false,
  });
  for (const [uri, document] of Object.entries(references)) ajv.addSchema(document, uri);
  return ajv.compile(schema);
};
// Actual exact pre-#185 v2 and merged #185 v3 checkpoints; the two
// independent replay boundaries must compose, not replace one another.
const numericHistory = {
  'legacy signed const': {
    v2: [
      {
        identity: {
          fingerprint: 'json-fnv1a64-v1:cc752cf970674d56',
          provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
          configuration: 'json-fnv1a64-v1:36ad6c35775921ee',
        },
        operations: 20,
        streams: [
          [
            '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:cc752cf970674d56","s32:json-fnv1a64-v1:36ad6c35775921ee"]',
            20,
          ],
        ],
        failure: 'SCHEMA_GENERATION_FAILED',
      },
      {
        identity: {
          fingerprint: 'json-fnv1a64-v1:cc752cf970674d56',
          provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
          configuration: 'json-fnv1a64-v1:36ad6c35775921ee',
        },
        operations: 20,
        streams: [
          [
            '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:cc752cf970674d56","s32:json-fnv1a64-v1:36ad6c35775921ee"]',
            20,
          ],
        ],
        failure: 'SCHEMA_GENERATION_FAILED',
      },
    ],
    v3: [
      {
        identity: {
          fingerprint: 'json-signed-zero-v1:json-fnv1a64-v1:ce86cbfc4e161e18',
          provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
          configuration: 'json-fnv1a64-v1:36ad6c35775921ee',
        },
        operations: 20,
        streams: [
          [
            '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s52:json-signed-zero-v1:json-fnv1a64-v1:ce86cbfc4e161e18","s32:json-fnv1a64-v1:36ad6c35775921ee"]',
            20,
          ],
        ],
        failure: 'SCHEMA_GENERATION_FAILED',
      },
      {
        identity: {
          fingerprint: 'json-signed-zero-v1:json-fnv1a64-v1:16279112c16edb58',
          provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
          configuration: 'json-fnv1a64-v1:36ad6c35775921ee',
        },
        operations: 20,
        streams: [
          [
            '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s52:json-signed-zero-v1:json-fnv1a64-v1:16279112c16edb58","s32:json-fnv1a64-v1:36ad6c35775921ee"]',
            20,
          ],
        ],
        failure: 'SCHEMA_GENERATION_FAILED',
      },
    ],
  },
  'legacy active boundary': {
    v2: [
      {
        identity: {
          fingerprint: 'json-fnv1a64-v1:62f22acccb14cede',
          provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
          configuration: 'json-fnv1a64-v1:5f27ff3835c8746f',
        },
        operations: 23,
        streams: [
          [
            '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:62f22acccb14cede","s32:json-fnv1a64-v1:5f27ff3835c8746f","s8:boundary","s0:"]',
            1,
          ],
          [
            '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:62f22acccb14cede","s32:json-fnv1a64-v1:5f27ff3835c8746f","s8:boundary","s10:/$defs/box"]',
            1,
          ],
          [
            '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:62f22acccb14cede","s32:json-fnv1a64-v1:5f27ff3835c8746f","s8:boundary","s24:/$defs/box/prefixItems/0"]',
            1,
          ],
          [
            '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:62f22acccb14cede","s32:json-fnv1a64-v1:5f27ff3835c8746f"]',
            20,
          ],
        ],
        failure: 'SCHEMA_GENERATION_FAILED',
      },
      {
        identity: {
          fingerprint: 'json-fnv1a64-v1:62f22acccb14cede',
          provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
          configuration: 'json-fnv1a64-v1:5f27ff3835c8746f',
        },
        operations: 23,
        streams: [
          [
            '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:62f22acccb14cede","s32:json-fnv1a64-v1:5f27ff3835c8746f","s8:boundary","s0:"]',
            1,
          ],
          [
            '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:62f22acccb14cede","s32:json-fnv1a64-v1:5f27ff3835c8746f","s8:boundary","s10:/$defs/box"]',
            1,
          ],
          [
            '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:62f22acccb14cede","s32:json-fnv1a64-v1:5f27ff3835c8746f","s8:boundary","s24:/$defs/box/prefixItems/0"]',
            1,
          ],
          [
            '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:62f22acccb14cede","s32:json-fnv1a64-v1:5f27ff3835c8746f"]',
            20,
          ],
        ],
        failure: 'SCHEMA_GENERATION_FAILED',
      },
    ],
    v3: [
      {
        identity: {
          fingerprint: 'json-fnv1a64-v1:62f22acccb14cede',
          provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
          configuration: 'json-signed-zero-hints-v1:json-fnv1a64-v1:398c3aa96ac57113',
        },
        operations: 23,
        streams: [
          [
            '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:62f22acccb14cede","s58:json-signed-zero-hints-v1:json-fnv1a64-v1:398c3aa96ac57113","s8:boundary","s0:"]',
            1,
          ],
          [
            '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:62f22acccb14cede","s58:json-signed-zero-hints-v1:json-fnv1a64-v1:398c3aa96ac57113","s8:boundary","s10:/$defs/box"]',
            1,
          ],
          [
            '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:62f22acccb14cede","s58:json-signed-zero-hints-v1:json-fnv1a64-v1:398c3aa96ac57113","s8:boundary","s24:/$defs/box/prefixItems/0"]',
            1,
          ],
          [
            '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:62f22acccb14cede","s58:json-signed-zero-hints-v1:json-fnv1a64-v1:398c3aa96ac57113"]',
            20,
          ],
        ],
        failure: 'SCHEMA_GENERATION_FAILED',
      },
      {
        identity: {
          fingerprint: 'json-fnv1a64-v1:62f22acccb14cede',
          provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
          configuration: 'json-signed-zero-hints-v1:json-fnv1a64-v1:3752911921d5e3e3',
        },
        operations: 23,
        streams: [
          [
            '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:62f22acccb14cede","s58:json-signed-zero-hints-v1:json-fnv1a64-v1:3752911921d5e3e3","s8:boundary","s0:"]',
            1,
          ],
          [
            '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:62f22acccb14cede","s58:json-signed-zero-hints-v1:json-fnv1a64-v1:3752911921d5e3e3","s8:boundary","s10:/$defs/box"]',
            1,
          ],
          [
            '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:62f22acccb14cede","s58:json-signed-zero-hints-v1:json-fnv1a64-v1:3752911921d5e3e3","s8:boundary","s24:/$defs/box/prefixItems/0"]',
            1,
          ],
          [
            '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:62f22acccb14cede","s58:json-signed-zero-hints-v1:json-fnv1a64-v1:3752911921d5e3e3"]',
            20,
          ],
        ],
        failure: 'SCHEMA_GENERATION_FAILED',
      },
    ],
  },
  'direct const control': {
    v2: [
      {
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
        next: [0, 0, 0, 0, 0],
        nextSigns: [false, false, false, false, false],
      },
      {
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
        next: [0, 0, 0, 0, 0],
        nextSigns: [true, true, true, true, true],
      },
    ],
    v3: [
      {
        identity: {
          fingerprint: 'json-signed-zero-v1:json-fnv1a64-v1:c3aa3dcf8ebc1722',
          provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
          configuration: 'json-fnv1a64-v1:39abfb6d9d5533d3',
        },
        operations: 2,
        streams: [
          [
            '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s52:json-signed-zero-v1:json-fnv1a64-v1:c3aa3dcf8ebc1722","s32:json-fnv1a64-v1:39abfb6d9d5533d3"]',
            2,
          ],
        ],
        next: [0, 0, 0, 0, 0],
        nextSigns: [false, false, false, false, false],
      },
      {
        identity: {
          fingerprint: 'json-signed-zero-v1:json-fnv1a64-v1:ea36e324bd15606a',
          provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
          configuration: 'json-fnv1a64-v1:39abfb6d9d5533d3',
        },
        operations: 2,
        streams: [
          [
            '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s52:json-signed-zero-v1:json-fnv1a64-v1:ea36e324bd15606a","s32:json-fnv1a64-v1:39abfb6d9d5533d3"]',
            2,
          ],
        ],
        next: [0, 0, 0, 0, 0],
        nextSigns: [true, true, true, true, true],
      },
    ],
  },
  'direct active boundary control': {
    v2: [
      {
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
        next: [0, 0, 0, 0, 0],
        nextSigns: [false, false, false, false, false],
      },
      {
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
        next: [0, 0, 0, 0, 0],
        nextSigns: [true, true, true, true, true],
      },
    ],
    v3: [
      {
        identity: {
          fingerprint: 'json-fnv1a64-v1:c9b15770a39b802d',
          provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
          configuration: 'json-signed-zero-hints-v1:json-fnv1a64-v1:cc775d709b99cf25',
        },
        operations: 4,
        streams: [
          [
            '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:c9b15770a39b802d","s58:json-signed-zero-hints-v1:json-fnv1a64-v1:cc775d709b99cf25","s8:boundary","s0:"]',
            2,
          ],
          [
            '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:c9b15770a39b802d","s58:json-signed-zero-hints-v1:json-fnv1a64-v1:cc775d709b99cf25"]',
            2,
          ],
        ],
        next: [0, 0, 0, 0, 0],
        nextSigns: [false, false, false, false, false],
      },
      {
        identity: {
          fingerprint: 'json-fnv1a64-v1:c9b15770a39b802d',
          provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
          configuration: 'json-signed-zero-hints-v1:json-fnv1a64-v1:9dbcb7a2e845d1e1',
        },
        operations: 4,
        streams: [
          [
            '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:c9b15770a39b802d","s58:json-signed-zero-hints-v1:json-fnv1a64-v1:9dbcb7a2e845d1e1","s8:boundary","s0:"]',
            2,
          ],
          [
            '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:c9b15770a39b802d","s58:json-signed-zero-hints-v1:json-fnv1a64-v1:9dbcb7a2e845d1e1"]',
            2,
          ],
        ],
        next: [0, 0, 0, 0, 0],
        nextSigns: [true, true, true, true, true],
      },
    ],
  },
  'direct inactive boundary control': {
    v2: [
      {
        identity: {
          fingerprint: 'json-fnv1a64-v1:674002097c97695f',
          provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
          configuration: 'json-fnv1a64-v1:39abfb6d9d5533d3',
        },
        operations: 2,
        streams: [
          [
            '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:674002097c97695f","s32:json-fnv1a64-v1:39abfb6d9d5533d3"]',
            2,
          ],
        ],
        next: [8, 10, 5, 10, 2],
        nextSigns: [false, false, false, false, false],
      },
      {
        identity: {
          fingerprint: 'json-fnv1a64-v1:674002097c97695f',
          provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
          configuration: 'json-fnv1a64-v1:39abfb6d9d5533d3',
        },
        operations: 2,
        streams: [
          [
            '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:674002097c97695f","s32:json-fnv1a64-v1:39abfb6d9d5533d3"]',
            2,
          ],
        ],
        next: [8, 10, 5, 10, 2],
        nextSigns: [false, false, false, false, false],
      },
    ],
    v3: [
      {
        identity: {
          fingerprint: 'json-fnv1a64-v1:674002097c97695f',
          provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
          configuration: 'json-fnv1a64-v1:39abfb6d9d5533d3',
        },
        operations: 2,
        streams: [
          [
            '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:674002097c97695f","s32:json-fnv1a64-v1:39abfb6d9d5533d3"]',
            2,
          ],
        ],
        next: [8, 10, 5, 10, 2],
        nextSigns: [false, false, false, false, false],
      },
      {
        identity: {
          fingerprint: 'json-fnv1a64-v1:674002097c97695f',
          provider: 'json-schema-faker@0.6.3+ajv@8.20.0',
          configuration: 'json-fnv1a64-v1:39abfb6d9d5533d3',
        },
        operations: 2,
        streams: [
          [
            '["s34:json-schema-faker@0.6.3+ajv@8.20.0","s32:json-fnv1a64-v1:674002097c97695f","s32:json-fnv1a64-v1:39abfb6d9d5533d3"]',
            2,
          ],
        ],
        next: [8, 10, 5, 10, 2],
        nextSigns: [false, false, false, false, false],
      },
    ],
  },
};
describe('legacy layout reference projection', () => {
  afterEach(() => {
    clearGeneratorCache();
    configureGeneratorCache({ maxEntries: 256 });
  });
  for (const [name, schema, references, wanted, affected] of cases) {
    it(`${name}: ${affected ? 'corrected and versioned' : 'old generation and replay preserved'}`, () => {
      const validate = native(schema, references);
      assert.equal(validate(wanted), true);
      assert.equal(validate(null), false);
      const old = history[name];
      for (const maxEntries of [0, 256]) {
        configureGeneratorCache({ maxEntries });
        for (let i = 0; i < 2; i++) {
          const a = jsonSchemaAdapter(schema, { references });
          assert.equal(a.check(wanted), true);
          assert.equal(a.check(null), false);
          const s = a.session(42),
            first = [a.create(s), a.create(s)],
            saved = s.snapshot();
          const next = Array.from({ length: 5 }, () => a.create(s));
          assert.equal(
            [...first, ...next].every((value) => a.check(value) && validate(value)),
            true
          );
          const restored = restoreSession(saved, a.identity);
          assert.deepEqual(
            Array.from({ length: 5 }, () => a.create(restored)),
            next
          );
          if (affected) {
            assert.equal(old.main.failure, 'SCHEMA_GENERATION_FAILED');
            assert.equal(a.identity.fingerprint, old.main.identity.fingerprint);
            assert.notEqual(a.identity.configuration, old.main.identity.configuration);
            assert.deepEqual(first, [wanted, wanted]);
            assert.deepEqual(next, Array(5).fill(wanted));
            assert.throws(() => restoreSession(checkpoint(old.main), a.identity), {
              code: 'INVALID_SESSION_REPLAY',
            });
            if (old.published && old.published !== 'same') {
              assert.throws(() => restoreSession(checkpoint(old.published), a.identity), {
                code: 'INVALID_SESSION_REPLAY',
              });
            }
          } else {
            for (const h of [
              old.main,
              ...(old.published && old.published !== 'same' ? [old.published] : []),
            ]) {
              assert.deepEqual(a.identity, h.identity);
              assert.deepEqual(first, h.first);
              assert.deepEqual(next, h.next);
              const restored = restoreSession(checkpoint(h), a.identity);
              assert.deepEqual(
                Array.from({ length: 5 }, () => a.create(restored)),
                h.next
              );
            }
          }
        }
      }
    });
  }
  it('composes the legacy pointer and signed default-provider replay boundaries', () => {
    const tuple = (child) => ({
      $schema: d7,
      definitions: { box: { type: 'array', items: [child] } },
      $ref: '#/definitions/box/items/0',
    });
    const cases = [
      ['legacy signed const', (z) => [tuple({ const: z }), {}], true, true],
      [
        'legacy active boundary',
        (z) => [tuple({ type: 'number', minimum: z, maximum: z }), { profile: 'boundary' }],
        true,
        true,
      ],
      ['direct const control', (z) => [{ type: 'number', const: z }, {}], false, true],
      [
        'direct active boundary control',
        (z) => [{ type: 'number', minimum: z, maximum: z }, { profile: 'boundary' }],
        false,
        true,
      ],
      [
        'direct inactive boundary control',
        (z) => [{ type: 'integer', minimum: z, maximum: 10 }, { profile: 'minimal' }],
        false,
        false,
      ],
    ];
    for (const [name, make, legacy, signed] of cases) {
      const prior = numericHistory[name];
      for (const maxEntries of [0, 256]) {
        configureGeneratorCache({ maxEntries });
        for (const order of [
          [0, -0],
          [-0, 0],
        ]) {
          clearGeneratorCache();
          const adapters = order.map((z) => jsonSchemaAdapter(...make(z)));
          if (signed) assert.notDeepEqual(adapters[0].identity, adapters[1].identity);
          else assert.deepEqual(adapters[0].identity, adapters[1].identity);
          for (const [index, adapter] of adapters.entries()) {
            const z = order[index],
              historicIndex = Object.is(z, -0) ? 1 : 0;
            const session = adapter.session(42);
            const first = adapter.create(session);
            if (signed) assert.equal(Object.is(first, z), true);
            const saved = session.snapshot();
            const next = Array.from({ length: 5 }, () => adapter.create(session));
            if (signed)
              assert.equal(
                next.every((v) => Object.is(v, z)),
                true
              );
            assert.equal(next.every(adapter.check), true);
            const restored = restoreSession(saved, adapter.identity);
            assert.deepEqual(
              Array.from({ length: 5 }, () => adapter.create(restored)),
              next
            );
            if (legacy) {
              // Prior v2/v3 layout generation failed. Both versions' actual
              // histories must refuse the newly corrected producer.
              assert.equal(prior.v2[historicIndex].failure, 'SCHEMA_GENERATION_FAILED');
              assert.equal(prior.v3[historicIndex].failure, 'SCHEMA_GENERATION_FAILED');
              for (const record of [...prior.v2, ...prior.v3]) {
                assert.throws(() => restoreSession(checkpoint(record), adapter.identity), {
                  code: 'INVALID_SESSION_REPLAY',
                });
              }
              assert.equal(
                adapter.identity.fingerprint,
                prior.v3[historicIndex].identity.fingerprint
              );
              assert.notEqual(
                adapter.identity.configuration,
                prior.v3[historicIndex].identity.configuration
              );
            } else {
              assert.deepEqual(adapter.identity, prior.v3[historicIndex].identity);
              const old = prior.v3[historicIndex];
              const continuation = old.next.map((v, i) => (old.nextSigns[i] ? -0 : v));
              const historicalSession = restoreSession(checkpoint(old), adapter.identity);
              assert.deepEqual(
                Array.from({ length: 5 }, () => adapter.create(historicalSession)),
                continuation
              );
              if (signed) {
                for (const record of prior.v2)
                  assert.throws(() => restoreSession(checkpoint(record), adapter.identity), {
                    code: 'INVALID_SESSION_REPLAY',
                  });
              } else {
                assert.deepEqual(adapter.identity, prior.v2[historicIndex].identity);
                const historicalV2 = restoreSession(
                  checkpoint(prior.v2[historicIndex]),
                  adapter.identity
                );
                assert.deepEqual(
                  Array.from({ length: 5 }, () => adapter.create(historicalV2)),
                  prior.v2[historicIndex].next
                );
              }
            }
          }
        }
      }
    }
  });
  it('does not turn competing retrieval and declared IDs into insertion-order-dependent generation', () => {
    for (const maxEntries of [0, 256]) {
      configureGeneratorCache({ maxEntries });
      const [a, b] = [false, true].map((reverse, index) => {
        const [schema, references, wanted] = conflicts(reverse);
        const ajv = new Ajv({ strict: false });
        assert.throws(() => {
          for (const [uri, doc] of Object.entries(references)) ajv.addSchema(doc, uri);
        }, /already exists/);
        const adapter = jsonSchemaAdapter(schema, { references });
        assert.equal(adapter.check(wanted), true);
        assert.equal(adapter.check(reverse ? 'DECLARED' : 'ALIAS'), false);
        assert.deepEqual(adapter.identity, history.conflicts[index].identity);
        assert.throws(() => adapter.create(adapter.session(42)), {
          code: 'SCHEMA_GENERATION_FAILED',
        });
        return adapter;
      });
      assert.deepEqual(a.identity, b.identity);
    }
  });
  it('does not map scalar additionalItems or mixed conflicting vocabulary to a different target', () => {
    const schemas = [
      {
        $schema: draft7,
        definitions: {
          box: { type: 'array', items: { const: 'ITEM' }, additionalItems: { const: 'TAIL' } },
        },
        $ref: '#/definitions/box/additionalItems',
      },
      {
        $schema: draft19,
        $defs: { box: { type: 'array', items: [{ const: 'MODERN' }] } },
        definitions: { box: { type: 'array', items: [{ const: 'LEGACY' }] } },
        $ref: '#/definitions/box/items/0',
      },
      {
        $schema: draft19,
        $defs: {
          box: {
            type: 'object',
            dependencies: { flag: { const: 'LEGACY' } },
            dependentSchemas: { flag: { const: 'MODERN' } },
          },
        },
        $ref: '#/$defs/box/dependencies/flag',
      },
    ];
    for (const [index, schema] of schemas.entries()) {
      const wanted = index === 0 ? 'TAIL' : 'LEGACY';
      assert.equal(native(schema, {})(wanted), true);
      const adapter = jsonSchemaAdapter(schema, { maxAttempts: 2 });
      assert.equal(adapter.check(wanted), true);
      assert.throws(() => adapter.create(), { code: 'SCHEMA_GENERATION_FAILED' });
    }
  });
  it('keeps explicit custom providers on their old raw reference identity', () => {
    const [name, schema, references, wanted] = cases[0];
    const provider = {
      id: 'legacy-layout-raw/v1',
      generate({ schema }) {
        assert.equal(schema.$ref, '#/definitions/box/items/0');
        return wanted;
      },
    };
    const a = jsonSchemaAdapter(schema, { references, provider });
    assert.equal(a.create(), wanted);
    assert.equal(a.check(wanted), true);
    assert.equal(a.identity.fingerprint, history[name].main.identity.fingerprint);
  });
});
