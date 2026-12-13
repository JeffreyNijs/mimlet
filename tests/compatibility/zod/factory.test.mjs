import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { z } from 'zod';
import { BuilderValidationError, createTestSession } from '@mimlet/core';

test('the packed factory subpath uses native validation without loading generation packages', async () => {
  const generation = /^(?:@mimlet\/json-schema|ajv|ajv-formats|json-schema-faker)(?:\/|$)/;
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      assert.doesNotMatch(specifier, generation, 'factory-only import reached generation');
      return next(specifier, context);
    },
  });
  let factory;
  try {
    factory = await import('@mimlet/zod/factory');
    assert.deepEqual(Object.keys(factory).sort(), ['fromZodFactory', 'fromZodFactoryAsync']);

    const options = { defaultSession: () => createTestSession(42) };
    const dates = factory.fromZodFactory(
      z.date(),
      (session) => new Date(session.sequence('date', 42)),
      options
    );
    assert.deepEqual(dates.buildValidated(), new Date(42));

    let calls = 0;
    const nativeAsync = z.string().transform(async (input) => {
      calls++;
      return Number(input);
    });
    const asyncBuilder = factory.fromZodFactoryAsync(nativeAsync, (input) => input);
    assert.equal(await asyncBuilder.buildValidatedAsync('42'), 42);
    assert.equal(calls, 1);

    const cause = new Error('test callback error');
    const invalid = factory.fromZodFactory(
      z.string().transform(function reject() {
        throw cause;
      }),
      () => 'input'
    );
    assert.throws(
      () => invalid.buildValidated(),
      (error) => {
        assert(error instanceof BuilderValidationError);
        assert.equal(error.cause, cause);
        assert.match(error.message, /transform reject/);
        return true;
      }
    );
  } finally {
    hooks.deregister();
  }
  const root = await import('@mimlet/zod');
  assert.equal(root.fromZodFactory, factory.fromZodFactory);
  assert.equal(root.fromZodFactoryAsync, factory.fromZodFactoryAsync);
  assert.equal(root.fromZod(z.literal('automatic')).buildValidated(), 'automatic');
});
