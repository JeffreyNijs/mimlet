import { fromZodFactory } from '@mimlet/zod/factory';
import { person, sample } from './schema.mjs';

export function probeFactory() {
  const builder = fromZodFactory(person, () => sample);
  let issuePath;
  try {
    builder.with({ name: '' }).buildValidated();
  } catch (error) {
    issuePath = error.issues?.[0]?.path;
  }
  return { input: builder.build(), output: builder.buildValidated(), issuePath };
}
