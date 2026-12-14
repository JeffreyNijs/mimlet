import assert from 'node:assert/strict';
import { test } from 'node:test';
import { captureFixture, createScenario } from '@mimlet/core';
import { checkFixtureProperty, replayFixtureProperty } from '@mimlet/fast-check';
import { fromZodFactory } from '@mimlet/zod/factory';
import * as fc from 'fast-check';
import { z } from 'zod';

const Invoice = z.object({
  customerId: z.string().min(1),
  quantity: z.number().int().positive(),
  billedCents: z.string().regex(/^\d+$/).transform(Number),
});
const unitCents = 250;
const invoices = fromZodFactory(Invoice, (customerId: string, quantity: number) => ({
  customerId,
  quantity,
  // Model a downstream billing bug: the second item and beyond aren't charged.
  billedCents: String(unitCents),
}));
const checkout = createScenario()
  .node('customer', [], () => ({ id: 'customer-1' }))
  .node('quantity', [], () => 1)
  .node('invoice', ['customer', 'quantity'], ({ customer, quantity }) =>
    invoices.buildValidated(customer.id, quantity)
  )
  .node('archive', ['invoice'], () => {
    throw new Error('an invoice property test must not build the archive');
  });

const invoiceArbitrary = fc
  .integer({ min: 1, max: 10 })
  .map((quantity) => checkout.override('quantity', () => quantity).buildOnly(['invoice']).invoice);
const chargesForEveryItem = (invoice: z.output<typeof Invoice>) =>
  invoice.billedCents === invoice.quantity * unitCents;

// Exercise the public entry points together, against packed tarballs.
test('a selected native invoice replays the concrete failure, not just another failure', () => {
  const identity = { fingerprint: 'checkout-invoice/v1', provider: 'example@1' };
  const report = checkFixtureProperty(invoiceArbitrary, chargesForEveryItem, {
    identity,
    seed: 42,
  });
  const replay = report.replay;
  assert(replay);
  assert(report.details.counterexample);
  const [invoice] = report.details.counterexample;
  // Native validation parses the billed cents from the wire string to a number.
  assert.deepEqual(invoice, { customerId: 'customer-1', quantity: 2, billedCents: 250 });

  const evidence = { expectedSignature: captureFixture(invoice), signature: captureFixture };
  const reproduced = replayFixtureProperty(
    invoiceArbitrary,
    chargesForEveryItem,
    replay,
    identity,
    evidence
  );
  assert.deepEqual(reproduced.details.counterexample, [invoice]);
});
