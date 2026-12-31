import { z } from 'zod';
import { appError } from './errors.ts';

export const nameInput = z.string().trim().min(2).max(80);

// Burundi numbers have 8 digits. All are stored as +257XXXXXXXX, so the same
// phone typed in two ways cannot make two accounts.
export const phoneInput = z
  .string()
  .transform((value) => value.replace(/[\s.()-]/g, '').replace(/^(\+|00)?257(?=\d{8}$)/, ''))
  .pipe(z.string().regex(/^\d{8}$/))
  .transform((digits) => `+257${digits}`);

export function parseInput<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (!result.success) {
    const fields = [...new Set(result.error.issues.map((issue) => issue.path.join('.')))];
    throw appError('INVALID_INPUT', { fields });
  }
  return result.data;
}
