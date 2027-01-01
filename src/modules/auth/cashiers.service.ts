import mongoose, { type Types } from 'mongoose';
import { z } from 'zod';
import { appError, isDuplicateKey } from '../../lib/errors.ts';
import { nameInput, parseInput, phoneInput } from '../../lib/input.ts';
import { lockShop } from '../shops/shops.service.ts';
import { hashPassword, passwordInput } from './password.ts';
import { User } from './user.model.ts';

const MAX_ACTIVE_CASHIERS = 2;

const newCashierInput = z.object({
  name: nameInput,
  phone: phoneInput,
  password: passwordInput,
  active: z.boolean().default(true),
});

const changeCashierInput = z.object({
  id: z.string().regex(/^[0-9a-f]{24}$/),
  name: nameInput.optional(),
  phone: phoneInput.optional(),
  password: passwordInput.optional(),
  active: z.boolean().optional(),
});

export function listCashiers(shopId: Types.ObjectId) {
  return User.find({ shopId, role: 'CASHIER' }).sort({ active: -1, name: 1 });
}

/** Adds a cashier, or changes one when an id is given. Missing fields stay as they are. */
export async function saveCashier(shopId: Types.ObjectId, input: { id?: string | null }) {
  const isNew = input.id == null;
  const { id, password, ...changes } = isNew
    ? { ...parseInput(newCashierInput, input), id: undefined }
    : parseInput(changeCashierInput, input);
  const passwordHash = password && (await hashPassword(password));

  try {
    return await mongoose.connection.transaction(async (tx) => {
      // One change at a time in a shop, so two requests cannot both take the last place.
      await lockShop(shopId, tx);

      const cashier = isNew
        ? new User({ shopId, role: 'CASHIER', active: false })
        : await User.findOne({ _id: id, shopId, role: 'CASHIER' }).session(tx);
      if (!cashier) throw appError('CASHIER_NOT_FOUND');

      const wasActive = cashier.active;
      cashier.set(changes);
      if (cashier.active && !wasActive) {
        const active = await User.countDocuments({ shopId, role: 'CASHIER', active: true }).session(tx);
        if (active >= MAX_ACTIVE_CASHIERS) throw appError('CASHIER_LIMIT');
      }

      if (passwordHash) {
        cashier.set({ passwordHash, failedLogins: 0, loginBlockedUntil: null });
      }
      // Old logins must not work again, even if the account is turned back on.
      const turnedOff = wasActive && !cashier.active;
      if (!isNew && (passwordHash || turnedOff)) cashier.tokenVersion += 1;

      return cashier.save({ session: tx });
    });
  } catch (error) {
    if (isDuplicateKey(error, 'phone')) throw appError('PHONE_TAKEN');
    throw error;
  }
}
