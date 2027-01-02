import { createHash } from 'node:crypto';
import { expect, expectTypeOf, it } from 'vitest';
import type * as z from 'zod/v4/core';
import { z as nativeZod } from 'zod';
import { jsonSchemaAdapter } from '../../packages/json-schema/src/index.js';
import { oldBoundaries, oldRawInteger } from './fixtures/zod-boundary-signed-zero-history.js';
import * as api from './fixtures/zod-crm.gen.js';
import oldAddressSession from './fixtures/zod-4.4.3-address-session.js';
import { restoreSession, SessionReplayError } from '../../packages/core/src/index.js';
import { fromZod, fromZodAsync, zodAdapter } from '../../packages/zod/src/index.js';
import type { ZodOptions } from '../../packages/zod/src/index.js';

const all = Object.entries(api) as [string, z.$ZodType][];
const representable = all.filter(([, schema]) => schema._zod.def.type !== 'void');
// Hey API exports one constant per operation, often an alias of a component schema.
const distinct = representable.filter(
  ([, schema], index) => representable.findIndex(([, other]) => other === schema) === index
);
const digest = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);

// Track generator identities and value digests for the pinned Zod release. Changes
// to the converter can change fingerprints and samples; the historical replay check
// below makes the compatibility boundary explicit.
it('generates the same values and identities for a generated API', async () => {
  const values: Record<string, string> = {};
  for (const [name, schema] of distinct) {
    const builder = fromZod(schema);
    const { fingerprint, configuration } = zodAdapter(schema).generation().identity;
    values[name] = `${fingerprint} ${configuration} ${digest([
      builder.buildList(2),
      builder.buildValidated(),
    ])}`;
  }
  const variants: [string, ZodOptions][] = [
    ['random', { profile: 'random' }],
    ['boundary', { profile: 'boundary' }],
    ['defaults', { profile: 'defaults' }],
    ['draft-07', { dialect: 'draft-07', profile: 'random' }],
    ['budget', { profile: 'random', maxArrayLength: 1, maxAttempts: 5 }],
  ];
  for (const name of [
    'zLeadDealResponse',
    'zLeadIndexPage',
    'zInvoiceResponse',
    'zValidationErrorResponse',
    'zCreateLeadRequest',
  ] as const) {
    const schema = api[name];
    for (const [label, options] of variants) {
      const generation = zodAdapter(schema, options).generation();
      const { fingerprint, configuration } = generation.identity;
      values[`${name} ${label}`] = `${fingerprint} ${configuration} ${digest([
        fromZod(schema, options).buildList(2, generation.session('trial')),
        fromZod(schema, options).buildValidated(),
        await fromZodAsync(schema, options).buildValidatedAsync(generation.session(7)),
      ])}`;
    }
  }
  expect(values).toMatchSnapshot();
});

// Boundaries were the only affected generated API cases. They shared identities
// with direct JSON projections that used an observable -0 endpoint. The old
// golden digests remain in the archived fixture; only the affected boundary
// configuration and resulting seed-dependent digest intentionally change.
it('rejects old ambiguous generated API boundary checkpoints in Zod and raw JSON', async () => {
  const negativeBounds = (value: unknown): void => {
    if (!value || typeof value !== 'object') {
      return;
    }
    for (const [key, child] of Object.entries(value)) {
      if ((key === 'minimum' || key === 'maximum') && child === 0) {
        (value as Record<string, unknown>)[key] = -0;
      } else {
        negativeBounds(child);
      }
    }
  };
  for (const name of Object.keys(oldBoundaries) as (keyof typeof oldBoundaries)[]) {
    const record = oldBoundaries[name];
    const native = api[name];
    const options = { profile: 'boundary' } as const;
    const wrapped = zodAdapter(native, options).generation();
    // Zod attaches a non-enumerable standard descriptor. A spread yields the
    // raw data that direct JSON consumers historically could supply, by design.
    const raw = { ...nativeZod.toJSONSchema(native, { io: 'input', target: 'draft-2020-12' }) };
    negativeBounds(raw);
    const direct = jsonSchemaAdapter(raw, options);
    expect(wrapped.identity.fingerprint).toBe(record.identity.fingerprint);
    expect(direct.identity.fingerprint).toBe(record.identity.fingerprint);
    expect(wrapped.identity.provider).toBe(record.identity.provider);
    expect(direct.identity.provider).toBe(record.identity.provider);
    expect(wrapped.identity.configuration).toMatch(/^json-signed-zero-hints-v1:/);
    expect(direct.identity.configuration).toMatch(/^json-signed-zero-hints-v1:/);
    expect(wrapped.identity.configuration).not.toBe(direct.identity.configuration);
    expect(() => restoreSession(record.snapshot, record.identity)).not.toThrow();
    for (const identity of [wrapped.identity, direct.identity]) {
      expect(() => restoreSession(record.snapshot, identity)).toThrow(SessionReplayError);
      expect(identity.configuration).not.toBe(record.identity.configuration);
    }
    const valueDigest = digest([
      fromZod(native, options).buildList(2, wrapped.session('trial')),
      fromZod(native, options).buildValidated(),
      await fromZodAsync(native, options).buildValidatedAsync(wrapped.session(7)),
    ]);
    expect(valueDigest).not.toBe(record.oldGolden);
  }
  const int = nativeZod.int().min(0).max(120);
  const wrapped = zodAdapter(int, { profile: 'boundary' }).generation();
  const raw = {
    ...nativeZod.toJSONSchema(int, { io: 'input', target: 'draft-2020-12' }),
    minimum: -0,
  };
  const direct = jsonSchemaAdapter(raw, { profile: 'boundary' });
  for (const adapter of [wrapped, direct]) {
    expect(adapter.identity.fingerprint).toBe(oldRawInteger.settings.fingerprint);
    expect(() => restoreSession(oldRawInteger, adapter.identity)).toThrow(SessionReplayError);
  }
  const plus = wrapped.create(wrapped.session(42));
  expect(plus).not.toBe(-0);
  expect(
    Array.from({ length: 20 }, (_, seed) => direct.create(direct.session(seed))).some((value) =>
      Object.is(value, -0)
    )
  ).toBe(true);
});

