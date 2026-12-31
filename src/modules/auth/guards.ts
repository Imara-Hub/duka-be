import type { Context } from '../../context.ts';
import { appError } from '../../lib/errors.ts';

export function requireUser(context: Context) {
  if (!context.user) throw appError('UNAUTHENTICATED');
  return context.user;
}

export function requireOwner(context: Context) {
  const user = requireUser(context);
  if (user.role !== 'OWNER') throw appError('FORBIDDEN');
  return user;
}
