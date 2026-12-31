import type { Context } from '../../context.ts';
import { getShop } from '../shops/shops.service.ts';
import { login, register } from './auth.service.ts';
import { requireUser } from './guards.ts';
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

  type Query {
    me: User!
  }

  type Mutation {
    register(input: RegisterInput!): Session!
    login(input: LoginInput!): Session!
  }
`;

export const authResolvers = {
  Query: {
    me: (_: unknown, _args: unknown, context: Context) => requireUser(context),
  },
  Mutation: {
    register: (_: unknown, args: { input: unknown }, context: Context) =>
      register(args.input, context.jwtSecret),
    login: (_: unknown, args: { input: unknown }, context: Context) =>
      login(args.input, context.jwtSecret),
  },
  User: {
    shop: (user: UserDocument) => getShop(user.shopId),
  },
};
