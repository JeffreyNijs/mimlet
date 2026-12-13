import { z } from 'zod';

export const person = z.object({ name: z.literal('Ada'), age: z.literal('42').transform(Number) });
export const sample = { name: 'Ada', age: '42' };
