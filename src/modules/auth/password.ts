import bcrypt from 'bcryptjs';
import { z } from 'zod';

const HASH_ROUNDS = 10;

// bcrypt ignores everything after 72 bytes.
export const passwordInput = z
  .string()
  .min(8)
  .refine((value) => Buffer.byteLength(value) <= 72);

export const hashPassword = (password: string) => bcrypt.hash(password, HASH_ROUNDS);
export const checkPassword = (password: string, hash: string) => bcrypt.compare(password, hash);
