import { test, expect } from '@playwright/test';

test('packed Zod factories run natively in the browser alongside automatic generation', async ({
  page,
}) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('http://127.0.0.1:4180/');
  const result = await page.evaluate(async () => {
    const { probeFactory } = await import('/zod/factory.js');
    const { probeAutomatic } = await import('/zod/automatic.js');
    return { factory: probeFactory(), automatic: probeAutomatic() };
  });
  const input = { name: 'Ada', age: '42' };
  const output = { name: 'Ada', age: 42 };
  expect(result).toEqual({
    factory: { input, output, issuePath: ['name'] },
    automatic: { input, output },
  });
  expect(errors).toEqual([]);
});
