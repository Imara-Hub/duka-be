import mongoose, { Types } from 'mongoose';
import { z } from 'zod';
import { appError, isDuplicateKey } from '../../lib/errors.ts';
import { nameInput, parseInput, phoneInput } from '../../lib/input.ts';
import { createShop, makeLinkName } from '../shops/shops.service.ts';
import { checkPassword, hashPassword, passwordInput } from './password.ts';
import { readToken, signToken } from './token.ts';
import { User, type UserDocument } from './user.model.ts';

const MAX_TRIES = 10;
const BLOCK_MS = 15 * 60 * 1000;
const LINK_NAME_ATTEMPTS = 5;

const registerInput = z.object({
  shopName: nameInput,
  name: nameInput,
  phone: phoneInput,
  password: passwordInput,
});

const loginInput = z.object({ phone: phoneInput, password: z.string().min(1) });

// Compared when the phone is unknown, so both cases take the same time.
const unknownUserHash = hashPassword('no such user');

/** A new 30-day login. Also used to renew one, so an active phone never has to log in again. */
export function createSession(user: UserDocument, secret: string) {
  return { token: signToken(user.id, user.tokenVersion, secret), user };
}

export async function register(input: unknown, secret: string) {
  const { shopName, name, phone, password } = parseInput(registerInput, input);
  const passwordHash = await hashPassword(password);

  for (let attempt = 1; ; attempt++) {
    const user = new User({ shopId: new Types.ObjectId(), name, phone, passwordHash, role: 'OWNER' });
    const linkName = makeLinkName(shopName, attempt > 1);
    try {
      // The shop and its owner are saved together or not at all.
      await mongoose.connection.transaction(async (tx) => {
        await createShop(user.shopId, { ownerId: user._id, name: shopName, linkName }, tx);
        await user.save({ session: tx });
      });
      return createSession(user, secret);
    } catch (error) {
      if (isDuplicateKey(error, 'phone')) throw appError('PHONE_TAKEN');
      if (!isDuplicateKey(error, 'linkName') || attempt === LINK_NAME_ATTEMPTS) throw error;
    }
  }
}

/**
 * Counts the try before the password is checked, in one database step, so many
 * guesses sent at once cannot pass the limit. Gives null when blocked.
 */
function countTry(userId: Types.ObjectId) {
  const now = new Date();
  const isLastTry = { $gte: ['$failedLogins', MAX_TRIES - 1] };
  return User.findOneAndUpdate(
    { _id: userId, $or: [{ loginBlockedUntil: null }, { loginBlockedUntil: { $lte: now } }] },
    [
      {
        $set: {
          failedLogins: { $cond: [isLastTry, 0, { $add: ['$failedLogins', 1] }] },
          loginBlockedUntil: { $cond: [isLastTry, new Date(now.getTime() + BLOCK_MS), null] },
        },
      },
    ],
    { updatePipeline: true, returnDocument: 'after' },
  );
}

export async function login(input: unknown, secret: string) {
  const { phone, password } = parseInput(loginInput, input);

  const found = await User.findOne({ phone });
  if (!found) {
    await checkPassword(password, await unknownUserHash);
    throw appError('INVALID_LOGIN');
  }

  const user = await countTry(found._id);
  if (!user) throw appError('TOO_MANY_TRIES');
  if (!(await checkPassword(password, user.passwordHash))) throw appError('INVALID_LOGIN');

  await User.updateOne({ _id: user._id }, { failedLogins: 0, loginBlockedUntil: null });
  if (!user.active) throw appError('ACCOUNT_DISABLED');
  return createSession(user, secret);
}

/** Reads the user on every request, so a turned-off account stops at once. */
export async function authenticate(header: string | null, secret: string) {
  const token = header?.match(/^Bearer (.+)$/i)?.[1];
  const payload = token ? readToken(token, secret) : null;
  if (!payload) return null;
  return User.findOne({ _id: payload.sub, active: true, tokenVersion: payload.version });
}
