import { type HydratedDocument, type InferSchemaType, model, Schema } from 'mongoose';

const userSchema = new Schema(
  {
    shopId: { type: Schema.Types.ObjectId, required: true, index: true },
    name: { type: String, required: true },
    phone: { type: String, required: true, unique: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['OWNER', 'CASHIER'] as const, required: true },
    active: { type: Boolean, required: true, default: true },
    // Adding 1 signs out every phone of this user.
    tokenVersion: { type: Number, required: true, default: 0 },
    failedLogins: { type: Number, required: true, default: 0 },
    loginBlockedUntil: { type: Date, default: null },
  },
  { timestamps: true },
);

export type UserDocument = HydratedDocument<InferSchemaType<typeof userSchema>>;
export const User = model('User', userSchema);
