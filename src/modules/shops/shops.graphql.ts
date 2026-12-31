import type { Context } from '../../context.ts';
import { requireOwner } from '../auth/guards.ts';
import { updateShop } from './shops.service.ts';

export const shopsTypeDefs = /* GraphQL */ `
  type Shop {
    id: ID!
    name: String!
    linkName: String!
    lumicashNumber: String
    ecocashNumber: String
    trialEndsAt: DateTime!
    paidUntil: DateTime
  }

  input UpdateShopInput {
    name: String
    lumicashNumber: String
    ecocashNumber: String
  }

  type Mutation {
    updateShop(input: UpdateShopInput!): Shop!
  }
`;

export const shopsResolvers = {
  Mutation: {
    updateShop: (_: unknown, args: { input: unknown }, context: Context) =>
      updateShop(requireOwner(context).shopId, args.input),
  },
};
