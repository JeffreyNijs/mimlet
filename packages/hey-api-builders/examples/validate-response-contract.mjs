import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Faker, en } from '@faker-js/faker';
import { createClient } from '@hey-api/openapi-ts';
import { ApiContractError, openApi } from '@mimlet/api';
import { defineConfig as builders } from 'hey-api-builders';

const receipt = {
  type: 'object',
  required: ['status', 'channels'],
  properties: {
    status: { type: 'string', enum: ['pending', 'settled'] },
    channels: {
      type: 'array',
      minItems: 2,
      maxItems: 2,
      uniqueItems: true,
      items: { type: 'string', enum: ['online', 'terminal'] },
    },
  },
};
const document = {
  openapi: '3.1.0',
  info: { title: 'Receipts', version: '1' },
  paths: {
    '/receipts/latest': {
      get: {
        operationId: 'getReceipt',
        responses: {
          200: {
            description: 'Latest receipt',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Receipt' } } },
          },
        },
      },
    },
  },
  components: { schemas: { Receipt: receipt } },
};

const selector = { operationId: 'getReceipt', status: 200, mediaType: 'application/json' };
const response = openApi(document).response(selector);

const directory = await mkdtemp(join(process.cwd(), '.mimlet-receipts-'));
try {
  const spec = join(directory, 'openapi.json');
  const generated = join(directory, 'generated');
  await writeFile(spec, JSON.stringify(document));
  // Generate only from this trusted local document, with local component references.
  await createClient({
    input: spec,
    output: { path: generated, importFileExtension: '.ts' },
    logs: { file: false, level: 'silent' },
    plugins: ['@hey-api/typescript', '@faker-js/faker', 'zod', builders({ responses: true })],
  });
  const { GetReceiptResponse200Builder } = await import(
    pathToFileURL(join(generated, 'hey-api-builders.gen.ts')).href
  );
  const { zGetReceiptResponse } = await import(pathToFileURL(join(generated, 'zod.gen.ts')).href);
  const faker = new Faker({ locale: [en] });
  faker.seed(42);
  const base = new GetReceiptResponse200Builder().withStatus('pending');

  // A deliberately duplicated fixture isolates what validation catches, not what Faker samples.
  const duplicates = base.withChannels(['online', 'online']).build({ faker });
  assert.equal(zGetReceiptResponse.safeParse(duplicates).success, true);
  assert.equal(response.check({ body: duplicates }), false);
  assert.deepEqual(
    response.issues({ body: duplicates }).map(({ instancePath, keyword }) => ({
      instancePath,
      keyword,
    })),
    [{ instancePath: '/channels', keyword: 'uniqueItems' }]
  );

  const fixed = base.withChannels(['online', 'terminal']).build({ faker });
  assert.equal(response.check({ body: fixed }), true);

  // Validation can also use an explicitly supplied document; this URI is only a lookup key.
  // Never send an untrusted spec to a generator or fetch its $refs automatically.
  const externalUri = 'https://contracts.example.invalid/receipts.json';
  const externalDocument = {
    ...document,
    components: { schemas: { Receipt: { $ref: `${externalUri}#/Receipt` } } },
  };
  assert.throws(() => openApi(externalDocument).response(selector), ApiContractError);
  const offline = openApi(externalDocument, {
    documents: { [externalUri]: { Receipt: receipt } },
  }).response(selector);
  assert.equal(offline.check({ body: duplicates }), false);
  assert.equal(offline.check({ body: fixed }), true);

  console.log(
    'Duplicate channels rejected; distinct channels accepted against the source contract.'
  );
} finally {
  await rm(directory, { recursive: true, force: true });
}