it('rejects a saved replay after the Zod converter changes the input schema', () => {
  // Captured with @mimlet/zod beta.8 and Zod 4.4.3. The old converter used anyOf
  // for the nullable box; the patched converter emits a union in the type field.
  const snapshot = oldAddressSession;
  const { identity } = zodAdapter(api.zAddress).generation();
  expect(identity.fingerprint).not.toBe(snapshot.settings.fingerprint);
  expect(identity.provider).toBe(snapshot.settings.provider);
  expect(identity.configuration).toBe(snapshot.settings.configuration);
  expect(() => restoreSession(snapshot, identity)).toThrow(SessionReplayError);
});

it('builds the empty responses and shares generators between operation aliases', () => {
  const empty = all.filter(([, schema]) => schema._zod.def.type === 'void');
  expect(empty.map(([name]) => name)).toEqual([
    'zDeleteLeadIndexResponse',
    'zUpdateLeadIndexResponse',
    'zDeleteLeadDealResponse',
    'zDeleteContactResponse',
    'zDeleteCompanyResponse',
  ]);
  for (const [, schema] of empty) {
    expect(fromZod(schema).buildValidated()).toBeUndefined();
  }
  // Hey API exports a component schema again for each operation that returns it.
  expect(api.zGetLeadDealResponse).toBe(api.zLeadDealResponse);
  const generation = zodAdapter(api.zLeadDealResponse).generation();
  expect(zodAdapter(api.zGetLeadDealResponse).generation()).toBe(generation);
  expect(fromZod(api.zGetLeadDealResponse).buildList(2)).toEqual(
    fromZod(api.zCreateLeadDealResponse).buildList(2, generation.session())
  );
});

// What @hey-api/typescript emits for an enum with `enums: 'typescript'`, and with
// `enums: 'javascript'` (which names the type LeadStatus too). The Zod plugin emits
// z.enum([...]) string literals either way.
enum LeadStatusEnum {
  DRAFT = 'draft',
  OPEN = 'open',
  QUALIFIED = 'qualified',
  WON = 'won',
  LOST = 'lost',
  ARCHIVED = 'archived',
}
const LeadStatus = {
  DRAFT: 'draft',
  OPEN: 'open',
  QUALIFIED: 'qualified',
  WON: 'won',
  LOST: 'lost',
  ARCHIVED: 'archived',
} as const;
type LeadStatusValue = (typeof LeadStatus)[keyof typeof LeadStatus];

it('accepts Zod output in transformers typed with JavaScript enums, not TypeScript enums', () => {
  const withEnum = (dto: { status: LeadStatusEnum }) => dto.status === LeadStatusEnum.WON;
  const withUnion = (dto: { status: LeadStatusValue }) => dto.status === LeadStatus.WON;
  // @ts-expect-error TS2345: '"draft"' is not assignable to type 'LeadStatusEnum'.
  api.zLeadIndexResponse.transform(withEnum);
  const won = fromZod(api.zLeadIndexResponse.transform(withUnion));
  expectTypeOf(won.build().status).toEqualTypeOf<LeadStatusValue>();
  expectTypeOf(won.buildValidated()).toEqualTypeOf<boolean>();
  expect(won.buildValidated()).toBe(false);
  // Typing the transformer from the schema works with either enum setting.
  const fromSchema = (dto: z.output<typeof api.zLeadIndexResponse>) => dto.status;
  expectTypeOf(
    fromZod(api.zLeadIndexResponse.transform(fromSchema)).buildValidated()
  ).toEqualTypeOf<LeadStatusValue>();
});
