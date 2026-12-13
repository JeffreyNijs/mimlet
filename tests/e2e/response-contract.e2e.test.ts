import { en, Faker } from '@faker-js/faker';
import { expect, it } from 'vitest';
import { generateProject, getExport, type GeneratedProject } from './harness';

function contract(revised: boolean) {
  return {
    openapi: '3.1.0',
    info: { title: 'Payment receipts', version: revised ? '2' : '1' },
    paths: {
      '/receipts/{id}': {
        get: {
          operationId: 'getReceipt',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            '200': {
              description: 'Receipt',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/Receipt' } } },
            },
          },
        },
      },
    },
    components: {
      schemas: {
        Receipt: {
          type: 'object',
          additionalProperties: false,
          required: revised ? ['id', 'status', 'currency'] : ['id', 'status'],
          properties: {
            id: { type: 'string', format: 'uuid' },
            status: {
              type: 'string',
              enum: revised ? ['pending', 'settled', 'refunded'] : ['pending', 'paid'],
            },
            ...(revised ? { currency: { type: 'string', enum: ['USD', 'EUR'] } } : {}),
          },
        },
      },
    },
  };
}

const unchangedBuilder = `
import { GetReceiptResponse200Builder } from './hey-api-builders.gen';
import type { GetReceiptResponse } from './types.gen';
const receipt: GetReceiptResponse = new GetReceiptResponse200Builder().withStatus('pending').build();
`;

const revisedAssertions = `
${unchangedBuilder}
// @ts-expect-error The old literal no longer meets the generated response contract.
new GetReceiptResponse200Builder().withStatus('paid');
// @ts-expect-error A hand-written v1 response lacks the new required currency.
const stale: GetReceiptResponse = { id: 'a7dedec0-57fb-4bdb-a32f-c53f1dcbccd3', status: 'pending' };
new GetReceiptResponse200Builder().withStatus('settled').withCurrency('EUR');
`;

type Response = { id: string; status: string; currency?: string };
type ReceiptBuilder = {
  withStatus(status: 'pending'): ReceiptBuilder;
  build(options: { faker: Faker }): Response;
};

function pendingReceipt(project: GeneratedProject): Response {
  const Builder = getExport<new () => ReceiptBuilder>(
    project.builders,
    'GetReceiptResponse200Builder'
  );
  const faker = new Faker({ locale: [en] });
  faker.seed(42);
  return new Builder().withStatus('pending').build({ faker });
}

function responseSchema(project: GeneratedProject) {
  return getExport<{
    parse(value: unknown): Response;
    safeParse(value: unknown): { success: boolean };
  }>(project.zod, 'zGetReceiptResponse');
}

it('regenerates a response after a required field is added and an enum changes', async () => {
  const original = await generateProject(
    { document: contract(false), typeAssertions: unchangedBuilder },
    { responses: true }
  );
  try {
    const revised = await generateProject(
      { document: contract(true), typeAssertions: revisedAssertions },
      { responses: true }
    );
    try {
      const before = responseSchema(original).parse(pendingReceipt(original));
      const after = responseSchema(revised).parse(pendingReceipt(revised));
      expect(before).toMatchObject({ status: 'pending' });
      expect(before).not.toHaveProperty('currency');
      expect(after).toMatchObject({ status: 'pending' });
      expect(['USD', 'EUR']).toContain(after.currency);

      const handWrittenV1 = { id: 'a7dedec0-57fb-4bdb-a32f-c53f1dcbccd3', status: 'pending' };
      expect(responseSchema(original).safeParse(handWrittenV1).success).toBe(true);
      expect(responseSchema(revised).safeParse(handWrittenV1).success).toBe(false);
      expect(responseSchema(revised).safeParse({ ...after, status: 'paid' }).success).toBe(false);
    } finally {
      await revised.dispose();
    }
  } finally {
    await original.dispose();
  }
});
