import jwt from 'jsonwebtoken';
import { z } from 'zod';

const payloadSchema = z.object({
  sub: z.string().regex(/^[0-9a-f]{24}$/),
  version: z.number().int(),
});

export function signToken(userId: string, version: number, secret: string) {
  return jwt.sign({ version }, secret, { subject: userId, expiresIn: '30d', algorithm: 'HS256' });
}

/** Gives null for a token that is broken, expired or signed by someone else. */
export function readToken(token: string, secret: string) {
  try {
    return payloadSchema.parse(jwt.verify(token, secret, { algorithms: ['HS256'] }));
  } catch {
    return null;
  }
}
