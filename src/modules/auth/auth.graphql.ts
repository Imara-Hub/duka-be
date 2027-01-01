import type { Context } from '../../context.ts';
import { getShop } from '../shops/shops.service.ts';
import { createSession, login, register } from './auth.service.ts';
import { listCashiers, saveCashier } from './cashiers.service.ts';
import { requireOwner, requireUser } from './guards.ts';
import type { UserDocument } from './user.model.ts';

export const authTypeDefs = /* GraphQL */ `
  enum Role {
    OWNER
    CASHIER
  }

  type User {
    id: ID!
    name: String!
    phone: String!
    role: Role!
    active: Boolean!
    shop: Shop!
  }

  type Session {
    token: String!
    user: User!
  }

  input RegisterInput {
    shopName: String!
    name: String!
    phone: String!
    password: String!
  }

  input LoginInput {
    phone: String!
    password: String!
  }

  # Without an id, a new cashier is added: name, phone and password are required.
  input SaveCashierInput {
    id: ID
    name: String
    phone: String
    password: String
    active: Boolean
  }

  type Query {
    me: User!
    cashiers: [User!]!
  }

  type Mutation {
    register(input: RegisterInput!): Session!
    login(input: LoginInput!): Session!
    renewLogin: Session!
    saveCashier(input: SaveCashierInput!): User!
  }
`;

export const authResolvers = {
  Query: {
    me: (_: unknown, _args: unknown, context: Context) => requireUser(context),
    cashiers: (_: unknown, _args: unknown, context: Context) =>
      listCashiers(requireOwner(context).shopId),
  },
  Mutation: {
    register: (_: unknown, args: { input: unknown }, context: Context) =>
      register(args.input, context.jwtSecret),
    login: (_: unknown, args: { input: unknown }, context: Context) =>
      login(args.input, context.jwtSecret),
    renewLogin: (_: unknown, _args: unknown, context: Context) =>
      createSession(requireUser(context), context.jwtSecret),
    saveCashier: (_: unknown, args: { input: { id?: string | null } }, context: Context) =>
      saveCashier(requireOwner(context).shopId, args.input),
  },
  User: {
    shop: (user: UserDocument) => getShop(user.shopId),
  },
};
