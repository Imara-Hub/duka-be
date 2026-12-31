import mongoose from 'mongoose';
import { User } from './modules/auth/user.model.ts';
import { Shop } from './modules/shops/shop.model.ts';

export async function connectDatabase(uri: string) {
  await mongoose.connect(uri);
  // Wait for the unique indexes: without them two shops could share a phone.
  await Promise.all([User.init(), Shop.init()]);
}
