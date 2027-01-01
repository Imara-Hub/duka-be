import { randomInt } from 'node:crypto';
import type { ClientSession, Types } from 'mongoose';
import { z } from 'zod';
import { appError } from '../../lib/errors.ts';
import { nameInput, parseInput, phoneInput } from '../../lib/input.ts';
import { Shop } from './shop.model.ts';

const DAY = 24 * 60 * 60 * 1000;
const TRIAL_DAYS = 7;
const MAX_DAYS_BEFORE_TRIAL = 14;

const updateShopInput = z.object({
  name: nameInput.optional(),
  lumicashNumber: phoneInput.nullable().optional(),
  ecocashNumber: phoneInput.nullable().optional(),
});

/** The latest possible end. The first sale (step 4) brings it forward. */
export function latestTrialEnd(signedUpAt: Date) {
  return new Date(signedUpAt.getTime() + (MAX_DAYS_BEFORE_TRIAL + TRIAL_DAYS) * DAY);
}

/** "Chez Aimée" becomes "chez-aimee", or "chez-aimee-4821" when that is taken. */
export function makeLinkName(shopName: string, withSuffix: boolean) {
  const base =
    shopName
      .normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 40)
      .replace(/^-|-$/g, '') || 'shop';
  return withSuffix ? `${base}-${randomInt(1000, 1_000_000)}` : base;
}

export async function createShop(
  shopId: Types.ObjectId,
  data: { ownerId: Types.ObjectId; name: string; linkName: string },
  session: ClientSession,
) {
  await Shop.create([{ _id: shopId, ...data, trialEndsAt: latestTrialEnd(new Date()) }], {
    session,
  });
}

/** Makes other transactions that lock this shop wait for this one, or try again. */
export async function lockShop(shopId: Types.ObjectId, session: ClientSession) {
  const { matchedCount } = await Shop.updateOne(
    { _id: shopId },
    { $inc: { lockCount: 1 } },
    { session },
  );
  if (matchedCount === 0) throw appError('SHOP_NOT_FOUND');
}

export async function getShop(shopId: Types.ObjectId) {
  const shop = await Shop.findById(shopId);
  if (!shop) throw appError('SHOP_NOT_FOUND');
  return shop;
}

export async function updateShop(shopId: Types.ObjectId, input: unknown) {
  const { name, ...numbers } = parseInput(updateShopInput, input);
  const shop = await getShop(shopId);
  // A missing field stays as it is. An empty (null) number is removed.
  if (name !== undefined) shop.name = name;
  if (numbers.lumicashNumber !== undefined) shop.lumicashNumber = numbers.lumicashNumber;
  if (numbers.ecocashNumber !== undefined) shop.ecocashNumber = numbers.ecocashNumber;
  return shop.save();
}
