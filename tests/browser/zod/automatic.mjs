import { fromZod } from '@mimlet/zod';
import { person } from './schema.mjs';

export function probeAutomatic() {
  const builder = fromZod(person);
  return { input: builder.build(), output: builder.buildValidated() };
}
