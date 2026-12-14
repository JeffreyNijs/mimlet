import { expect, test } from 'vitest';
import { z } from 'zod';
import { fromZod } from '@mimlet/zod';

const OrderLine = z.object({
  quantity: z
    .string()
    .regex(/^[1-9]\d*$/)
    .transform(Number)
    .pipe(z.number().int().max(20)),
  unitPriceCents: z.number().int().positive(),
});

const orderLine = fromZod(OrderLine).with({ quantity: '2', unitPriceCents: 125 });
const lineTotalCents = (line: z.output<typeof OrderLine>) => line.quantity * line.unitPriceCents;

test.each([
  { name: 'bulk order', fields: { quantity: '4' }, expected: 500 },
  { name: 'sale price', fields: { unitPriceCents: 100 }, expected: 200 },
])('$name uses the parsed quantity to price the line', ({ fields, expected }) => {
  const line = orderLine.with(fields).buildValidated();
  expect(lineTotalCents(line)).toBe(expected);
});

test('overriding an order line does not change the base fixture', () => {
  const bulk = orderLine.with({ quantity: '4' });
  expect(bulk.build()).toEqual({ quantity: '4', unitPriceCents: 125 });
  expect(orderLine.buildValidated()).toEqual({ quantity: 2, unitPriceCents: 125 });
});

test('an invalid override fails at the quantity field', () => {
  const invalid = orderLine.with({ quantity: '0' });
  expect(() => invalid.buildValidated()).toThrow(
    expect.objectContaining({
      name: 'BuilderValidationError',
      issues: expect.arrayContaining([expect.objectContaining({ path: ['quantity'] })]),
    })
  );
});
