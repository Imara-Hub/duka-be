import { GraphQLError } from 'graphql';
import mongoose from 'mongoose';

// The app translates these codes. The server never sends text meant for users.
export type ErrorCode =
  | 'ACCOUNT_DISABLED'
  | 'CASHIER_LIMIT'
  | 'CASHIER_NOT_FOUND'
  | 'FORBIDDEN'
  | 'INVALID_INPUT'
  | 'INVALID_LOGIN'
  | 'PHONE_TAKEN'
  | 'SHOP_NOT_FOUND'
  | 'TOO_MANY_TRIES'
  | 'UNAUTHENTICATED';

export function appError(code: ErrorCode, details: Record<string, unknown> = {}) {
  return new GraphQLError(code, { extensions: { ...details, code } });
}

export function isDuplicateKey(error: unknown, field: string) {
  return (
    error instanceof mongoose.mongo.MongoServerError &&
    error.code === 11000 &&
    field in (error.keyPattern ?? {})
  );
}
