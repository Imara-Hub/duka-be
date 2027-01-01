import { type HydratedDocument, type InferSchemaType, model, Schema } from 'mongoose';

const shopSchema = new Schema(
  {
    name: { type: String, required: true },
    linkName: { type: String, required: true, unique: true },
    ownerId: { type: Schema.Types.ObjectId, required: true },
    lumicashNumber: { type: String, default: null },
    ecocashNumber: { type: String, default: null },
    trialEndsAt: { type: Date, required: true },
    paidUntil: { type: Date, default: null },
    blockedAt: { type: Date, default: null },
    blockReason: { type: String, default: null },
    // Only used by lockShop.
    lockCount: { type: Number, required: true, default: 0 },
  },
  { timestamps: true },
);

export type ShopDocument = HydratedDocument<InferSchemaType<typeof shopSchema>>;
export const Shop = model('Shop', shopSchema);
