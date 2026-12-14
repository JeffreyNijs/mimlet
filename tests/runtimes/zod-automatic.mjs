import { z } from 'zod';
import { fromZod } from '@mimlet/zod';

// There is no supplied factory or override: exercise the normal generation path.
const builder = fromZod(z.literal('42').transform(Number));
if (builder.build() !== '42' || builder.buildValidated() !== 42) {
  throw new Error('Zod automatic generator did not preserve the input and native output');
}
console.log('Packed Zod root automatic generation passed');
