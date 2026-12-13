import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createScenario } from '@mimlet/core';

const billing = (loadArchiveConfig: () => { prefix: string }) =>
  createScenario({ name: 'billing' })
    .node('customer', [], (_, session) => ({ id: `c-${session.sequence('id')}` }))
    .node('order', ['customer'], ({ customer }) => ({
      id: `o-${customer.id}`,
      customerId: customer.id,
    }))
    .node('invoice', ['order'], ({ order }) => ({
      id: `i-${order.id}`,
      orderId: order.id,
      cents: 2500,
    }))
    .node('archiveConfig', [], loadArchiveConfig)
    .node('archive', ['invoice', 'archiveConfig'], ({ invoice, archiveConfig }) => ({
      invoiceId: invoice.id,
      key: `${archiveConfig.prefix}/${invoice.id}.json`,
    }));

test('invoice data does not require archive configuration', () => {
  const checkout = billing(() => {
    throw new Error('archive is not configured in unit tests');
  });
  const fixture = checkout.buildOnly(['order', 'invoice']);
  assert.deepEqual(Object.keys(fixture).sort(), ['invoice', 'order']);
  assert.equal(fixture.invoice.orderId, fixture.order.id);
  assert.equal(fixture.invoice.cents, 2500);
});

test('archive integration builds the whole billing fixture', () => {
  const fixture = billing(() => ({ prefix: 'test-archive' })).build();
  assert.equal(fixture.order.customerId, fixture.customer.id);
  assert.equal(fixture.invoice.orderId, fixture.order.id);
  assert.equal(fixture.archive.invoiceId, fixture.invoice.id);
  assert.equal(fixture.archive.key, `test-archive/${fixture.invoice.id}.json`);
});
