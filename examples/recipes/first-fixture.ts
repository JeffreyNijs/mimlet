import assert from 'node:assert/strict';
import test from 'node:test';
import { fromZod } from '@mimlet/zod';
import { z } from 'zod';

const User = z.object({ name: z.string(), age: z.string().transform(Number) });
const users = fromZod(User).with({ name: 'Ada', age: '42' });
const guests = users.with({ name: 'Grace', age: '24' });

test('a guest variant parses its age without changing the original', () => {
  assert.deepEqual(guests.build(), { name: 'Grace', age: '24' });
  assert.deepEqual(guests.buildValidated(), { name: 'Grace', age: 24 });
  assert.deepEqual(users.buildValidated(), { name: 'Ada', age: 42 });
});
