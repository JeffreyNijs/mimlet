// A real npm-packed browser-independent consumer, without Node imports or API permissions.
import { z } from 'zod';
import { fromZodFactory, fromZodFactoryAsync } from '@mimlet/zod/factory';

const native = fromZodFactory(z.string().transform(Number), (value) => value);
let calls = 0;
const asyncNative = fromZodFactoryAsync(
  z.string().transform(async (value) => {
    calls++;
    return Number(value);
  }),
  (value) => value
);
if (native.build('42') !== '42' || native.buildValidated('42') !== 42) {
  throw new Error('Zod factory did not preserve the input and native output');
}
if ((await asyncNative.buildValidatedAsync('42')) !== 42 || calls !== 1) {
  throw new Error('Zod async factory did not validate exactly once');
}
// Check the subpath first; loading the root must not replace the implementation.
const root = await import('@mimlet/zod');
if (root.fromZodFactory !== fromZodFactory || root.fromZodFactoryAsync !== fromZodFactoryAsync) {
  throw new Error('Zod factory root and subpath exports differ');
}
console.log('Packed Zod factory and root imports passed');
